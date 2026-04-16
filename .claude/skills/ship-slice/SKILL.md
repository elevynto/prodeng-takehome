# /ship-slice

Implement the current feature slice end-to-end, from reading acceptance criteria through to a passing build and a single commit.

---

## Communication

Do not ask the user questions outside of the three confirmation points baked into this skill:

1. **Library approval** in Step 1 — only if a genuinely new package would need to be added.
2. **Plan confirmation** at the end of Step 3.
3. **Commit message confirmation** in Step 8.

For every other open question — scope boundaries, tie-breakers between valid approaches, whether to remove adjacent dead code, how to split commits, whether to include a micro-change not in the SPEC Files list — decide it yourself using `SPEC.md`, `CLAUDE.md`, and judgment. State the decision and the one-sentence reason in the plan. The user overrides by responding; don't pre-empt that with a question.

---

## Step 0 — Identify the active slice

Read `SPEC.md`. Find the row in the **Slice Overview** table marked `[current]`. That is the slice to implement. State its number and title before continuing.

Also read the row's **Bridge shim** cell. If non-empty, the listed forward-compat edit is part of this slice — include it in the plan in Step 3.

---

## Step 1 — Orient

Read both reference documents in full:

- `SPEC.md` — the acceptance criteria section for the active slice
- `CLAUDE.md` — project-wide constraints and workflow

Confirm the constraints that apply to this slice. At minimum, call out:

- Any interactive elements that will need descriptive `aria-label` attributes
- Whether this slice touches the database (migration required?)
- Whether any new library would be needed — stop and ask if so; no new libraries without approval
- Whether this slice knowingly regresses any Cypress spec or other consumer. If so, the SPEC row's Bridge shim cell must name the compat edit. If a regression is genuinely unavoidable, freeze the affected Cypress spec (see Step 7 freeze-tag convention) rather than skipping the whole suite.

---

## Step 2 — Read current files

Before touching any file, read every file you intend to change. Also read the files those files import from. Trace the data flow from the API layer through services, models, and into the frontend components affected.

Do not assume file contents from filenames alone.

---

## Step 3 — Propose a plan

Write a numbered implementation plan listing:

1. New files to create (path + one-line purpose)
2. Existing files to modify (path + one-line description of the change)
3. The bridge shim (if any) from the SPEC row, as a concrete file + line edit
4. Layer order you will follow:
   - Database models + migrations (if applicable)
   - Backend service functions
   - Backend route handlers + Pydantic schemas
   - TypeScript types (`frontend/src/types.ts`)
   - API wrapper functions (`frontend/src/lib/api.ts`)
   - React context / hooks
   - Components (leaves before parents)
   - Tests last
5. **Test impact** — for each source change that has one, list:
   - The suite that owns the case (pytest unit / pytest route / Vitest / Cypress)
   - The behaviour asserted, in one line
   - Whether this is a new test or a modification to an existing one

   Pick the *right* layer per behaviour — pure functions get unit tests only, route handlers get a route test, multi-component user journeys get a Cypress spec. Do not duplicate the same assertion across three layers.

   If a change has no test impact (CSS-only, migration-only, type-rename with no behavioural change), say so explicitly with the reason. This forces a deliberate decision rather than a silent skip.

**Wait for the user to confirm the plan before writing any code.**

---

## Step 4 — Declare verification criteria

All four test suites are installed and are always part of verification:

| Check | Command |
|---|---|
| Backend lint + types | `just check-backend` |
| Frontend lint + types | `just check-frontend` |
| Backend pytest | `docker compose exec backend uv run pytest backend/tests/ -v` |
| Frontend Vitest | `docker compose exec frontend npm test -- --run` |
| Cypress e2e | `just cy` |

State which of these will be exercised by the slice's code paths, and whether any Cypress specs are frozen (see Step 7) for this slice.

Also state any manual browser checks required (e.g. uploading a PDF, verifying a UI state).

Do not proceed to Step 5 until this is written out.

---

## Step 5 — Implement

Work through the layers in the order declared in Step 3. After each logical layer (models → services → routes → types → components → tests), pause briefly to confirm the file is internally consistent before moving to the next.

**Constraints to enforce throughout:**

- Every new interactive element must have a descriptive `aria-label` naming the specific item and action — e.g. `aria-label="Remove title-report.pdf"`, not `aria-label="Remove"`
- Tests must query elements the way a user would — use `getByRole` with a descriptive `name` matcher; never select by element index (e.g. `buttons[2]`)
- Do not suppress type errors with `# type: ignore` or `as any` without a same-line comment explaining why
- Do not add comments to unchanged code; only add comments where logic is non-obvious
- Keep the project in a runnable state (`just dev` must start cleanly) after every file save
- Do not create new branches — all work stays on `interview`

---

## Step 6 — Verify

The inline self-check step has been folded into this one. Run the mechanical checks in order:

### 6.1 — Diff-based assertions

Before running linters, run a targeted grep over the unstaged diff to catch the two suppressions that matter:

```bash
git diff -- ':(exclude)*.lock' ':(exclude)package-lock.json' | grep -E '^\+' | grep -nE 'type:\s*ignore|\bas any\b' | grep -v '#.*because|//.*because'
```

Any output means a new suppression was added without a `because …` comment on the same line. Fix before proceeding.

### 6.2 — Lint + type checks in parallel

Issue both Bash calls in a single message:

- `just check-backend` (ruff + pyright)
- `just check-frontend` (biome + tsc)

If either fails, fix the root cause and re-run only the failing one. Do not continue until both pass.

**Windows note:** never run `just fmt-frontend` during a slice — it rewrites line endings for every frontend file and creates spurious CRLF diffs. Use `just check-frontend` to identify violations, then fix them by hand.

### 6.3 — Test suites

Run sequentially:

| Suite | Command |
|---|---|
| Backend pytest | `docker compose exec backend uv run pytest backend/tests/ -v` |
| Frontend Vitest | `docker compose exec frontend npm test -- --run` |
| Cypress e2e | `just cy` |

For any failure: read the failing test, trace to the source file, fix the root cause, re-run that suite. Do not guess at fixes — confirm by reading the code.

**Cypress freeze-tag convention.** When a slice necessarily breaks a spec that a later slice will repair, rename that spec from `<name>.cy.ts` to `<name>.frozen.cy.ts` and add a top-of-file comment:

```ts
// @frozen-until: slice-N — <one-line reason>
```

Add `excludeSpecPattern: "**/*.frozen.cy.ts"` to `cypress.config.ts` (one-time, when the first freeze is needed). Unfreeze by renaming back when the repairing slice lands.

If the slice involves UI changes, run `just dev` and verify the golden path in the browser before declaring done.

---

## Step 7 — Summarise

List every file created or modified, with a one-line description of what changed and why.

---

## Step 8 — Advance SPEC.md and commit

**Advance SPEC.md** via:

```bash
just spec-advance <N>
```

This flips slice N from `[current]` to `[completed]` and promotes slice N+1 to `[current]`. The script errors loudly if slice N isn't marked `[current]`, so mistakes don't go silent.

**Commit.** Propose a single commit covering all files changed in this slice. The commit message must:

- Sound like a human wrote it — no slice numbers, codes, or AI-sounding phrasing
- Describe what the slice achieves, not the mechanical steps taken
- Include `SPEC.md` in the commit (the `[completed]` / `[current]` markers are part of the record)

Ask for explicit user confirmation before running `git commit`.
