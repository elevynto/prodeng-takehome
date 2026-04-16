# /ship-slice

Implement the current feature slice end-to-end, from reading acceptance criteria through to a passing build and a single commit.

---

## Step 0 — Identify the active slice

Read `SPEC.md`. Find the row in the **Slice Overview** table marked `[current]`. That is the slice to implement. State its number and title before continuing.

---

## Step 1 — Orient

Read both reference documents in full:

- `SPEC.md` — the acceptance criteria section for the active slice
- `CLAUDE.md` — project-wide constraints and workflow

Confirm the constraints that apply to this slice. At minimum, call out:

- Any interactive elements that will need descriptive `aria-label` attributes
- Whether this slice touches the database (migration required?)
- Whether any new library would be needed — stop and ask if so; no new libraries without approval
- Which test suites are already installed (check `pyproject.toml` dev deps and `frontend/package.json` devDependencies) — only run suites that exist

---

## Step 2 — Read current files

Before touching any file, read every file you intend to change. Also read the files those files import from. Trace the data flow from the API layer through services, models, and into the frontend components affected.

Do not assume file contents from filenames alone.

---

## Step 3 — Propose a plan

Write a numbered implementation plan listing:

1. New files to create (path + one-line purpose)
2. Existing files to modify (path + one-line description of the change)
3. Layer order you will follow:
   - Database models + migrations (if applicable)
   - Backend service functions
   - Backend route handlers + Pydantic schemas
   - TypeScript types (`frontend/src/types.ts`)
   - API wrapper functions (`frontend/src/lib/api.ts`)
   - React context / hooks
   - Components (leaves before parents)
   - Tests last

**Wait for the user to confirm the plan before writing any code.**

---

## Step 4 — Declare verification criteria

Before writing any code, state exactly how you will verify the slice is complete. Use only the suites that are currently installed — check existence before listing:

| Check | Command | Installed? |
|---|---|---|
| Backend lint + types | `just check-backend` | always |
| Frontend lint + types | `just check-frontend` | always |
| Backend unit + route tests | `docker compose exec backend uv run pytest backend/tests/ -v` | check `pyproject.toml` for `pytest-httpx`, `pytest-cov` |
| Frontend component tests | `docker compose exec frontend npm test` | check `package.json` for `vitest` |
| Cypress e2e | `docker compose exec frontend npm run cy:run` | check `package.json` for `cypress` |

If a test suite is not yet installed, note that it will be added in a later slice and skip that command.

Also state any manual browser checks required (e.g. uploading a PDF, verifying a UI state).

Do not proceed to Step 5 until this is written out.

---

## Step 5 — Implement

Work through the layers in the order declared in Step 3. After each logical layer (models → services → routes → types → components → tests), pause briefly to confirm the file is internally consistent before moving to the next.

**Constraints to enforce throughout:**

- Every new interactive element must have a descriptive `aria-label` naming the specific item and action — e.g. `aria-label="Remove title-report.pdf"`, not `aria-label="Remove"`
- Tests must query elements the way a user would — use `getByRole` with a descriptive `name` matcher; never select by element index (e.g. `buttons[2]`)
- Do not suppress type errors with `# type: ignore` or `as any` without a comment explaining why
- Do not add comments to unchanged code; only add comments where logic is non-obvious
- Keep the project in a runnable state (`just dev` must start cleanly) after every file save
- Do not create new branches — all work stays on `interview`

---

## Step 6 — Self-check (inline, no agents)

Walk every file you created or modified and confirm each item below. You already loaded `SPEC.md` and `CLAUDE.md` in Step 1 — refer back to them rather than re-reading.

- Every new icon-only button has a descriptive `aria-label` that names the specific item and action
- No `# type: ignore` or `as any` without a comment explaining why
- No comments added to unchanged code; new comments only where logic is non-obvious
- No speculative helpers, utilities, or abstractions beyond what the slice required
- Every new import resolves to a package already listed in `pyproject.toml` or `frontend/package.json`
- Tests query elements by `getByRole` with descriptive name matchers; no index-based selection
- If a migration was added: filename is `NNN_description.py` with `NNN` one higher than the prior migration; both `upgrade()` and `downgrade()` are present and symmetric; column types match the SQLAlchemy model

Fix anything that fails. Deeper auditing (third-party perspective on patterns, full a11y sweep, migration cross-check) is deferred to `/review-and-verify`, which the user runs manually at checkpoint slices.

---

## Step 7 — Verify (inline, no agents)

**First — run lint + type checks in parallel.** Issue both Bash calls in a single message:

- `just check-backend` (ruff + pyright)
- `just check-frontend` (biome + tsc)

If either fails, fix the root cause and re-run only the failing one. Do not continue until both pass.

**Then — run installed test suites sequentially.** Check existence first; skip any suite whose dependency is missing:

| Suite | Command | Requires |
|---|---|---|
| Backend pytest | `docker compose exec backend uv run pytest backend/tests/ -v` | `pytest-httpx` in `pyproject.toml` |
| Frontend Vitest | `docker compose exec frontend npm test -- --run` | `vitest` in `frontend/package.json` |
| Cypress e2e | `docker compose exec frontend npm run cy:run` | `cypress` in `frontend/package.json` |

For any failure: read the failing test, trace to the source file, fix the root cause, re-run that suite. Do not guess at fixes — confirm by reading the code.

If the slice involves UI changes, run `just dev` and verify the golden path in the browser before declaring done.

---

## Step 8 — Summarise

List every file created or modified, with a one-line description of what changed and why.

---

## Step 9 — Propose SPEC.md update and commit

**SPEC.md update:**

Propose the following edit to the `SPEC.md` overview table:

- Change the active slice's status from `[current]` to `[completed]`
- Add `[current]` to the next slice in the table

Show the exact diff and ask the user to confirm before applying it.

**Commit:**

Propose a single commit covering all files changed in this slice. The commit message must:

- Sound like a human wrote it — no slice numbers, codes, or AI-sounding phrasing
- Describe what the slice achieves, not the mechanical steps taken
- Include `SPEC.md` in the commit (the `[completed]` / `[current]` markers are part of the record)

Ask for explicit user confirmation before running `git commit`.
