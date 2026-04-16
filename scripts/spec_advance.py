#!/usr/bin/env python3
"""Advance SPEC.md slice status.

Flips the row for slice N from `[current]` to `[completed]` and promotes slice
N+1 (if present and blank) to `[current]`. Idempotent: running twice is an error
rather than a no-op, so mistakes surface loudly.

Usage: python scripts/spec_advance.py <slice-number>
"""

from __future__ import annotations

import sys
from pathlib import Path

SPEC_PATH = Path(__file__).resolve().parent.parent / "SPEC.md"


def _rewrite_row(line: str, expected_number: int, required_status: str, new_status: str) -> str | None:
    if not line.lstrip().startswith("|"):
        return None
    parts = line.rstrip("\n").split("|")
    # A row like `| 7 | title | Req | shim | [current] |` splits into
    # ['', ' 7 ', ' title ', ' Req ', ' shim ', ' [current] ', '']
    # First and last entries are empty (outer pipes).
    if len(parts) < 4 or parts[0] != "" or parts[-1] != "":
        return None
    try:
        if int(parts[1].strip()) != expected_number:
            return None
    except ValueError:
        return None
    status_cell = parts[-2].strip()
    if status_cell != required_status:
        return None
    parts[-2] = f" {new_status} "
    return "|".join(parts) + "\n"


def advance(text: str, n: int) -> tuple[str, bool]:
    lines = text.splitlines(keepends=True)
    advanced_current = False
    promoted_next = False
    for i, line in enumerate(lines):
        new_line = _rewrite_row(line, n, "[current]", "[completed]")
        if new_line is not None:
            lines[i] = new_line
            advanced_current = True
            continue
        new_line = _rewrite_row(line, n + 1, "", "[current]")
        if new_line is not None and not promoted_next:
            lines[i] = new_line
            promoted_next = True
    if not advanced_current:
        raise RuntimeError(f"slice {n} is not marked [current] in the overview table")
    return "".join(lines), promoted_next


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("Usage: python scripts/spec_advance.py <slice-number>", file=sys.stderr)
        return 2
    try:
        n = int(argv[1])
    except ValueError:
        print("slice number must be an integer", file=sys.stderr)
        return 2

    text = SPEC_PATH.read_text(encoding="utf-8")
    try:
        new_text, promoted = advance(text, n)
    except RuntimeError as e:
        print(f"error: {e}", file=sys.stderr)
        return 1

    SPEC_PATH.write_text(new_text, encoding="utf-8")
    if promoted:
        print(f"slice {n} -> [completed], slice {n + 1} -> [current]")
    else:
        print(f"slice {n} -> [completed] (no next slice to promote)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
