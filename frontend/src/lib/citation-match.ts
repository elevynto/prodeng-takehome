// Mirror of the backend's citation-matching logic, used to highlight a
// citation's anchor phrase inside the PDF viewer's text layer. Keeping the
// two in lockstep is what lets the same anchor locate both the snippet span
// (wrapped by SourcesPanel) and the equivalent span on the rendered page.

// 1:1 character substitutions for common PDF typography quirks. Each
// replacement is a single character so regex match offsets in the
// normalized string still index into the un-normalized string.
const NORMALIZATION_MAP: Record<string, string> = {
	"\u2018": "'",
	"\u2019": "'",
	"\u201c": '"',
	"\u201d": '"',
	"\u2013": "-",
	"\u2014": "-",
	"\u2212": "-",
	"\u00a0": " ",
};

export function normalizeForMatching(text: string): string {
	let out = "";
	for (const ch of text) {
		out += NORMALIZATION_MAP[ch] ?? ch;
	}
	return out;
}

export function escapeRegex(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function escapeHtml(s: string): string {
	return s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

export interface MatchSpan {
	start: number;
	end: number;
}

export function findAnchorMatches(
	pageText: string,
	anchor: string,
): MatchSpan[] {
	const tokens = normalizeForMatching(anchor)
		.split(/\s+/)
		.filter(Boolean)
		.map(escapeRegex);
	if (tokens.length === 0) return [];
	const pattern = tokens.join("\\s+");
	const re = new RegExp(pattern, "gi");
	const normalized = normalizeForMatching(pageText);
	const spans: MatchSpan[] = [];
	for (const m of normalized.matchAll(re)) {
		const start = m.index;
		spans.push({ start, end: start + m[0].length });
	}
	return spans;
}

export interface TextItemLike {
	str: string;
}

export interface ItemRange {
	start: number;
	end: number;
}

// Concatenate the items exactly the way findAnchorMatches wants to see them
// (single space between items — matches how PDF.js lays them out visually
// and aligns with the `\s+` token separator in the match regex). Returns
// both the joined page text and each item's [start, end] offset into it.
export function layoutItems(items: TextItemLike[]): {
	pageText: string;
	itemRanges: ItemRange[];
} {
	const itemRanges: ItemRange[] = [];
	let pos = 0;
	const parts: string[] = [];
	const lastIndex = items.length - 1;
	for (const [i, { str }] of items.entries()) {
		itemRanges.push({ start: pos, end: pos + str.length });
		parts.push(str);
		pos += str.length;
		if (i < lastIndex) {
			pos += 1; // single space separator
		}
	}
	return { pageText: parts.join(" "), itemRanges };
}

export type LocalRange = [number, number];

// Per-item list of [localStart, localEnd] ranges (offsets into the item's
// own `str`) that fall inside a match span. Empty array ⟹ nothing to
// highlight for that item.
export function buildItemHighlights(
	items: TextItemLike[],
	anchor: string | null | undefined,
): Map<number, LocalRange[]> {
	const result = new Map<number, LocalRange[]>();
	if (!anchor) return result;
	const { pageText, itemRanges } = layoutItems(items);
	const matches = findAnchorMatches(pageText, anchor);
	if (matches.length === 0) return result;
	for (const [i, { start: iStart, end: iEnd }] of itemRanges.entries()) {
		const ranges: LocalRange[] = [];
		for (const m of matches) {
			const overlapStart = Math.max(iStart, m.start);
			const overlapEnd = Math.min(iEnd, m.end);
			if (overlapStart < overlapEnd) {
				ranges.push([overlapStart - iStart, overlapEnd - iStart]);
			}
		}
		if (ranges.length > 0) result.set(i, ranges);
	}
	return result;
}

// Compose the HTML string that react-pdf will `innerHTML` into the text
// layer span for a single item. Non-matching portions are HTML-escaped;
// matching portions are wrapped in <mark class="citation-highlight">.
export function renderItemWithHighlight(
	str: string,
	ranges: LocalRange[] | undefined,
): string {
	if (!ranges || ranges.length === 0) return escapeHtml(str);
	let out = "";
	let pos = 0;
	for (const [start, end] of ranges) {
		if (start > pos) out += escapeHtml(str.slice(pos, start));
		out += `<mark class="citation-highlight">${escapeHtml(str.slice(start, end))}</mark>`;
		pos = end;
	}
	if (pos < str.length) out += escapeHtml(str.slice(pos));
	return out;
}
