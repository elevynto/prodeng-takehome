# SPEC.md

## Slice Overview

The **Bridge shim** column lists any temporary forward-compat edits needed to keep cross-layer consumers runnable until the consuming slice lands. Leave blank when none.

| # | Slice | Requirement | Bridge shim | Status |
|---|-------|-------------|-------------|--------|
| 1 | Backend test infrastructure | Req_1 | | [completed] |
| 2 | Backend service unit tests | Req_1 | | [completed] |
| 3 | Backend route tests | Req_1 | | [completed] |
| 4 | Frontend test infrastructure | Req_1 | | [completed] |
| 5 | Frontend component unit tests | Req_1 | | [completed] |
| 6 | Cypress e2e baseline | Req_1 | | [completed] |
| 7 | Multi-doc backend model + migration | Req_2 | `use-document.ts`: read `documents[0]` with `document` fallback until Slice 10 | [completed] |
| 8 | Multi-doc LLM service | Req_2 | | [completed] |
| 9 | Multi-doc types + API layer | Req_2 | | [completed] |
| 10 | Document state context | Req_2 | | [completed] |
| 11 | ChatInput document cards | Req_2 | | [completed] |
| 12 | DocumentViewer document list sidebar | Req_2 | | [completed] |
| 13 | Multi-doc integration + tests | Req_2 | | [completed] |
| 14 | Citation extraction function | Req_3 | | [completed] |
| 15 | Citations model + migration | Req_3 | | [completed] |
| 16 | Messages router citation wiring | Req_3 | | [completed] |
| 17 | SourcesPanel component | Req_3 | | [completed] |
| 18 | Citation frontend wiring | Req_3 | | [completed] |
| 19 | Citation tests | Req_3 | | [completed] |
| 20 | Backend refactor + optimise | Req_4 | | [completed] |
| 21 | Frontend refactor + optimise | Req_4 | | [completed] |
| 22 | Accessibility audit + fixes | Req_4 | | [completed] |
| 23 | Full test suite hardening + coverage | Req_4 | | [completed] |

---

## Slice Details

---

### Slice 1 — Backend test infrastructure

**Goal:** Install `pytest-httpx` and `pytest-cov`, wire up `conftest.py` with async test client and in-memory SQLite DB fixtures, and prove the harness works with one smoke test.

**Files**
- `pyproject.toml` — add `pytest-httpx`, `pytest-cov` to `[dependency-groups.dev]`
- `backend/tests/conftest.py` — create async test DB session, override FastAPI dependency, expose `AsyncClient`
- `backend/tests/smoke_test.py` — one passing health-check test to validate the setup

**Key details**
- Use SQLite (`aiosqlite`) for test isolation — no Postgres required in CI
- Override `get_session` dependency via `app.dependency_overrides`
- Coverage target: configured in `pyproject.toml` (`--cov=takehome --cov-report=term-missing`)
- `pytest-httpx` will be used in Slice 3 to intercept outbound Anthropic calls

**Verification**
```bash
docker compose exec backend uv run pytest --cov=takehome backend/tests/
```
All tests green; coverage report prints.

---

### Slice 2 — Backend service unit tests

**Goal:** Unit test the three service modules in isolation.

**Files**
- `backend/tests/services/test_llm.py`
- `backend/tests/services/test_document.py`
- `backend/tests/services/test_conversation.py`

**Key details**

`test_llm.py`
- `count_sources_cited` — test strings with zero, one, and multiple pattern matches across all four regex variants (section, clause, page, paragraph)
- `generate_title` — mock `agent.run` via `pytest-httpx` or monkeypatch; assert truncation at 100 chars
- `chat_with_document` — mock `agent.run_stream`; assert document context injected; assert no-document branch runs

`test_document.py`
- Mock `pymupdf.open` to return predictable page text; assert `"--- Page N ---\n"` markers appear in output
- Assert file is saved under `uploads/` with UUID prefix
- Assert page count returned correctly

`test_conversation.py`
- Test history retrieval returns messages in `created_at` order
- Test title update path

**Verification**
```bash
docker compose exec backend uv run pytest backend/tests/services/ -v
```

---

### Slice 3 — Backend route tests

**Goal:** Integration-test every HTTP route using the async test client from Slice 1, with `pytest-httpx` intercepting all outbound Anthropic calls.

**Files**
- `backend/tests/routes/test_conversations.py`
- `backend/tests/routes/test_documents.py`
- `backend/tests/routes/test_messages.py`

**Key details**

`test_conversations.py`
- `POST /api/conversations` → 201, body has `id`, `title`, `created_at`
- `GET /api/conversations` → list grows after create
- `GET /api/conversations/{id}` → 404 on unknown id
- `DELETE /api/conversations/{id}` → 204; subsequent GET returns 404

`test_documents.py`
- `POST /api/conversations/{id}/documents` with a small in-memory PDF bytes object → 201, `page_count` populated
- Uploading to unknown conversation → 404
- Assert file written to `uploads/` and path stored in DB

`test_messages.py`
- `POST` with no document → SSE stream contains `error` event
- `POST` with document → `pytest-httpx` returns canned Anthropic SSE chunks; assert `message` event emitted; assert `sources_cited` persisted
- `GET /api/conversations/{id}/messages` → returns persisted messages with correct `sources_cited`

**Verification**
```bash
docker compose exec backend uv run pytest backend/tests/routes/ -v --cov=takehome
```

---

### Slice 4 — Frontend test infrastructure

**Goal:** Install Vitest + React Testing Library inside the frontend container and prove the harness works.

**Files**
- `frontend/package.json` — add `vitest`, `@vitest/ui`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom` to `devDependencies`
- `frontend/vite.config.ts` — add `test` block (`environment: 'jsdom'`, `setupFiles`, `globals: true`)
- `frontend/src/test/setup.ts` — import `@testing-library/jest-dom`
- `frontend/src/test/smoke.test.tsx` — render a trivial element; assert it's in the document

**Key details**
- Use `globals: true` in Vitest config so tests don't need to import `describe`/`it`/`expect`
- Add `"test": "vitest run"` and `"test:ui": "vitest --ui"` to `package.json` scripts
- `jsdom` environment handles DOM APIs used by react-pdf and framer-motion

**Verification**
```bash
docker compose exec frontend npm test
```

---

### Slice 5 — Frontend component unit tests

**Goal:** Unit/component tests for every existing component using RTL.

**Files**
- `frontend/src/components/__tests__/ChatSidebar.test.tsx`
- `frontend/src/components/__tests__/ChatInput.test.tsx`
- `frontend/src/components/__tests__/MessageBubble.test.tsx`
- `frontend/src/components/__tests__/EmptyState.test.tsx`

**Key details**

All element queries use `getByRole` with a name matcher — never by index.

`ChatSidebar.test.tsx`
- Renders "New conversation" button; clicking it calls `onCreate`
- Renders a list item per conversation; clicking selects it
- Delete button calls `onDelete` with correct id

`ChatInput.test.tsx`
- Textarea renders with placeholder "Ask a question about your document…"
- Typing and pressing Enter calls `onSend` with trimmed value; clears textarea
- Shift+Enter does not submit
- Paperclip button is present; file input accepts `.pdf` only
- `disabled` prop disables textarea and send button

`MessageBubble.test.tsx`
- User role: renders content in a bubble aligned right
- Assistant role: renders Bot icon; "N sources cited" text appears when `sources_cited > 0`
- System role: renders centred small text
- `StreamingBubble` renders loading dots when content is empty

`EmptyState.test.tsx`
- Renders the call-to-action copy

**Verification**
```bash
docker compose exec frontend npm test -- --reporter=verbose
```

---

### Slice 6 — Cypress e2e baseline

**Goal:** Cypress installed and configured; baseline suite covers the happy path for the existing single-document flow.

**Files**
- `frontend/package.json` — add `cypress` to `devDependencies`; add `"cy:open"` and `"cy:run"` scripts
- `frontend/cypress.config.ts` — base URL `http://localhost:5173`; API intercepts
- `frontend/cypress/support/commands.ts` — shared helpers (`cy.createConversation`, `cy.uploadDocument`)
- `frontend/cypress/e2e/conversation.cy.ts` — baseline suite

**Key details**

`conversation.cy.ts` covers:
1. Landing page shows empty state
2. Create new conversation → appears in sidebar
3. Delete conversation → removed from sidebar
4. Upload a PDF → document viewer appears with filename
5. Type a question + submit → streaming assistant bubble appears
6. Delete conversation cleans up document viewer

Intercept Anthropic via `cy.intercept` returning a canned SSE fixture — tests must not hit the real API.

**Verification**
```bash
just cy   # docker compose run --rm cypress
```
All specs green in headless mode. Cypress runs in its own compose service (`cypress/included` image) so the frontend dev container stays lean; the service is gated behind a `test` profile and does not start with `just dev`.

---

### Slice 7 — Multi-doc backend model + migration

**Goal:** The `Document` model already supports multiple rows per conversation (the FK is already there). This slice audits the existing schema and adds the `alembic` migration only if any column changes are needed; also ensures the conversations router returns `documents: list[DocumentOut]` (plural) rather than `document?: DocumentOut`.

**Files**
- `backend/src/takehome/db/models.py` — verify/confirm no schema change needed (relationship already `list[Document]`)
- `backend/src/takehome/web/routers/conversations.py` — update `ConversationDetailOut` to include `documents: list[DocumentOut]` (plural)
- `backend/src/takehome/web/routers/documents.py` — ensure `GET /api/conversations/{id}/documents` endpoint exists and returns the list
- `alembic/versions/` — add migration only if schema changes are required

**Key details**
- `Conversation.documents` relationship with `cascade="all, delete-orphan"` is already in place
- The `GET /api/conversations/{id}` response currently exposes `document?: DocumentOut` (singular) — change to `documents: list[DocumentOut]`
- The `has_document: bool` field on `ConversationOut` can remain for sidebar indicator logic

**Verification**
- `just db-init` applies cleanly on a fresh DB
- `GET /api/conversations/{id}` returns `"documents": []` on a new conversation

---

### Slice 8 — Multi-doc LLM service

**Goal:** Update `chat_with_document` to accept multiple document texts and merge them into the prompt with clear labelling.

**Files**
- `backend/src/takehome/services/llm.py`
- `backend/src/takehome/web/routers/messages.py` — update call site

**Key details**
- Change signature: `document_text: str | None` → `document_texts: list[tuple[str, str]] | None` where each tuple is `(filename, text)`
- When multiple documents present, wrap each in `<document filename="...">...</document>` tags so the model can distinguish them
- System prompt update: instruct the model to state which document it is drawing from when answering
- `count_sources_cited` unchanged — regex already works across merged text

**Verification**
- Unit test in `test_llm.py`: assert both document blocks appear in the constructed prompt
- Manual: upload two PDFs, ask a cross-document question

---

### Slice 9 — Multi-doc types + API layer

**Goal:** Update the TypeScript types and API wrapper to reflect the plural-documents schema from Slice 7.

**Files**
- `frontend/src/types.ts`
- `frontend/src/lib/api.ts`

**Key details**

`types.ts`
- `ConversationDetail.document?: Document` → `ConversationDetail.documents: Document[]`
- Keep `Conversation.has_document: boolean` (used for sidebar dot indicator)

`api.ts`
- `uploadDocument` signature unchanged (single file per call — multiple uploads = multiple calls)
- Add `fetchDocuments(conversationId: string): Promise<Document[]>`
- Add `deleteDocument(documentId: string): Promise<void>`

**Verification**
- `tsc --noEmit` passes with zero errors

---

### Slice 10 — Document state context

**Goal:** Introduce a React context that owns the list of loaded documents for the active conversation, so both the ChatInput card strip and the DocumentViewer sidebar read from and write to the same state.

**Files**
- `frontend/src/contexts/DocumentContext.tsx` — new file
- `frontend/src/hooks/use-document.ts` — update to expose `documents: Document[]`, `addDocument`, `removeDocument`, `activeDocument`, `setActiveDocument`
- `frontend/src/App.tsx` — wrap tree in `DocumentProvider`; plumb `documents`, `addDocument`, `removeDocument` from context

**Key details**
- `DocumentContext` holds: `documents: Document[]`, `activeDocumentId: string | null`
- `addDocument(doc: Document)` — appends; enforces 10-doc cap (silently ignores if at cap)
- `removeDocument(id: string)` — calls `deleteDocument` API then removes from local state
- `setActiveDocument(id: string)` — switches the viewer
- On conversation change, context resets to the fetched `documents` list

**Verification**
- Unit test: context `addDocument` / `removeDocument` / cap enforcement
- No visible UI change yet — wired in Slices 11 & 12

---

### Slice 11 — ChatInput document cards

**Goal:** Replace the current disabled-paperclip behaviour with a card strip above the textarea that shows each uploaded document with remove button. Multiple files can be selected in one file-picker open.

**Files**
- `frontend/src/components/ChatInput.tsx` — full rework of upload behaviour and card strip
- `frontend/src/components/DocumentCard.tsx` — new reusable card component

**Key details**

`DocumentCard` props: `{ document: Document, onRemove: () => void }`
- Layout: document icon (left) | title (truncated) + type below | × button (right)
- Tooltip on card body: full filename
- Tooltip on × button: "Remove file"
- Hover: card background lightens; × button shows a destructive tint
- `aria-label` on × button: `Remove ${filename}`

Card strip (in `ChatInput`):
- Horizontal flex row above the textarea; hidden when `documents.length === 0`
- Custom scrollbar: `overflow-x: auto`, slim (`4px`) rounded thumb via Tailwind/CSS
- Cards sit on a single row; strip scrolls horizontally on overflow

Paperclip button:
- Never disabled — always clickable
- `multiple` attribute on `<input type="file">` to allow multi-select
- On change: call `onUpload(file)` for each selected file sequentially
- When `documents.length >= 10`: tooltip reads "Max documents added" and button is visually muted (not `disabled` — still allows hover)

**Verification**
- Add up to 10 docs — strip scrolls, 11th triggers tooltip
- Removing a card calls context `removeDocument`; card disappears from strip and viewer sidebar

---

### Slice 12 — DocumentViewer document list sidebar

**Goal:** Add a narrow column on the right side of the DocumentViewer that lists loaded documents as button-cards. Clicking switches the viewed document; the × button (visible on hover) removes it.

**Files**
- `frontend/src/components/DocumentViewer.tsx`

**Key details**

New column sits to the right of the PDF canvas area (not replacing the resize handle).

Follow the exact same card pattern as `ChatSidebar` (`frontend/src/components/ChatSidebar.tsx`):

- List wrapped in `<ScrollArea className="flex-1">` (same shadcn primitive used in ChatSidebar) — provides a slim styled scrollbar when documents overflow the column height
- Hover state tracked via `onMouseEnter` / `onMouseLeave` with local `hoveredId` state
- Each card: `<button type="button" className="group flex w-full items-center rounded-lg px-3 py-2.5 text-left transition-colors ...">`
  - Active/selected: `bg-neutral-100`
  - Idle hover: `hover:bg-neutral-50`
  - Clicking calls `setActiveDocument(id)` — switches the PDF shown
- Title: `truncate text-sm font-medium text-neutral-800`
- Doc type label below title: `mt-0.5 text-xs text-neutral-400`
- Remove button slot: `ml-2 w-6 flex-shrink-0` wrapper — only mounts when `hoveredId === id`
  - Button: `rounded p-1 text-neutral-400 hover:bg-neutral-200 hover:text-red-500`
  - Icon: `Trash2` at `h-3.5 w-3.5` (matches ChatSidebar's delete button)
  - `aria-label`: `Remove ${filename}`
  - Tooltip: "Remove file"
- Tooltip on card body: full filename

When `documents.length === 0` the column collapses (zero width or hidden).

The existing drag-to-resize handle must still work — it resizes the whole viewer panel including the new column.

**Verification**
- Upload two docs → both appear in sidebar
- Click second card → PDF switches
- Remove via sidebar × → card gone from sidebar and ChatInput strip
- Viewer shows "No document uploaded" empty state when all removed

---

### Slice 13 — Multi-doc integration + tests

**Goal:** Wire all multi-doc slices end-to-end and add tests.

**Files**
- `backend/tests/routes/test_documents.py` — extend with delete and list endpoints
- `backend/tests/services/test_llm.py` — extend with multi-doc prompt construction
- `frontend/src/components/__tests__/ChatInput.test.tsx` — extend for card strip behaviour
- `frontend/src/components/__tests__/DocumentViewer.test.tsx` — new
- `frontend/cypress/e2e/multi-doc.cy.ts` — new e2e suite

**Key details**

`multi-doc.cy.ts` covers:
1. Upload two PDFs → both cards appear in strip and viewer sidebar
2. Remove doc via strip → gone from both locations
3. Remove doc via viewer → gone from both locations
4. Click second card in viewer → PDF switches
5. Cap enforcement: uploading an 11th shows "Max documents added" tooltip, doc not added
6. Ask a cross-document question → both doc titles referenced in answer (assert via canned SSE fixture)

**Verification**
```bash
docker compose exec frontend npm run cy:run -- --spec cypress/e2e/multi-doc.cy.ts
docker compose exec backend uv run pytest backend/tests/ -v
```

---

### Slice 14 — Citation extraction function

**Goal:** Implement `extract_citation_snippets` in the LLM service.

**Files**
- `backend/src/takehome/services/llm.py`

**Key details**
- Reuse the existing `r"page\s+(\d+)"` pattern from `count_sources_cited`
- Iterate matches; for each page N find `"--- Page N ---\n"` marker in `document_text`
- Extract first ~250 characters after the marker as `snippet`
- Deduplicate by `page_number` (keep first occurrence)
- Return `list[dict]` with shape `{"reference": "page 12", "page_number": 12, "snippet": "..."}`
- Guard: return `[]` when `document_text` is `None` or marker not found for that page

Signature:
```python
def extract_citation_snippets(response: str, document_text: str) -> list[dict[str, Any]]:
```

**Verification**
- Unit tests in `test_llm.py`:
  - Response mentioning "page 3" and "page 7" → two dicts returned, correct snippets
  - "page 3" mentioned twice → deduplicated to one dict
  - Response with no page references → returns `[]`
  - Page number beyond document length → skipped gracefully

---

### Slice 15 — Citations model + migration

**Goal:** Add `citations_json` column to `messages` table.

**Files**
- `backend/src/takehome/db/models.py`
- `alembic/versions/002_add_citations_json.py`

**Key details**

`models.py` addition:
```python
citations_json: Mapped[str | None] = mapped_column(Text, nullable=True)
```

`002_add_citations_json.py`:
```python
op.add_column("messages", sa.Column("citations_json", sa.Text(), nullable=True))
```
Downgrade removes the column.

**Verification**
```bash
just db-init   # applies both migrations on a fresh volume
just reset && just db-init   # confirms idempotency
```

---

### Slice 16 — Messages router citation wiring

**Goal:** After streaming completes, extract citations and persist them; include them in the SSE `message` event and the GET response.

**Files**
- `backend/src/takehome/web/routers/messages.py`

**Key details**

After stream completion:
```python
citations = extract_citation_snippets(full_response, document_text) if document_text else []
assistant_message.citations_json = json.dumps(citations)
```

SSE `message` event payload gains `"citations": citations`.

`MessageOut` schema:
```python
citations: list[dict[str, Any]] = []
```
Deserialise in GET endpoint:
```python
citations=json.loads(msg.citations_json) if msg.citations_json else []
```

Guard: `document_text is None` → `citations = []`, no extraction attempted.

For multi-doc (Slice 8), concatenate all document texts before passing to extraction (citations reference page numbers across the merged text).

**Verification**
- Route test: canned SSE response containing "page 2" → `citations_json` persisted; GET returns `citations` list with correct snippet
- Route test: response with no page refs → `citations: []`

---

### Slice 17 — SourcesPanel component

**Goal:** New `SourcesPanel` component that replaces the inert "N sources cited" line.

**Files**
- `frontend/src/components/SourcesPanel.tsx` — new file
- `frontend/src/types.ts` — add `Citation` interface

**Key details**

`types.ts` addition:
```ts
export interface Citation {
  reference: string;   // e.g. "page 12"
  page_number: number;
  snippet: string;
}
// Add to Message:
citations?: Citation[];
```

`SourcesPanel` props:
```ts
{ citations: Citation[], sources_cited: number, onJumpToPage: (page: number) => void }
```

Behaviour:
- `sources_cited === 0` → amber badge with `TriangleAlert` icon — "No document references found — verify this answer independently"
- `sources_cited > 0 && citations.length === 0` → plain text fallback `"N sources cited"` (old messages without `citations_json`)
- `citations.length > 0` → collapsed `"N sources cited"` button with `ChevronDown` toggle; expanded state shows citation cards:
  - Reference label (e.g. "Page 12") in small caps
  - Snippet text — truncated, `font-mono`, `bg-neutral-100` pill
  - `"View page N →"` button — calls `onJumpToPage(page_number)`

**Verification**
- RTL tests for all three branches
- Visual check: amber badge renders correctly; expand/collapse toggles smoothly

---

### Slice 18 — Citation frontend wiring

**Goal:** Thread `onJumpToPage` from `App` through `ChatWindow` → `MessageBubble` → `SourcesPanel`; pass `jumpToPage` to `DocumentViewer`.

**Files**
- `frontend/src/App.tsx`
- `frontend/src/components/ChatWindow.tsx`
- `frontend/src/components/MessageBubble.tsx`
- `frontend/src/components/DocumentViewer.tsx`

**Key details**

`App.tsx`:
```tsx
const [jumpToPage, setJumpToPage] = useState<number | null>(null);
// pass onJumpToPage={setJumpToPage} to ChatWindow
// pass jumpToPage={jumpToPage} and onJumpToPageConsumed={() => setJumpToPage(null)} to DocumentViewer
```

`ChatWindow.tsx` — accept and forward `onJumpToPage` prop to `MessageBubble`.

`MessageBubble.tsx`:
- Add `onJumpToPage: (page: number) => void` to props
- Replace `{message.sources_cited > 0 && <p>...sources cited</p>}` with `<SourcesPanel ... onJumpToPage={onJumpToPage} />`
- Thread `citations={message.citations ?? []}` and `sources_cited={message.sources_cited}`

`DocumentViewer.tsx`:
```tsx
// props addition:
jumpToPage?: number | null;
onJumpToPageConsumed?: () => void;

useEffect(() => {
  if (jumpToPage && jumpToPage >= 1 && jumpToPage <= numPages) {
    setCurrentPage(jumpToPage);
    onJumpToPageConsumed?.();
  }
}, [jumpToPage, numPages]);
```

**Verification**
- Upload PDF, ask a question that cites page 3 → "View page 3 →" navigates the viewer to page 3

---

### Slice 19 — Citation tests

**Goal:** Full test coverage for the citation feature.

**Files**
- `backend/tests/services/test_llm.py` — extend with `extract_citation_snippets` tests (if not in Slice 14)
- `backend/tests/routes/test_messages.py` — extend with citation persistence and GET response
- `frontend/src/components/__tests__/SourcesPanel.test.tsx` — new
- `frontend/cypress/e2e/citations.cy.ts` — new e2e suite

**Key details**

`SourcesPanel.test.tsx` — three branches:
- `sources_cited=0` → amber badge renders with `getByRole('alert')` or text matcher
- `sources_cited=2, citations=[]` → plain "2 sources cited" text
- `citations` with two entries → collapsed by default; `getByRole('button', { name: /2 sources cited/i })` click expands; "View page N →" button calls `onJumpToPage`

`citations.cy.ts`:
1. Ask question → "View page N →" buttons appear
2. Click "View page N →" → DocumentViewer navigates to that page
3. Ask vague question (no page refs) → amber "No document references found" badge visible
4. Load old conversation (no `citations_json`) → graceful fallback, no crash

**Verification**
```bash
docker compose exec frontend npm test
docker compose exec frontend npm run cy:run -- --spec cypress/e2e/citations.cy.ts
docker compose exec backend uv run pytest backend/tests/ --cov=takehome --cov-report=term-missing
```

---

### Slice 20 — Backend refactor + optimise

**Goal:** Clean up backend code quality issues identified during implementation.

**Files**
- `backend/src/takehome/services/llm.py`
- `backend/src/takehome/web/routers/messages.py`
- `backend/src/takehome/web/routers/conversations.py`
- `backend/src/takehome/services/document.py`

**Key details**
- Extract prompt-building logic from `chat_with_document` into a private `_build_prompt()` helper (the function has grown)
- Remove any `# type: ignore` suppression added as shortcuts during implementation
- Ensure all `pyright` strict checks pass: no implicit `Any`, no untyped returns
- `ruff` clean: no unused imports, consistent import ordering
- Review `document.py` file I/O: ensure file handles are always closed (`with open(...)`)
- Ensure SSE error events include a structured `{"type": "error", "message": "..."}` payload consistently

**Verification**
```bash
just check-backend
docker compose exec backend uv run pytest backend/tests/ --cov=takehome
```
Coverage ≥ 80% on modified modules.

---

### Slice 21 — Frontend refactor + optimise

**Goal:** Clean up frontend code quality issues.

**Files**
- `frontend/src/hooks/use-messages.ts`
- `frontend/src/hooks/use-conversations.ts`
- `frontend/src/lib/api.ts`
- Any component files with identified issues

**Key details**
- `use-messages.ts`: SSE parsing is currently inline — extract to a `parseSSEEvent(line: string)` utility
- Remove any `as any` casts added during implementation
- Ensure all `biome` lint rules pass (no unused variables, consistent formatting)
- Review `api.ts`: consolidate duplicated error-handling pattern (the `if (!res.ok)` block is repeated in `deleteConversation` and `sendMessage`) into the existing `handleResponse` helper or a separate `checkOk` helper
- Verify `scroll-area.tsx` (currently modified per git status) is in a clean state consistent with the rest of the shadcn pattern

**Verification**
```bash
just check-frontend
docker compose exec frontend npm test
```

---

### Slice 22 — Accessibility audit + fixes

**Goal:** Ensure the entire UI meets WCAG 2.1 AA. Every interactive element must have an accessible name; focus management must be correct.

**Files**
- All component files (read-and-fix, not rewrite)

**Key details**
- All icon-only buttons must have `aria-label` (Paperclip, Send, ChevronLeft, ChevronRight, × remove buttons)
- PDF page navigation buttons already use `<Button>` — confirm screen-reader-friendly labels
- `role="status"` or `aria-live="polite"` on the streaming bubble so screen readers announce new content
- Focus returns to the textarea after sending a message (currently lost)
- Colour contrast: neutral-400 placeholder text against white — verify passes 4.5:1; adjust if not
- Sidebar conversation items: ensure `role="listitem"` or use `<ul>`/`<li>` correctly
- Document card × buttons: `aria-label="Remove {filename}"` (already specified in Slices 11 & 12 — confirm implemented)
- `DocumentViewer` resize handle: add `role="separator"` with `aria-orientation="vertical"` and keyboard support (arrow keys to resize)

**Verification**
- Run axe-core via a Cypress `cy.checkA11y()` call added to each e2e spec
- Manual keyboard-only navigation through create → upload → question → view citation

---

### Slice 23 — Full test suite hardening + coverage

**Goal:** Ensure every feature added across all slices has complete test coverage; achieve ≥ 80% backend line coverage; all frontend component branches covered.

**Files**
- `backend/tests/` — gap-fill any missed branches
- `frontend/src/components/__tests__/` — gap-fill
- `frontend/cypress/e2e/` — add remaining edge-case specs

**Key details**
- Run coverage report; identify uncovered lines; write targeted tests for each
- Edge cases to cover if not already: empty conversation list, network error on send, PDF load failure in DocumentViewer, uploading a non-PDF file (should be rejected by `accept=".pdf"` — confirm input attr and add test)
- All Cypress specs must intercept Anthropic — no real API calls in tests
- Add `just test` recipe that runs backend pytest + frontend vitest in one command
- Confirm `just check` (lint + types) passes with zero errors or warnings

**Verification**
```bash
just check
docker compose exec backend uv run pytest backend/tests/ --cov=takehome --cov-report=term-missing
docker compose exec frontend npm test -- --coverage
docker compose exec frontend npm run cy:run
```
All green. Coverage thresholds met.
