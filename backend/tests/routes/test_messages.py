from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any
from unittest.mock import patch

from httpx import AsyncClient

from ..conftest import FakeFitzDoc


def parse_sse_events(text: str) -> list[dict[str, Any]]:
    """Parse a raw SSE body into a list of decoded JSON payloads."""
    events: list[dict[str, Any]] = []
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("data: "):
            events.append(json.loads(line[len("data: "):]))
    return events


async def test_send_message_with_no_document_returns_error_event(
    client: AsyncClient,
) -> None:
    conv_resp = await client.post("/api/conversations")
    assert conv_resp.status_code == 201
    conv_id = conv_resp.json()["id"]

    resp = await client.post(
        f"/api/conversations/{conv_id}/messages",
        json={"content": "What does clause 5 say?"},
    )

    assert resp.status_code == 200
    events = parse_sse_events(resp.text)
    event_types = [e["type"] for e in events]
    assert "error" in event_types


async def test_send_message_with_document_emits_message_event_with_sources_cited(
    client: AsyncClient, tmp_path: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    async def _mock_chat(
        user_message: str,
        document_texts: list[tuple[str, str]] | None,
        conversation_history: list[dict[str, str]],
    ) -> AsyncIterator[str]:
        # "section 3" and "page 7" → sources_cited == 2
        yield "See section 3 and page 7 for the relevant provisions."

    async def _mock_title(user_message: str) -> str:
        return "Lease Clause Review"

    monkeypatch.setattr("takehome.web.routers.messages.chat_with_document", _mock_chat)
    monkeypatch.setattr("takehome.web.routers.messages.generate_title", _mock_title)

    conv_resp = await client.post("/api/conversations")
    conv_id = conv_resp.json()["id"]

    with patch("fitz.open", return_value=FakeFitzDoc(["Lease agreement text."])):
        doc_resp = await client.post(
            f"/api/conversations/{conv_id}/documents",
            files={"file": ("lease.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )
    assert doc_resp.status_code == 201

    msg_resp = await client.post(
        f"/api/conversations/{conv_id}/messages",
        json={"content": "What does clause 3 cover?"},
    )

    assert msg_resp.status_code == 200
    events = parse_sse_events(msg_resp.text)
    event_types = [e["type"] for e in events]
    assert "message" in event_types

    message_event = next(e for e in events if e["type"] == "message")
    assert message_event["message"]["sources_cited"] == 2
    # Citations list is present on the message payload even when the fake doc
    # doesn't contain the cited page marker (it's just empty in that case).
    assert isinstance(message_event["message"]["citations"], list)


async def test_list_messages_returns_persisted_messages_with_correct_sources_cited(
    client: AsyncClient, tmp_path: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    async def _mock_chat(
        user_message: str,
        document_texts: list[tuple[str, str]] | None,
        conversation_history: list[dict[str, str]],
    ) -> AsyncIterator[str]:
        yield "Refer to page 4 for the indemnity clause."

    async def _mock_title(user_message: str) -> str:
        return "Indemnity Review"

    monkeypatch.setattr("takehome.web.routers.messages.chat_with_document", _mock_chat)
    monkeypatch.setattr("takehome.web.routers.messages.generate_title", _mock_title)

    conv_resp = await client.post("/api/conversations")
    conv_id = conv_resp.json()["id"]

    with patch("fitz.open", return_value=FakeFitzDoc(["Indemnity provisions."])):
        await client.post(
            f"/api/conversations/{conv_id}/documents",
            files={"file": ("indemnity.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )

    await client.post(
        f"/api/conversations/{conv_id}/messages",
        json={"content": "Explain the indemnity clause."},
    )

    get_resp = await client.get(f"/api/conversations/{conv_id}/messages")
    assert get_resp.status_code == 200
    messages = get_resp.json()

    roles = [m["role"] for m in messages]
    assert "user" in roles
    assert "assistant" in roles

    assistant_msg = next(m for m in messages if m["role"] == "assistant")
    # "page 4" → sources_cited == 1
    assert assistant_msg["sources_cited"] == 1


async def test_send_message_persists_citations_and_exposes_them_in_message_event_and_get(
    client: AsyncClient, tmp_path: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    async def _mock_chat(
        user_message: str,
        document_texts: list[tuple[str, str]] | None,
        conversation_history: list[dict[str, str]],
    ) -> AsyncIterator[str]:
        yield "The lease term is five years [cite:2]."

    async def _mock_title(user_message: str) -> str:
        return "Lease"

    monkeypatch.setattr("takehome.web.routers.messages.chat_with_document", _mock_chat)
    monkeypatch.setattr("takehome.web.routers.messages.generate_title", _mock_title)

    conv_resp = await client.post("/api/conversations")
    conv_id = conv_resp.json()["id"]

    fake_pages = [
        "Preliminary matters and definitions.",
        "The lease term is five years commencing on the effective date.",
    ]
    with patch("fitz.open", return_value=FakeFitzDoc(fake_pages)):
        await client.post(
            f"/api/conversations/{conv_id}/documents",
            files={"file": ("lease.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )

    msg_resp = await client.post(
        f"/api/conversations/{conv_id}/messages",
        json={"content": "What is the lease term?"},
    )

    events = parse_sse_events(msg_resp.text)
    message_event = next(e for e in events if e["type"] == "message")
    citations = message_event["message"]["citations"]
    assert len(citations) == 1
    assert citations[0]["page_number"] == 2
    assert citations[0]["reference"] == "page 2"
    assert "lease term is five years" in citations[0]["snippet"]

    get_resp = await client.get(f"/api/conversations/{conv_id}/messages")
    assistant = next(m for m in get_resp.json() if m["role"] == "assistant")
    assert len(assistant["citations"]) == 1
    assert assistant["citations"][0]["page_number"] == 2
    assert "lease term is five years" in assistant["citations"][0]["snippet"]


async def test_send_message_with_no_page_refs_emits_empty_citations(
    client: AsyncClient, tmp_path: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    async def _mock_chat(
        user_message: str,
        document_texts: list[tuple[str, str]] | None,
        conversation_history: list[dict[str, str]],
    ) -> AsyncIterator[str]:
        yield "See section 3 for context."

    async def _mock_title(user_message: str) -> str:
        return "Context"

    monkeypatch.setattr("takehome.web.routers.messages.chat_with_document", _mock_chat)
    monkeypatch.setattr("takehome.web.routers.messages.generate_title", _mock_title)

    conv_resp = await client.post("/api/conversations")
    conv_id = conv_resp.json()["id"]

    with patch("fitz.open", return_value=FakeFitzDoc(["Some content."])):
        await client.post(
            f"/api/conversations/{conv_id}/documents",
            files={"file": ("doc.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )

    msg_resp = await client.post(
        f"/api/conversations/{conv_id}/messages",
        json={"content": "Anything?"},
    )

    events = parse_sse_events(msg_resp.text)
    message_event = next(e for e in events if e["type"] == "message")
    assert message_event["message"]["citations"] == []


async def test_send_message_resolves_citation_against_a_second_document(
    client: AsyncClient, tmp_path: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    async def _mock_chat(
        user_message: str,
        document_texts: list[tuple[str, str]] | None,
        conversation_history: list[dict[str, str]],
    ) -> AsyncIterator[str]:
        yield "The renewal option runs for two years [cite:3]."

    async def _mock_title(user_message: str) -> str:
        return "Renewal"

    monkeypatch.setattr("takehome.web.routers.messages.chat_with_document", _mock_chat)
    monkeypatch.setattr("takehome.web.routers.messages.generate_title", _mock_title)

    conv_resp = await client.post("/api/conversations")
    conv_id = conv_resp.json()["id"]

    # First document has only pages 1-2; the citation for page 3 must resolve
    # against the second document's concatenated text.
    with patch("fitz.open", return_value=FakeFitzDoc(["Doc one page one.", "Doc one page two."])):
        await client.post(
            f"/api/conversations/{conv_id}/documents",
            files={"file": ("lease-a.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )
    with patch(
        "fitz.open",
        return_value=FakeFitzDoc(
            [
                "Doc two page one.",
                "Doc two page two.",
                "The renewal option runs for two years from the effective date.",
            ]
        ),
    ):
        await client.post(
            f"/api/conversations/{conv_id}/documents",
            files={"file": ("lease-b.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )

    msg_resp = await client.post(
        f"/api/conversations/{conv_id}/messages",
        json={"content": "What does the renewal option say?"},
    )
    events = parse_sse_events(msg_resp.text)
    message_event = next(e for e in events if e["type"] == "message")
    citations = message_event["message"]["citations"]

    assert len(citations) == 1
    assert citations[0]["page_number"] == 3
    assert "renewal option runs for two years" in citations[0]["snippet"]


async def test_list_messages_unknown_conversation_returns_404(
    client: AsyncClient,
) -> None:
    resp = await client.get("/api/conversations/doesnotexist/messages")
    assert resp.status_code == 404
    assert resp.json()["detail"] == "Conversation not found"


async def test_send_message_unknown_conversation_returns_404(
    client: AsyncClient,
) -> None:
    resp = await client.post(
        "/api/conversations/doesnotexist/messages",
        json={"content": "hello"},
    )
    assert resp.status_code == 404
    assert resp.json()["detail"] == "Conversation not found"


async def test_send_message_emits_structured_error_event_when_llm_raises(
    client: AsyncClient, tmp_path: Any, monkeypatch: Any
) -> None:
    monkeypatch.setattr("takehome.services.document.settings.upload_dir", str(tmp_path))

    async def _mock_chat(
        user_message: str,
        document_texts: list[tuple[str, str]] | None,
        conversation_history: list[dict[str, str]],
    ) -> AsyncIterator[str]:
        raise RuntimeError("LLM service unavailable")
        yield  # pragma: no cover - unreachable but required to mark this as a generator

    async def _mock_title(user_message: str) -> str:
        return "Failed"

    monkeypatch.setattr("takehome.web.routers.messages.chat_with_document", _mock_chat)
    monkeypatch.setattr("takehome.web.routers.messages.generate_title", _mock_title)

    conv_resp = await client.post("/api/conversations")
    conv_id = conv_resp.json()["id"]

    with patch("fitz.open", return_value=FakeFitzDoc(["text"])):
        await client.post(
            f"/api/conversations/{conv_id}/documents",
            files={"file": ("doc.pdf", b"%PDF-1.4 fake", "application/pdf")},
        )

    msg_resp = await client.post(
        f"/api/conversations/{conv_id}/messages",
        json={"content": "hello"},
    )

    events = parse_sse_events(msg_resp.text)
    event_types = [e["type"] for e in events]
    assert "error" in event_types
    error_event = next(e for e in events if e["type"] == "error")
    assert "message" in error_event
    assert "error occurred" in error_event["message"].lower()
