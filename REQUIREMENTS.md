# Current application:

You’ve received a React application (TypeScript, shadcn/ui, Tailwind CSS) for legal document Q&A. It’s a ChatGPT-style interface where users can:

- Create new conversations from a sidebar conversation list
- Upload a document to a conversation
- Ask questions about the document in a chat interface
- View the uploaded document in a reader panel on the right
- Receive AI-generated answers that reference the document

The app is functional but limited, it was built quickly under a tight deadline in order to get a MVP out in front of users. Currently, each conversation only supports **a single document**.

Also refer to the [README.md](./README.md) file for some more details.

# General requirements:

- Identify what’s valuable and make smart tradeoffs
- Build in a way that feels refined and intuitive

# Requirement_1:

- The application has no testing whatsoever. Implement:
  - Vitest unit tests
  - React testing library with Vitest for ui tests
  - Cypress for e2e tests. 
  - pytest-httpx (mock HTTP/LLM) for Backend routes
  - pytest-cov for backend coverage
- The aim is to ensure the app works correctly and to also make your verification for your changes as reliable as possible.

# Requirement_2:

Your users are commercial real estate lawyers doing due diligence. They review leases, title reports, environmental assessments, purchase agreements, and more — often dozens of documents per deal. They need to ask questions across multiple documents, not just one. Be sure to ensure that file handling, optimisation etc. is done to the best standard.

Extend the application so that conversations can contain **multiple documents**. Users should be able to:

- Upload additional documents to an existing conversation
  - user must be able to select multiple documents in the file browser (pdf only)
- See which documents are loaded in the current conversation
  - Currently, when you add a document using the Paperclip button it then gets disabled but now it should not. 
  - Have a limit of 10 docs max and instead of "Document already uploaded" show "Max documents added".
  - When a document is added a thin card should be added to the div that contains the textarea component
    - I'm referring to the textarea component that initially had `placeholder="Ask a question about your document..."`
  - each card should remain on the same row which should be above the textarea component
  - a custom scroll bar (slim and rounded) should appear if the cards overflow to scroll left or right
  - the document card should contain:
    - a document icon aligned left
    - the document title (truncates if too long)
    - the document type beneath the title
    - a remove button (x)
    - a tooltip that shows the full title when hovering over the card
    - a tooltip that shows 'Remove file' when you hover over remove button
    - hover styles for both card or remove button hover
- Ask questions that can reference any or all uploaded documents
- View any of the uploaded documents in the reader panel
  - inside the DocumentViewer file create a new column that sits to the right that contains a list of button-cards
  - clicking a card switches to that document
  - clicking the remove button removes that component
    - the document title (truncates if too long)
    - the document type beneath the title
    - a remove button (x) that only appears when you hover over the card.
    - a tooltip that shows the full title when hovering over the card
    - a tooltip that shows 'Remove file' when you hover over remove button
- The state for the selected documents in the textarea container and the one in the DocumentViewer must be the same
  - They must show the same documents
  - Removing one document from either location means it also goes from the other
  - Ensure you use react context or whatever you believe is best practice for this

**Requirements:**

- The AI should be able to answer questions that span across uploaded documents
- Previously uploaded documents should persist when new ones are added


# Requirement_3:

## Implementation

### Backend

**1. `backend/src/takehome/services/llm.py`**

Add `extract_citation_snippets(response: str, document_text: str) -> list[dict]`:
- Reuse the existing page-number regex pattern (`r"page\s+(\d+)"`) to find page references in the response
- The extracted text already has `"--- Page N ---\n"` markers (from PyMuPDF in the document service)
- For each referenced page N, extract the first ~250 characters after its `--- Page N ---` marker as the snippet
- Return `[{"reference": "page 12", "page_number": 12, "snippet": "..."}]`
- Deduplicate by page number (same page cited twice → one snippet)

**2. `backend/src/takehome/db/models.py`**

Add to `Message`:
```python
citations_json: Mapped[str | None] = mapped_column(Text, nullable=True)
```

**3. `alembic/versions/002_add_citations_json.py`**

New migration adding `citations_json TEXT NULL` to `messages`.

**4. `backend/src/takehome/web/routers/messages.py`**

- After streaming completes, call `extract_citation_snippets(full_response, document_text)` (guard for `document_text is None`)
- Save `json.dumps(citations)` to `assistant_message.citations_json`
- Add `citations` list to the `"message"` SSE event payload
- Add `citations: list[dict]` field to `MessageOut` schema; deserialize from `citations_json` in the GET endpoint

### Frontend

**5. `frontend/src/types.ts`**

```ts
export interface Citation {
  reference: string;   // e.g. "page 12"
  page_number: number;
  snippet: string;
}

// Add to Message:
citations?: Citation[];
```

**6. `frontend/src/components/SourcesPanel.tsx`** (new file)

Component props: `{ citations: Citation[], sources_cited: number, onJumpToPage: (page: number) => void }`

Behaviour:
- `sources_cited === 0`: render amber badge with `TriangleAlert` icon — "No document references found — verify this answer independently"
- `sources_cited > 0 && citations empty`: fall back to current plain text (edge case while old messages load)
- `citations.length > 0`: render a collapsed `"N sources cited"` button (using a `ChevronDown` toggle). When expanded, show citation cards:
  - Reference label (e.g. "Page 12")
  - Snippet text (truncated, monospace-ish, neutral-100 bg)
  - `"View page N →"` button that calls `onJumpToPage(page_number)`

**7. `frontend/src/components/MessageBubble.tsx`**

- Add `onJumpToPage: (page: number) => void` to `MessageBubbleProps`
- Replace the current `{message.sources_cited > 0 && <p>...sources cited</p>}` with `<SourcesPanel citations={message.citations ?? []} sources_cited={message.sources_cited} onJumpToPage={onJumpToPage} />`

**8. `frontend/src/App.tsx`**

- Add `jumpToPage` state: `const [jumpToPage, setJumpToPage] = useState<number | null>(null)`
- Pass `onJumpToPage={setJumpToPage}` through `ChatWindow` → `MessageBubble`
- Pass `jumpToPage` to `DocumentViewer`; reset to null after consumption

**9. `frontend/src/components/ChatWindow.tsx`**

- Thread `onJumpToPage` prop down to `MessageBubble`

**10. `frontend/src/components/DocumentViewer.tsx`**

- Add `jumpToPage?: number | null` to props
- Add `useEffect` that calls `setCurrentPage(jumpToPage)` when `jumpToPage` changes (and is non-null, within bounds)

---

## Files modified

| File | Change |
|---|---|
| `backend/src/takehome/services/llm.py` | Add `extract_citation_snippets()` |
| `backend/src/takehome/db/models.py` | Add `citations_json` column |
| `alembic/versions/002_add_citations_json.py` | New migration |
| `backend/src/takehome/web/routers/messages.py` | Call extraction, save citations, update schema |
| `frontend/src/types.ts` | Add `Citation` type, update `Message` |
| `frontend/src/components/SourcesPanel.tsx` | New component |
| `frontend/src/components/MessageBubble.tsx` | Use SourcesPanel, add onJumpToPage prop |
| `frontend/src/components/ChatWindow.tsx` | Thread onJumpToPage prop |
| `frontend/src/App.tsx` | jumpToPage state + callback |
| `frontend/src/components/DocumentViewer.tsx` | Accept jumpToPage prop, useEffect |

---

## Verification

1. Start backend + frontend (`uvicorn` + `npm run dev`)
2. Create a conversation, upload a PDF
3. Ask a question that references a specific page — confirm citation cards appear with correct snippet text and "View page N" button navigates the viewer
4. Ask a vague/general question that produces no page citations — confirm amber "Unverified" warning appears
5. Load an old message (no `citations_json`) — confirm graceful fallback (plain count or nothing)
6. Run `alembic upgrade head` on a fresh DB to confirm migration applies cleanly


# Requirement_4:

- Refactor and optimise the work you have done so far
- Add/update to all the unit, ui and end-to-end tests to ensure the implementations are all fully resilient. 
- Be sure to implement best practice throughout (including a11y etc).
- Clean up anything in the codebase that could be improved or optimised.