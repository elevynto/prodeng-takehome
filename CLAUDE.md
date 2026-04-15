# CLAUDE.md

## Project

Legal document Q&A tool for commercial real estate lawyers. Users upload PDFs, ask questions, and receive AI-grounded answers with source citations. Built as a take-home assessment.

## Architecture

```
frontend/   React 18 + TypeScript + Vite + Tailwind + shadcn/ui (Radix primitives)
backend/    FastAPI + SQLAlchemy (async) + PydanticAI (Anthropic Claude Haiku)
alembic/    PostgreSQL migrations
uploads/    Uploaded PDF files (gitignored except .gitkeep)
```

The frontend proxies `/api` → `http://backend:8000` via Vite dev config. Everything runs in Docker.

## Development

```bash
just dev              # Start full stack (Postgres + backend + frontend) with hot reload
just stop             # Stop all services
just reset            # Stop + wipe database volume
just check            # Run all linters and type checks
just fmt              # Format all code
just db-init          # Run pending migrations
just shell-backend    # Shell into backend container
just logs-backend     # Tail backend logs
```

New dependencies must be approved before installing:
```bash
just add-dep <package>           # Python
just add-dep-frontend <package>  # Node
```

## Code Quality

**Backend:** `ruff` (lint + format) + `pyright` (strict mode). Run inside the container via `just check-backend` / `just fmt-backend`.

**Frontend:** `biome` (lint + format). Run inside the container via `just check-frontend` / `just fmt-frontend`. Always use `just check-frontend` to identify violations first — running `just fmt-frontend` reformats every file at once, which on Windows converts all line endings (CRLF → LF) and creates spurious git diffs across the entire frontend. Only run `just fmt-frontend` when you intend to commit all affected files immediately.

Type checking is strict on both sides — do not suppress errors with `# type: ignore` or `as any` without a comment explaining why.

## Testing

- **Frontend unit/component:** Vitest + React Testing Library
- **Frontend e2e:** Cypress
- **Backend:** pytest + pytest-httpx (mock HTTP/LLM) + pytest-cov

Test queries must target elements the way a user would: use `getByRole` with a descriptive name matcher. Never select by index (e.g. `buttons[2]`).

## Project Structure

```
backend/src/takehome/
  config.py               Pydantic settings (ANTHROPIC_API_KEY, DATABASE_URL, etc.)
  db/models.py            SQLAlchemy ORM: Conversation, Message, Document
  db/session.py           Async session factory
  services/llm.py         PydanticAI agent, streaming chat, citation extraction
  services/document.py    PyMuPDF text extraction, file storage
  services/conversation.py  Business logic for conversations
  web/app.py              FastAPI app, CORS, router registration
  web/routers/            conversations.py, documents.py, messages.py

frontend/src/
  types.ts                Shared TypeScript interfaces (Conversation, Message, Document, Citation)
  lib/api.ts              Typed fetch wrappers for all API endpoints
  lib/utils.ts            cn() helper (clsx + tailwind-merge)
  hooks/                  use-conversations.ts, use-document.ts, use-messages.ts
  components/
    App.tsx               Root layout, state orchestration
    ChatSidebar.tsx       Conversation list
    ChatWindow.tsx        Message list + ChatInput
    ChatInput.tsx         Textarea + file upload button
    MessageBubble.tsx     User/assistant/system message rendering
    DocumentViewer.tsx    react-pdf viewer with drag-to-resize
    EmptyState.tsx        No-conversation placeholder
    ui/                   shadcn primitives (button, card, dialog, tooltip, scroll-area)
```

## Key Constraints

- **One commit per slice** — do not batch unrelated changes into a single commit.
- **All work on the `interview` branch** — don't create or switch to any new branches.
- **Never run `git commit` without explicit user confirmation first.**
- **No new libraries** without approval.
- **Comments only where the logic is non-obvious** — do not add docstrings or inline comments to unchanged code.
- **No speculative abstractions** — implement exactly what the task requires.
- **UI changes must look professional** — check in a browser before marking work done.
- **a11y matters** — interactive elements need accessible names; prefer semantic HTML.

## Database Migrations

Migrations live in `alembic/versions/`. Naming convention: `NNN_description.py` (e.g. `002_add_citations_json.py`). Run `just db-init` inside a running stack to apply.

## SSE Streaming

The messages endpoint streams `text/event-stream`. Each event is a JSON object with a `type` field (`delta`, `message`, `done`, `error`). The frontend parses these in `use-messages.ts`.

## Environment

Copy `.env.example` → `.env` and set `ANTHROPIC_API_KEY`. The backend uses `pydantic-settings` to load all config from environment variables.

## Workflow

- The user reviews work in VS Code and runs `just dev` to preview in the browser. Always keep the project in a runnable state.
- Use gh cli where necessary assist you with comparing changes between commits.
