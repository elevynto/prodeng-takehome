# /review-and-verify

Run a full third-party audit and verification pass on recent slice work using the project's review and verification agents. Invoke this manually at checkpoint slices — not after every slice.

When to run (minimum cadence):

- After **slice 13** — multi-doc feature complete (end of Req_2)
- After **slice 19** — citations feature complete (end of Req_3)
- After **slice 23** — refactor + a11y + hardening complete (end of Req_4)

---

## Step 0 — Determine scope

Ask the user which slice(s) to audit if not stated. Default to "every file touched since the last `[completed]` checkpoint commit." Use `git log` and `git diff --name-only <last-checkpoint>..HEAD` to build the file list.

State the slice range and the file list before continuing.

---

## Step 1 — Spawn review agents in parallel

Issue all applicable Agent calls in a **single message** so they run concurrently.

**Always spawn:**
- `code-reviewer` — pass: the slice number(s) and title(s), and the full list of files created or modified in scope
- `test-auditor` — pass: the slice number(s) and title(s), and the full list of source and test files created or modified in scope

**Spawn if any file under `frontend/src/components/` was created or modified:**
- `a11y-auditor` — pass: the list of component file paths only

**Spawn if any file under `alembic/versions/` was created in scope:**
- `migration-validator` — pass: the migration file path and `backend/src/takehome/db/models.py`

For each violation reported by any agent:
1. Fix the root cause in the relevant file
2. Re-run only the agent that reported the violation, against only the affected files
3. Do not move to Step 2 until every review agent reports clean

---

## Step 2 — Spawn verification agents sequentially

`parallel-checks` must be clean before `test-runner` runs — a type or lint failure invalidates test results.

**First — spawn `parallel-checks`:**
- No additional context required
- If it fails: fix and re-spawn until clean

**Then — spawn `test-runner`:**
- Pass: the list of test files relevant to the audited slices, so the agent knows where to focus when diagnosing
- If it fails: fix the root cause, re-spawn `test-runner`

---

## Step 3 — Consolidated report

Once every agent reports clean, summarise in a single message:

```
Review:        ✓ code-reviewer / test-auditor / a11y-auditor / migration-validator (or — skipped)
Verification:  ✓ parallel-checks / test-runner

Files audited: <count>
Violations fixed: <list with file:line references>
```

If anything is still failing after a reasonable number of attempts, stop and surface it to the user — do not loop indefinitely.

---

## Step 4 — Commit

Propose a single commit covering all files changed using this skill. The commit message must:

- Sound like a human wrote it — no slice numbers, codes, or AI-sounding phrasing
- Describe what the skill achieves, not the mechanical steps taken
- Include the phrase "review-and-verify agent" in the commit message

Ask for explicit user confirmation before running `git commit`.
