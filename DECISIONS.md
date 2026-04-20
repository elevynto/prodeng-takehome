Passage Verification Panel

## What the feature does

A passage-level verification UI beneath every AI answer. Each card quotes an actual passage from a specific page of a specific document, with the most load-bearing phrase highlighted both in the card and inside the PDF viewer.

- **Anchored markers.** The model emits `[cite:N|"exact phrase"]` alongside each grounded claim in its answer.
- **Verbatim resolution.** The backend locates the phrase verbatim on page N of the named document (whitespace-tolerant, Unicode-normalized).
- **Drop-on-fail.** Markers that can't be resolved are dropped rather than shown without a highlight — the user never sees an unverifiable passage.
- **Jump + highlight.** Clicking "View on page N" jumps the viewer to that page and amber-highlights the exact phrase on the PDF itself.

## The insight that drove it

### The data

Analysis of [data/usage_events.csv](./data/usage_events.csv) (302 AI responses, 102 feedback events, 50 users) made the failure mode concrete:

- 16% of answers (49/302) cited zero document sources.
- Those zero-citation answers correlated strongly with dissatisfaction — **52%** of thumbs-down sessions contained at least one, vs **30%** of thumbs-up.
- They were also long (avg > 1,000 chars) and confidently phrased — authoritative-sounding prose with no tether to the document.

### The customer signal

[data/customer_feedback.md](./data/customer_feedback.md) confirmed it was the #1 complaint:

> "cited a clause that doesn't exist"
> "sounds completely authoritative and is just... not in the document"
> "when it cites section 4.2, it's magic; when it doesn't cite anything specific, I have to go find it myself anyway"

### Why the existing UI didn't help

The "N sources cited" line came from a regex-over-response-text count — it counted words like "section" and "page" *in the model's prose*, not evidence from the document. A confident hallucination could easily score a high count; the metric was decorative, occasionally misleading.

## Why this over the alternatives

### Options considered

- **(a) Make the existing regex count more prominent.** Doesn't move the needle — the number is still disconnected from actual document text. Polishing its presentation polishes a vanity metric.
- **(b) Add a retrieval layer (RAG, vector search).** Solves a different problem — *finding* relevant material — when the problem at hand is *binding* answers to material already in scope of the conversation.
- **(c) Anchored markers.** The smallest change that makes hallucination visible at the pixel level. Chosen.

### Why anchored markers

- The model names a verifiable fragment of text; the backend verifies it exists verbatim on the cited page; unverifiable markers are refused rather than displayed.
- No new infrastructure, no index, no retrieval cost — the evidence is already in the prompt context.
- Multi-document disambiguation falls out of the same mechanism: when several docs are in scope, the anchor phrase itself is what identifies which one the model meant.

## What I'd do next with more time

### The biggest remaining gap

The model's anchor-selection accuracy. In testing, it still occasionally paraphrases rather than quoting verbatim, and those markers get dropped silently. Next I'd:

- Build a small golden-anchor eval set of known-good responses.
- Tune the prompt against that eval to reduce paraphrase rate.
- Add a post-generation self-check pass where the model verifies each anchor against the page before the response is finalized.

### Downstream improvements

- **Scroll-to-highlight.** Bring the amber mark into view, not just the page — long pages currently require the user to eyeball it.
- **Fuzzy fallback.** Conservative near-miss matching (e.g., model adds one extra qualifier word), with a confidence threshold so false positives stay rare.
- **Image-bearing PDFs.** Extend the extractor past PyMuPDF's plain-text path, which misses scanned or image-based content entirely.
- **"Verify this passage" action.** A lightweight user-flagged feedback loop that re-runs the anchor resolution on demand, producing a real signal for future evals.
- **More file format upload options.** Currently you can only upload pdf.
- **Make responsive.** Currently the app is not built for mobile.
