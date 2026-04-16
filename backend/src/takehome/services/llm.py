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
        "When a specific page's content is the basis of an affirmative statement in your answer, "
        "append [cite:N] at the end of that sentence, where N is the page number. "
        "Only use [cite:N] when the page actually supports the statement.\n"
        "Do NOT use [cite:N] for any of the following:\n"
        "- Statements of absence (e.g. \"there is nothing about X on page N\").\n"
        "- Passages that merely describe what topics a page covers in general terms.\n"
        "- Page numbers that originate from the user's own question rather than from the document.\n"
        "- Negations or denials, even if they reference a page.\n"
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
CITATION_MARKER_PATTERN = re.compile(r"\[cite:(\d+)\]")


def extract_citation_snippets(
    response: str, document_text: str | None
) -> list[dict[str, Any]]:
    """Extract a snippet for each unique `[cite:N]` marker in the response.

    The model is instructed to emit `[cite:N]` only when page N's content is the
    basis of an affirmative statement. For each unique N, we find the
    `--- Page N ---\\n` marker in document_text and take the first ~250
    characters that follow as the snippet. Markers whose page is missing from
    the document are skipped. Returns an empty list when document_text is None,
    empty, or no markers are present.
    """
    if not document_text:
        return []
    citations: list[dict[str, Any]] = []
    seen: set[int] = set()
    for match in CITATION_MARKER_PATTERN.finditer(response):
        page_number = int(match.group(1))
        if page_number in seen:
            continue
        marker = f"--- Page {page_number} ---\n"
        idx = document_text.find(marker)
        if idx == -1:
            continue
        snippet_start = idx + len(marker)
        snippet = document_text[snippet_start : snippet_start + _SNIPPET_LENGTH]
        seen.add(page_number)
        citations.append(
            {
                "reference": f"page {page_number}",
                "page_number": page_number,
                "snippet": snippet,
            }
        )
    return citations


def strip_citation_markers(text: str) -> str:
    """Remove `[cite:N]` markers from a response so users never see them."""
    return re.sub(r"\s*\[cite:\d+\]", "", text)
