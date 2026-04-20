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


_SAMPLE_DOC_TEXT = (
    "--- Page 1 ---\n"
    "Preliminary matters and definitions of the lease agreement between parties.\n"
    "\n"
    "--- Page 3 ---\n"
    "The lease term is five years commencing on the effective date, with an option to renew for a further two years.\n"
    "\n"
    "--- Page 7 ---\n"
    "Indemnity provisions: the tenant shall indemnify the landlord against all claims arising out of the tenant's use.\n"
)
_SAMPLE_DOCS: list[tuple[str, str]] = [("lease.pdf", _SAMPLE_DOC_TEXT)]


def test_extract_citation_snippets_returns_one_dict_per_marker():
    response = "The term is five years [cite:3]. The indemnity is broad [cite:7]."
    citations = extract_citation_snippets(response, _SAMPLE_DOCS)

    assert len(citations) == 2
    assert citations[0]["reference"] == "page 3"
    assert citations[0]["page_number"] == 3
    assert citations[0]["filename"] == "lease.pdf"
    assert "lease term is five years" in citations[0]["snippet"]
    assert citations[1]["reference"] == "page 7"
    assert citations[1]["page_number"] == 7
    assert citations[1]["filename"] == "lease.pdf"
    assert "Indemnity provisions" in citations[1]["snippet"]


def test_extract_citation_snippets_deduplicates_repeated_markers():
    response = "The term is five years [cite:3]. The renewal is specified [cite:3]."
    citations = extract_citation_snippets(response, _SAMPLE_DOCS)

    assert len(citations) == 1
    assert citations[0]["page_number"] == 3


def test_extract_citation_snippets_no_markers_returns_empty_list():
    # Prose mentioning "page 3" without a `[cite:N]` marker must NOT produce a
    # citation — the marker is the only authoritative signal.
    response = "There is nothing about dogs on page 3 or anywhere else."
    assert extract_citation_snippets(response, _SAMPLE_DOCS) == []


def test_extract_citation_snippets_skips_marker_when_page_is_missing_from_doc():
    # [cite:3] resolves; [cite:99] has no matching --- Page 99 --- marker.
    response = "Five years [cite:3]. Ninety-nine years [cite:99]."
    citations = extract_citation_snippets(response, _SAMPLE_DOCS)

    assert len(citations) == 1
    assert citations[0]["page_number"] == 3


def test_extract_citation_snippets_empty_document_list_returns_empty_list():
    assert extract_citation_snippets("The term is five years [cite:3].", []) == []


def test_extract_citation_snippets_skips_documents_with_empty_text():
    docs: list[tuple[str, str]] = [("empty.pdf", "")]
    assert extract_citation_snippets("Five years [cite:3].", docs) == []


def test_extract_citation_snippets_truncates_snippet_to_250_chars():
    long_body = "A" * 600
    doc = f"--- Page 1 ---\n{long_body}"
    citations = extract_citation_snippets(
        "Content continues [cite:1].", [("long.pdf", doc)]
    )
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
        "The renewal is specified [cite:7]. Cross-reference [cite:3].",
        [("doc.pdf", doc)],
    )
    page_numbers = [c["page_number"] for c in citations]
    assert page_numbers == [7, 3]


def test_extract_citation_snippets_anchored_marker_centers_snippet_on_anchor():
    # Page 2 opens with unrelated preamble; the easement content is further down.
    # Anchoring on a phrase from the easement section should produce a snippet
    # containing that phrase, not the preamble.
    doc = (
        "--- Page 2 ---\n"
        "Preamble about restrictive covenants sitting at the top of the page for "
        "roughly two hundred characters so that the old first-N-chars behaviour "
        "would have returned exactly this prefix and missed the real content below.\n"
        "Right of way — The property has the benefit of a right of way over the "
        "access road to Victoria Park Road.\n"
    )
    response = 'There is a right of way [cite:2|"right of way over the access road"].'
    citations = extract_citation_snippets(response, [("doc.pdf", doc)])

    assert len(citations) == 1
    assert citations[0]["anchor"] == "right of way over the access road"
    assert "right of way over the access road" in citations[0]["snippet"]
    assert "Preamble about restrictive covenants" not in citations[0]["snippet"]


def test_extract_citation_snippets_drops_marker_when_anchor_cannot_be_located():
    # An anchored marker whose anchor doesn't appear verbatim on page N is
    # dropped: the UI can't highlight it, and showing a page-start snippet
    # would misrepresent what the model intended to cite.
    doc = "--- Page 1 ---\nPreliminary matters at the start of the page.\n"
    response = 'Something unrelated [cite:1|"phrase that is not in the document"].'
    citations = extract_citation_snippets(response, [("doc.pdf", doc)])

    assert citations == []


def test_extract_citation_snippets_anchor_matches_across_whitespace():
    # PDF text often breaks lines mid-phrase. The anchor should still match,
    # and the whitespace in both snippet and anchor is collapsed to single
    # spaces so the UI doesn't have to render PDF-extraction line breaks.
    doc = "--- Page 1 ---\nThe term is five years\ncommencing on the effective date.\n"
    response = 'Five years [cite:1|"five years commencing"].'
    citations = extract_citation_snippets(response, [("doc.pdf", doc)])

    assert len(citations) == 1
    assert citations[0]["anchor"] == "five years commencing"
    assert "five years commencing" in citations[0]["snippet"]
    # The embedded newline from the document is collapsed to a space.
    assert "\n" not in citations[0]["snippet"]


def test_extract_citation_snippets_anchor_is_case_insensitive():
    doc = "--- Page 1 ---\nRESTRICTIVE COVENANTS section at the top.\n"
    response = 'Restrictive stuff [cite:1|"restrictive covenants"].'
    citations = extract_citation_snippets(response, [("doc.pdf", doc)])

    assert len(citations) == 1
    # Casing is preserved from the document, not the marker.
    assert citations[0]["anchor"] == "RESTRICTIVE COVENANTS"


def test_extract_citation_snippets_snippet_is_bounded_to_current_page():
    doc = (
        "--- Page 1 ---\n"
        "Short page one.\n"
        "\n"
        "--- Page 2 ---\n"
        "Entirely different content on page two.\n"
    )
    response = "Summary [cite:1]."
    citations = extract_citation_snippets(response, [("doc.pdf", doc)])

    assert len(citations) == 1
    # The old code took 250 chars regardless of page boundary, which would
    # have dragged page 2's content into a page-1 citation.
    assert "Entirely different content on page two" not in citations[0]["snippet"]


def test_extract_citation_snippets_snippet_starts_at_line_break_not_mid_word():
    # Reported regression: fixed 50-char lead-in dragged the tail of the
    # previous paragraph into the snippet, producing things like
    # "sting ground level at the date of the conveyance. Easements ...".
    # The snippet should snap to the line before the anchor, not mid-word.
    doc = (
        "--- Page 2 ---\n"
        "Some boilerplate clause ending with the words existing ground level at "
        "the date of the conveyance.\n"
        "Easements\n"
        "(a) Right of way: The property has the benefit of a right of way.\n"
    )
    response = 'See the easements section [cite:2|"right of way"].'
    citations = extract_citation_snippets(response, [("doc.pdf", doc)])
    assert len(citations) == 1
    snippet = citations[0]["snippet"]
    assert "Easements" in snippet
    # The previous paragraph's fragment must not leak into the snippet.
    assert "sting" not in snippet
    assert "existing ground level" not in snippet


def test_extract_citation_snippets_anchored_field_is_none_for_bare_marker():
    # Bare `[cite:N]` with no anchor still works as a fallback and reports
    # anchor=None so the UI knows not to try highlighting.
    response = "Five years [cite:3]."
    citations = extract_citation_snippets(response, _SAMPLE_DOCS)
    assert len(citations) == 1
    assert citations[0]["anchor"] is None


# ── multi-document citation resolution ────────────────────────────────────────


_MULTI_DOCS: list[tuple[str, str]] = [
    ("title-report.pdf", "--- Page 1 ---\nTitle Report LN782451\n"),
    ("mortgage-deed.pdf", "--- Page 1 ---\nMortgage Deed 1988\n"),
]


def test_extract_citation_snippets_multi_doc_anchor_picks_right_document():
    # Two documents both have page 1. The anchor phrase disambiguates which
    # document each marker belongs to — "Mortgage Deed 1988" lives only in
    # the second doc.
    response = (
        'Document titles: "Title Report LN782451" [cite:1|"Title Report LN782451"] '
        'and "Mortgage Deed 1988" [cite:1|"Mortgage Deed 1988"].'
    )
    citations = extract_citation_snippets(response, _MULTI_DOCS)

    assert len(citations) == 2
    assert citations[0]["filename"] == "title-report.pdf"
    assert citations[0]["page_number"] == 1
    assert "Title Report LN782451" in citations[0]["snippet"]
    assert citations[1]["filename"] == "mortgage-deed.pdf"
    assert citations[1]["page_number"] == 1
    assert "Mortgage Deed 1988" in citations[1]["snippet"]


def test_extract_citation_snippets_multi_doc_dedup_by_filename_and_page():
    # The same (filename, page, anchor) tuple must still dedup, but identical
    # page numbers in different documents remain distinct.
    response = (
        '[cite:1|"Title Report LN782451"] and again [cite:1|"Title Report LN782451"] '
        'and the other doc [cite:1|"Mortgage Deed 1988"].'
    )
    citations = extract_citation_snippets(response, _MULTI_DOCS)

    assert len(citations) == 2
    filenames = {c["filename"] for c in citations}
    assert filenames == {"title-report.pdf", "mortgage-deed.pdf"}


def test_extract_citation_snippets_same_page_different_anchors_yield_two_citations():
    # Reported regression: on a page with several distinct passages, the model
    # cites each one with a different anchor. The old dedup key was
    # (filename, page), which collapsed both markers into one and showed only
    # the passage the model happened to cite first.
    doc = (
        "--- Page 2 ---\n"
        "Restrictive Covenants\n"
        "(i) Covenant not to use for industrial purposes: The property shall not be used "
        "for any industrial or manufacturing purpose.\n"
        "Noted Entries\n"
        "(a) Planning permission B/2023/4521: Planning permission was granted for a "
        "residential development of 48 units.\n"
    )
    response = (
        'Restrictions include [cite:2|"industrial or manufacturing purpose"]. '
        'Planning grants [cite:2|"Planning permission was granted"].'
    )
    citations = extract_citation_snippets(response, [("title-report.pdf", doc)])

    assert len(citations) == 2
    anchors = [c["anchor"] for c in citations]
    assert "industrial or manufacturing purpose" in anchors
    assert "Planning permission was granted" in anchors
    # Each citation's snippet is centered on its own anchor, not the other's.
    planning_citation = next(
        c for c in citations if c["anchor"] == "Planning permission was granted"
    )
    assert "Planning permission" in planning_citation["snippet"]
    assert "industrial or manufacturing" not in planning_citation["snippet"]


def test_extract_citation_snippets_snippet_grows_to_contain_long_anchor():
    # Reported regression: the model emitted anchors ~30-50 words long
    # (ignoring the 3-15 word prompt guidance). The fixed 250-char snippet
    # truncated them mid-phrase, so the frontend's substring lookup for the
    # highlight returned -1 and the anchor silently failed to highlight.
    # The snippet must always contain the full matched anchor, growing past
    # _SNIPPET_LENGTH when necessary.
    long_anchor = (
        "No building or structure shall be erected on the property which exceeds "
        "four (4) storeys in height, measured from the existing ground level at "
        "the date of the conveyance"
    )
    doc = (
        "--- Page 2 ---\n"
        "Some preamble sentence that comes before the cited covenant clause.\n"
        "(iii) Covenant not to build above 4 storeys: "
        + long_anchor
        + ".\n"
        "Trailing content on the next line.\n"
    )
    response = f'Height is capped [cite:2|"{long_anchor}"].'
    citations = extract_citation_snippets(response, [("title-report.pdf", doc)])

    assert len(citations) == 1
    snippet = citations[0]["snippet"]
    matched_anchor = citations[0]["anchor"]
    assert matched_anchor is not None
    # The anchor (after whitespace collapse) must be findable in the snippet
    # — that is exactly what the UI uses to place the highlight.
    assert matched_anchor in snippet


def test_extract_citation_snippets_anchor_matches_across_smart_quotes_and_dashes():
    # PDFs often carry Unicode typography (— ' ") while the model, copying
    # from memory, frequently emits the ASCII equivalents (- ' "). The match
    # must tolerate that mismatch so the anchor still resolves and gets
    # highlighted.
    doc = (
        "--- Page 1 ---\n"
        "Official Title Report \u2014 LN782451 regarding the tenant\u2019s covenant.\n"
    )
    response = (
        'The title report [cite:1|"Title Report - LN782451"] and the '
        'tenant [cite:1|"tenant\'s covenant"].'
    )
    citations = extract_citation_snippets(response, [("doc.pdf", doc)])

    assert len(citations) == 2
    # The matched anchor is returned in the document's original typography so
    # the frontend can highlight the actual characters in the snippet.
    assert citations[0]["anchor"] == "Title Report \u2014 LN782451"
    assert citations[1]["anchor"] == "tenant\u2019s covenant"


def test_extract_citation_snippets_bare_marker_falls_back_to_first_doc():
    # Without an anchor, the first document that has page N wins. This
    # preserves the legacy single-doc behaviour for bare `[cite:N]`.
    response = "Something about page 1 [cite:1]."
    citations = extract_citation_snippets(response, _MULTI_DOCS)

    assert len(citations) == 1
    assert citations[0]["filename"] == "title-report.pdf"


def test_extract_citation_snippets_drops_marker_when_anchor_missing_from_every_doc():
    # Same rule applies across documents: if no doc's page N contains the
    # anchor, the marker is dropped rather than attributed to the first
    # candidate with a page-start snippet.
    response = '[cite:1|"this phrase is not in either document"].'
    citations = extract_citation_snippets(response, _MULTI_DOCS)

    assert citations == []


# ── strip_citation_markers ─────────────────────────────────────────────────────


def test_strip_citation_markers_removes_all_occurrences():
    text = "The term is five years [cite:3]. The indemnity is broad [cite:7]."
    assert strip_citation_markers(text) == "The term is five years. The indemnity is broad."


def test_strip_citation_markers_handles_anchored_form():
    text = 'The term is five years [cite:3|"term is five years"]. Next sentence.'
    assert strip_citation_markers(text) == "The term is five years. Next sentence."


def test_strip_citation_markers_handles_mixed_anchored_and_bare():
    text = 'Anchored [cite:1|"anchor phrase"] and bare [cite:2] too.'
    assert strip_citation_markers(text) == "Anchored and bare too."


def test_strip_citation_markers_returns_unchanged_when_no_markers():
    text = "No markers here."
    assert strip_citation_markers(text) == "No markers here."
