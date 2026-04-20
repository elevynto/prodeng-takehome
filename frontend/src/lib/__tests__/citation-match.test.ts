import {
	buildItemHighlights,
	escapeHtml,
	findAnchorMatches,
	layoutItems,
	normalizeForMatching,
	renderItemWithHighlight,
} from "../citation-match";

test("normalizeForMatching maps typographical variants to ASCII equivalents", () => {
	expect(normalizeForMatching("\u2018foo\u2019")).toBe("'foo'");
	expect(normalizeForMatching("\u201cbar\u201d")).toBe('"bar"');
	expect(normalizeForMatching("a\u2014b\u2013c\u2212d")).toBe("a-b-c-d");
	expect(normalizeForMatching("x\u00a0y")).toBe("x y");
});

test("normalizeForMatching preserves string length (1:1 substitutions)", () => {
	const input = "\u2018a\u2019 \u2014 \u00a0";
	expect(normalizeForMatching(input).length).toBe(input.length);
});

test("findAnchorMatches returns a single span for a simple substring", () => {
	const matches = findAnchorMatches("the quick brown fox", "quick brown");
	expect(matches).toEqual([{ start: 4, end: 15 }]);
});

test("findAnchorMatches tolerates whitespace differences between anchor and text", () => {
	// Text has newlines; anchor has single spaces. \s+ tolerance bridges them.
	const text = "the quick\nbrown\n  fox";
	const [match] = findAnchorMatches(text, "quick brown fox");
	expect(match).toBeDefined();
	expect(text.slice(match?.start, match?.end)).toBe("quick\nbrown\n  fox");
});

test("findAnchorMatches matches across Unicode typography in the page", () => {
	// Anchor uses ASCII quotes and hyphen; page has smart quotes and em-dash.
	const page =
		"Official Title Report \u2014 LN782451 and the tenant\u2019s covenant";
	const [match] = findAnchorMatches(page, "Title Report - LN782451");
	expect(match).toBeDefined();
	expect(page.slice(match?.start, match?.end)).toBe(
		"Title Report \u2014 LN782451",
	);
});

test("findAnchorMatches returns empty when the phrase is absent", () => {
	expect(findAnchorMatches("no dice here", "planning permission")).toEqual([]);
});

test("findAnchorMatches returns empty when anchor is only whitespace", () => {
	expect(findAnchorMatches("whatever", "   ")).toEqual([]);
});

test("layoutItems concatenates with single-space separators and tracks item offsets", () => {
	const { pageText, itemRanges } = layoutItems([
		{ str: "foo" },
		{ str: "bar" },
		{ str: "baz" },
	]);
	expect(pageText).toBe("foo bar baz");
	expect(itemRanges).toEqual([
		{ start: 0, end: 3 },
		{ start: 4, end: 7 },
		{ start: 8, end: 11 },
	]);
});

test("buildItemHighlights highlights a phrase contained entirely inside one item", () => {
	const items = [{ str: "for any illegal or immoral purpose, then" }];
	const map = buildItemHighlights(items, "illegal or immoral");
	expect(map.get(0)).toEqual([[8, 26]]);
});

test("buildItemHighlights highlights a phrase that spans two adjacent items", () => {
	// The anchor starts in item 0 and ends in item 1.
	const items = [
		{ str: "Planning permission was" },
		{ str: "granted by the council" },
	];
	const map = buildItemHighlights(items, "permission was granted");
	// Item 0: "Planning permission was" — the tail "permission was" at [9, 23]
	expect(map.get(0)).toEqual([[9, 23]]);
	// Item 1: "granted by the council" — the head "granted" at [0, 7]
	expect(map.get(1)).toEqual([[0, 7]]);
});

test("buildItemHighlights handles items with blank string between paragraphs", () => {
	// A blank item between two content items should not prevent cross-gap
	// matching — the inter-item space separator in layoutItems is what lets
	// the \s+ regex bridge the gap.
	const items = [
		{ str: "Easements" },
		{ str: "(a) Right of way:" },
		{ str: "The property has" },
	];
	const map = buildItemHighlights(items, "Easements (a) Right of way");
	// All three items contribute at least a partial overlap.
	expect(map.get(0)).toEqual([[0, 9]]);
	expect(map.get(1)).toEqual([[0, 16]]);
});

test("buildItemHighlights returns empty map when anchor is null or empty", () => {
	const items = [{ str: "anything" }];
	expect(buildItemHighlights(items, null).size).toBe(0);
	expect(buildItemHighlights(items, "").size).toBe(0);
});

test("buildItemHighlights returns empty map when the anchor is not found", () => {
	const items = [{ str: "nothing relevant here" }];
	const map = buildItemHighlights(items, "planning permission");
	expect(map.size).toBe(0);
});

test("renderItemWithHighlight wraps matching ranges in <mark> and escapes the rest", () => {
	const html = renderItemWithHighlight("foo <bar> baz", [[4, 9]]);
	expect(html).toBe(
		'foo <mark class="citation-highlight">&lt;bar&gt;</mark> baz',
	);
});

test("renderItemWithHighlight returns escaped str when there are no ranges", () => {
	expect(renderItemWithHighlight("a & <b>", undefined)).toBe(
		"a &amp; &lt;b&gt;",
	);
	expect(renderItemWithHighlight("x", [])).toBe("x");
});

test("escapeHtml escapes the standard five characters", () => {
	expect(escapeHtml("a&b<c>d\"e'f")).toBe("a&amp;b&lt;c&gt;d&quot;e&#39;f");
});
