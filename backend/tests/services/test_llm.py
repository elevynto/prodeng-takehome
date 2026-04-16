from __future__ import annotations

from contextlib import asynccontextmanager

from takehome.services.llm import (
    chat_with_document,
    count_sources_cited,
    extract_citation_snippets,
    generate_title,
    strip_citation_markers,
)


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


# ── extract_citation_snippets ──────────────────────────────────────────────────


_SAMPLE_DOC = (
    "--- Page 1 ---\n"
    "Preliminary matters and definitions of the lease agreement between parties.\n"
    "\n"
    "--- Page 3 ---\n"
    "The lease term is five years commencing on the effective date, with an option to renew for a further two years.\n"
    "\n"
    "--- Page 7 ---\n"
    "Indemnity provisions: the tenant shall indemnify the landlord against all claims arising out of the tenant's use.\n"
)


def test_extract_citation_snippets_returns_one_dict_per_marker():
    response = "The term is five years [cite:3]. The indemnity is broad [cite:7]."
    citations = extract_citation_snippets(response, _SAMPLE_DOC)

    assert len(citations) == 2
    assert citations[0]["reference"] == "page 3"
    assert citations[0]["page_number"] == 3
    assert "lease term is five years" in citations[0]["snippet"]
    assert citations[1]["reference"] == "page 7"
    assert citations[1]["page_number"] == 7
    assert "Indemnity provisions" in citations[1]["snippet"]


def test_extract_citation_snippets_deduplicates_repeated_markers():
    response = "The term is five years [cite:3]. The renewal is specified [cite:3]."
    citations = extract_citation_snippets(response, _SAMPLE_DOC)

    assert len(citations) == 1
    assert citations[0]["page_number"] == 3


def test_extract_citation_snippets_no_markers_returns_empty_list():
    # Prose mentioning "page 3" without a `[cite:N]` marker must NOT produce a
    # citation — the marker is the only authoritative signal.
    response = "There is nothing about dogs on page 3 or anywhere else."
    assert extract_citation_snippets(response, _SAMPLE_DOC) == []


def test_extract_citation_snippets_skips_marker_when_page_is_missing_from_doc():
    # [cite:3] resolves; [cite:99] has no matching --- Page 99 --- marker.
    response = "Five years [cite:3]. Ninety-nine years [cite:99]."
    citations = extract_citation_snippets(response, _SAMPLE_DOC)

    assert len(citations) == 1
    assert citations[0]["page_number"] == 3


def test_extract_citation_snippets_none_document_text_returns_empty_list():
    assert extract_citation_snippets("The term is five years [cite:3].", None) == []


def test_extract_citation_snippets_empty_document_text_returns_empty_list():
    assert extract_citation_snippets("Five years [cite:3].", "") == []


def test_extract_citation_snippets_truncates_snippet_to_250_chars():
    long_body = "A" * 600
    doc = f"--- Page 1 ---\n{long_body}"
    citations = extract_citation_snippets("Content continues [cite:1].", doc)
    assert len(citations) == 1
    assert len(citations[0]["snippet"]) == 250


def test_extract_citation_snippets_preserves_first_occurrence_order():
    # Markers appear in response order: 7 before 3.
    doc = (
        "--- Page 3 ---\n"
        "Page 3 body.\n"
        "\n"
        "--- Page 7 ---\n"
        "Page 7 body.\n"
    )
    citations = extract_citation_snippets(
        "The renewal is specified [cite:7]. Cross-reference [cite:3].", doc
    )
    page_numbers = [c["page_number"] for c in citations]
    assert page_numbers == [7, 3]


# ── strip_citation_markers ─────────────────────────────────────────────────────


def test_strip_citation_markers_removes_all_occurrences():
    text = "The term is five years [cite:3]. The indemnity is broad [cite:7]."
    assert strip_citation_markers(text) == "The term is five years. The indemnity is broad."


def test_strip_citation_markers_returns_unchanged_when_no_markers():
    text = "No markers here."
    assert strip_citation_markers(text) == "No markers here."
