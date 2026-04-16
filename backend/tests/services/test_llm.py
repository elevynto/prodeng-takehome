from __future__ import annotations

from contextlib import asynccontextmanager

from takehome.services.llm import chat_with_document, count_sources_cited, generate_title


# ── count_sources_cited ────────────────────────────────────────────────────────


def test_count_sources_cited_zero():
    assert count_sources_cited("This document is clear.") == 0


def test_count_sources_cited_section():
    assert count_sources_cited("See section 3 for details.") == 1


def test_count_sources_cited_clause():
    assert count_sources_cited("As stated in clause 7.") == 1


def test_count_sources_cited_page():
    assert count_sources_cited("Refer to page 12.") == 1


def test_count_sources_cited_paragraph():
    assert count_sources_cited("See paragraph 4.") == 1


def test_count_sources_cited_all_four_patterns():
    assert count_sources_cited("section 1, clause 2, page 3, paragraph 4") == 4


def test_count_sources_cited_multiple_same_pattern():
    assert count_sources_cited("section 1 and section 2 and section 3") == 3


def test_count_sources_cited_case_insensitive():
    assert count_sources_cited("SECTION 1 and PAGE 2") == 2


# ── generate_title ─────────────────────────────────────────────────────────────


async def test_generate_title_returns_output(monkeypatch):
    class MockResult:
        output = "Contract Review Title"

    async def mock_run(prompt, *args, **kwargs):
        return MockResult()

    monkeypatch.setattr("takehome.services.llm.agent.run", mock_run)
    title = await generate_title("What does clause 5 mean?")
    assert title == "Contract Review Title"


async def test_generate_title_truncates_at_100_chars(monkeypatch):
    class MockResult:
        output = "A" * 150

    async def mock_run(prompt, *args, **kwargs):
        return MockResult()

    monkeypatch.setattr("takehome.services.llm.agent.run", mock_run)
    title = await generate_title("some message")
    assert len(title) == 100
    assert title.endswith("...")


# ── chat_with_document ─────────────────────────────────────────────────────────


async def test_chat_with_document_injects_document_context(monkeypatch):
    captured: list[str] = []

    @asynccontextmanager
    async def mock_run_stream(prompt, *args, **kwargs):
        captured.append(prompt)

        class MockResult:
            async def stream_text(self, delta=False):
                yield "response chunk"

        yield MockResult()

    monkeypatch.setattr("takehome.services.llm.agent.run_stream", mock_run_stream)

    chunks = [
        c
        async for c in chat_with_document(
            "What is this?", [("lease.pdf", "Sample doc text")], []
        )
    ]

    assert len(captured) == 1
    assert '<document filename="lease.pdf">' in captured[0]
    assert "Sample doc text" in captured[0]
    assert chunks == ["response chunk"]


async def test_chat_with_document_multi_doc_prompt_contains_both_blocks(monkeypatch):
    captured: list[str] = []

    @asynccontextmanager
    async def mock_run_stream(prompt, *args, **kwargs):
        captured.append(prompt)

        class MockResult:
            async def stream_text(self, delta=False):
                yield "reply"

        yield MockResult()

    monkeypatch.setattr("takehome.services.llm.agent.run_stream", mock_run_stream)

    [
        c
        async for c in chat_with_document(
            "Compare the two leases.",
            [("lease-a.pdf", "Lease A body"), ("lease-b.pdf", "Lease B body")],
            [],
        )
    ]

    prompt = captured[0]
    assert '<document filename="lease-a.pdf">' in prompt
    assert "Lease A body" in prompt
    assert '<document filename="lease-b.pdf">' in prompt
    assert "Lease B body" in prompt


async def test_chat_with_document_no_document_branch(monkeypatch):
    captured: list[str] = []

    @asynccontextmanager
    async def mock_run_stream(prompt, *args, **kwargs):
        captured.append(prompt)

        class MockResult:
            async def stream_text(self, delta=False):
                yield "no doc reply"

        yield MockResult()

    monkeypatch.setattr("takehome.services.llm.agent.run_stream", mock_run_stream)

    chunks = [c async for c in chat_with_document("Hello?", None, [])]

    assert "No document" in captured[0]
    assert "<document" not in captured[0]
    assert chunks == ["no doc reply"]
