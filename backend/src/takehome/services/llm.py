from __future__ import annotations

import re
from collections.abc import AsyncIterator
from typing import Any

from pydantic_ai import Agent

agent = Agent(
    "anthropic:claude-haiku-4-5-20251001",
    system_prompt=(
        "You are a helpful legal document assistant for commercial real estate lawyers. "
        "You help lawyers review and understand documents during due diligence.\n\n"
        "IMPORTANT INSTRUCTIONS:\n"
        "- Answer questions based on the document content provided.\n"
        "- When referencing specific parts of a document, cite the relevant section or clause.\n"
        "- If multiple documents are supplied, each is wrapped in a <document filename=\"...\"> tag. "
        "When drawing from one, state its filename so the reader knows which document the answer refers to.\n"
        "- If the answer is not in any supplied document, say so clearly. Do not fabricate information.\n"
        "- Be concise and precise. Lawyers value accuracy over verbosity.\n\n"
        "CITATION MARKERS:\n"
        "When a specific page's content is the basis of an affirmative statement in your "
        "answer, append a marker in the form [cite:N|\"exact phrase\"]:\n"
        "- N is the page number.\n"
        "- The quoted phrase MUST be short — 3 to 15 words. Never quote a full clause or "
        "paragraph back. A short verbatim phrase is easier to locate on the page and is "
        "what gets highlighted in the snippet. If the supporting passage is long, pick the "
        "most distinctive short fragment from it (a few content words, not the whole thing).\n"
        "- Copy the wording exactly from the document, character-for-character including "
        "punctuation, so it can be located on the page. Anchors that do not appear "
        "verbatim on page N will be dropped — the citation will not be shown at all. "
        "Do not paraphrase, summarize, or invent text.\n"
        "- When multiple documents are supplied, the anchored phrase is how the system "
        "identifies which document each citation belongs to — pick a phrase that actually "
        "appears in the document you are drawing from.\n"
        "Any concrete fact you state from a document — titles, dates, names, values, "
        "clause wording — is a citation opportunity; emit an anchored marker even inside "
        "short or bulleted answers.\n"
        "Examples:\n"
        "  The lease term is five years [cite:3|\"term is five years commencing\"].\n"
        "  The tenant indemnifies the landlord [cite:7|\"tenant shall indemnify the landlord\"].\n"
        "  Document titles: \"Title Report LN782451\" [cite:1|\"Title Report LN782451\"] "
        "and \"Mortgage Deed 1988\" [cite:1|\"Mortgage Deed 1988\"].\n"
        "If you genuinely cannot produce a verbatim anchor, falling back to the bare "
        "[cite:N] form is acceptable — but prefer the anchored form.\n"
        "Do NOT use a marker for any of the following:\n"
        "- Statements of absence (e.g. \"there is nothing about X on page N\").\n"
        "- Passages that merely describe what topics a page covers in general terms.\n"
        "- Negations or denials, even if they reference a page.\n"
        "When the user's question names a page (e.g. \"what's on page 2?\") and your answer "
        "is genuinely drawn from that page, do emit the anchored marker — that is the "
        "exact case a citation is for. The test is whether page N's content supports the "
        "statement, not where the page number was first mentioned.\n"
        "If in doubt, omit the marker — a missing marker is preferable to a misleading one."
    ),
)


async def generate_title(user_message: str) -> str:
    """Generate a 3-5 word conversation title from the first user message."""
    result = await agent.run(
        f"Generate a concise 3-5 word title for a conversation that starts with: '{user_message}'. "
        "Return only the title, nothing else."
    )
    title = str(result.output).strip().strip('"').strip("'")
    # Truncate if too long
    if len(title) > 100:
        title = title[:97] + "..."
    return title


def _build_prompt(
    user_message: str,
    document_texts: list[tuple[str, str]] | None,
    conversation_history: list[dict[str, str]],
) -> str:
    """Assemble the full prompt sent to the LLM, including document context and history."""
    parts: list[str] = []

    if document_texts:
        intro = (
            "The following documents are being discussed:"
            if len(document_texts) > 1
            else "The following is the content of the document being discussed:"
        )
        parts.append(intro + "\n")
        for filename, text in document_texts:
            parts.append(f'<document filename="{filename}">\n{text}\n</document>\n')
    else:
        parts.append(
            "No document has been uploaded yet. If the user asks about a document, "
            "let them know they need to upload one first.\n"
        )

    if conversation_history:
        parts.append("Previous conversation:\n")
        for msg in conversation_history:
            role = msg["role"]
            content = msg["content"]
            if role == "user":
                parts.append(f"User: {content}\n")
            elif role == "assistant":
                parts.append(f"Assistant: {content}\n")
        parts.append("\n")

    parts.append(f"User: {user_message}")

    return "\n".join(parts)


async def chat_with_document(
    user_message: str,
    document_texts: list[tuple[str, str]] | None,
    conversation_history: list[dict[str, str]],
) -> AsyncIterator[str]:
    """Stream a response to the user's message, yielding text chunks.

    `document_texts` is a list of `(filename, extracted_text)` tuples, one per
    document attached to the conversation. Each is wrapped in its own
    `<document filename="...">` block so the model can distinguish them.
    """
    full_prompt = _build_prompt(user_message, document_texts, conversation_history)

    async with agent.run_stream(full_prompt) as result:
        async for text in result.stream_text(delta=True):
            yield text


def count_sources_cited(response: str) -> int:
    """Count the number of references to document sections, clauses, pages, etc."""
    patterns = [
        r"section\s+\d+",
        r"clause\s+\d+",
        r"page\s+\d+",
        r"paragraph\s+\d+",
    ]
    count = 0
    for pattern in patterns:
        count += len(re.findall(pattern, response, re.IGNORECASE))
    return count


_SNIPPET_LENGTH = 250
_ANCHOR_LEAD_IN = 100
CITATION_MARKER_PATTERN = re.compile(r'\[cite:(\d+)(?:\|"([^"]+)")?\]')
_NEXT_PAGE_MARKER_PATTERN = re.compile(r"\n--- Page \d+ ---\n")

# PDF extraction routinely preserves Unicode typography (smart quotes, em/en
# dashes, non-breaking spaces) while the model, copying from memory, often
# emits the ASCII equivalents. Map those 1:1 before searching so an anchor
# like `"Title Report - LN782451"` still finds `"Title Report — LN782451"`.
# Keep every substitution single-character so regex match positions in the
# normalized text still index correctly into the original.
_MATCH_NORMALIZATION = str.maketrans(
    {
        "\u2018": "'",  # left single quote
        "\u2019": "'",  # right single quote / apostrophe
        "\u201c": '"',  # left double quote
        "\u201d": '"',  # right double quote
        "\u2013": "-",  # en dash
        "\u2014": "-",  # em dash
        "\u2212": "-",  # minus sign
        "\u00a0": " ",  # non-breaking space
    }
)


def _normalize_for_matching(text: str) -> str:
    return text.translate(_MATCH_NORMALIZATION)


def extract_citation_snippets(
    response: str, documents: list[tuple[str, str]]
) -> list[dict[str, Any]]:
    """Extract a snippet for each unique `[cite:N|"anchor"]` marker.

    `documents` is a list of `(filename, extracted_text)` tuples — one per
    document attached to the conversation. Each document's extracted text
    has its own `--- Page N ---` markers numbered from 1, so the same page
    number can exist in several documents. The anchor phrase is how we
    disambiguate: a marker is attributed to the first document whose page N
    contains the anchor. Without an anchor (bare `[cite:N]`), the first
    document that has page N wins.

    The snippet is always bounded to the resolved document's page N.
    Citations dedup by `(filename, page_number, anchor)` — two markers on
    the same page with distinct anchors produce two distinct entries, which
    is how the model cites several passages on one page. Each citation
    includes the resolving `filename` so the UI can label it and route
    "View page" clicks to the right document.

    Returns an empty list when no documents are supplied or no markers are
    present.
    """
    if not documents:
        return []
    valid_documents = [(fn, text) for fn, text in documents if text]
    if not valid_documents:
        return []
    citations: list[dict[str, Any]] = []
    seen: set[tuple[str, int, str | None]] = set()
    for match in CITATION_MARKER_PATTERN.finditer(response):
        page_number = int(match.group(1))
        anchor = match.group(2)
        key = (page_number, anchor)  # filename gets added after resolution
        resolved = _resolve_citation_page(valid_documents, page_number, anchor)
        if resolved is None:
            continue
        filename, page_text = resolved
        dedup_key = (filename, *key)
        if dedup_key in seen:
            continue
        seen.add(dedup_key)
        snippet, matched_anchor = _snippet_for_page(page_text, anchor)
        citations.append(
            {
                "reference": f"page {page_number}",
                "page_number": page_number,
                "filename": filename,
                "snippet": snippet,
                "anchor": matched_anchor,
            }
        )
    return citations


def _resolve_citation_page(
    documents: list[tuple[str, str]], page_number: int, anchor: str | None
) -> tuple[str, str] | None:
    """Pick the (filename, page_text) that a `[cite:N|"anchor"]` refers to.

    Gathers every document that has page N. With an anchor, returns the
    first whose page N contains it (whitespace-tolerant, case-insensitive
    match, same as the snippet extractor). An anchored marker whose anchor
    cannot be located on any candidate's page N returns None — we refuse
    to silently attribute it to the first doc with a bogus page-start
    snippet, because the frontend can't highlight it and the citation
    would be misleading. Without an anchor, returns the first document
    that has page N. Returns None when no document has that page at all.
    """
    page_marker = f"--- Page {page_number} ---\n"
    candidates: list[tuple[str, str]] = []
    for filename, text in documents:
        marker_idx = text.find(page_marker)
        if marker_idx == -1:
            continue
        page_start = marker_idx + len(page_marker)
        next_marker = _NEXT_PAGE_MARKER_PATTERN.search(text, page_start)
        page_end = next_marker.start() if next_marker else len(text)
        candidates.append((filename, text[page_start:page_end]))

    if not candidates:
        return None

    if anchor is None:
        return candidates[0]

    tokens = [re.escape(t) for t in _normalize_for_matching(anchor).split() if t]
    if not tokens:
        return None
    pattern = r"\s+".join(tokens)
    for filename, page_text in candidates:
        if re.search(pattern, _normalize_for_matching(page_text), re.IGNORECASE):
            return filename, page_text
    return None


def _snippet_for_page(
    page_text: str, anchor: str | None
) -> tuple[str, str | None]:
    """Return (snippet, matched_anchor) for a page.

    When anchor is provided, search page_text with whitespace runs in the
    anchor expanded to `\\s+` so PDF line-wraps don't defeat the match. The
    snippet begins at the nearest line or paragraph break within the lead-in
    window (falling back to the anchor position when none exists), which
    prevents the snippet from trailing the unrelated end of a prior section.
    The snippet always extends far enough to contain the full matched anchor
    — otherwise the frontend's substring lookup for highlighting fails when
    the model emits a long anchor. Both the snippet and the matched anchor
    have their whitespace collapsed to single spaces before being returned —
    PyMuPDF wraps lines at column width and those breaks are noise in a UI
    snippet.
    """
    if anchor:
        tokens = [re.escape(t) for t in _normalize_for_matching(anchor).split() if t]
        if tokens:
            pattern = r"\s+".join(tokens)
            normalized_page = _normalize_for_matching(page_text)
            match = re.search(pattern, normalized_page, re.IGNORECASE)
            if match is not None:
                # Normalization is 1:1 so match positions index into the
                # original page_text too; slice from there so the snippet
                # and matched anchor preserve the document's real typography.
                snippet_start = _snippet_start_near(page_text, match.start())
                # Grow the snippet past the fixed length whenever the anchor
                # itself extends beyond it — otherwise a long anchor's tail
                # is truncated and the frontend highlight lookup fails.
                snippet_end = min(
                    len(page_text),
                    max(snippet_start + _SNIPPET_LENGTH, match.end()),
                )
                raw_snippet = page_text[snippet_start:snippet_end]
                raw_anchor = page_text[match.start() : match.end()]
                return (
                    _collapse_whitespace(raw_snippet),
                    _collapse_whitespace(raw_anchor),
                )
    return _collapse_whitespace(page_text[:_SNIPPET_LENGTH]), None


def _snippet_start_near(page_text: str, anchor_start: int) -> int:
    """Pick a readable starting point within _ANCHOR_LEAD_IN chars of the anchor.

    Prefer the *earliest* paragraph or line break in the window (maximising
    clean lead-in context, so section labels like "Easements" get pulled in
    when they fit). Falls back to the anchor itself when no break is
    available, which avoids starting mid-word in the tail of a prior section.
    """
    window_start = max(0, anchor_start - _ANCHOR_LEAD_IN)
    window = page_text[window_start:anchor_start]
    paragraph_break = window.find("\n\n")
    if paragraph_break != -1:
        return window_start + paragraph_break + 2
    line_break = window.find("\n")
    if line_break != -1:
        return window_start + line_break + 1
    return anchor_start


def _collapse_whitespace(text: str) -> str:
    """Collapse all whitespace runs to single spaces and strip the ends."""
    return re.sub(r"\s+", " ", text).strip()


def strip_citation_markers(text: str) -> str:
    """Remove `[cite:N]` and `[cite:N|"anchor"]` markers from a response."""
    return re.sub(r'\s*\[cite:\d+(?:\|"[^"]+")?\]', "", text)
