import type { Message } from "../../types";
import { parseSSEEvent } from "../sse";

function dataFrame(payload: unknown): string {
	return `data: ${JSON.stringify(payload)}`;
}

test("parses a delta event", () => {
	expect(parseSSEEvent(dataFrame({ type: "delta", delta: "Hello" }))).toEqual({
		type: "delta",
		delta: "Hello",
	});
});

test("parses a content event", () => {
	expect(
		parseSSEEvent(dataFrame({ type: "content", content: "world" })),
	).toEqual({ type: "content", content: "world" });
});

test("parses a message event and preserves the Message shape", () => {
	const message: Message = {
		id: "m1",
		conversation_id: "c1",
		role: "assistant",
		content: "reply",
		sources_cited: 0,
		created_at: "2026-04-17T00:00:00Z",
	};
	expect(parseSSEEvent(dataFrame({ type: "message", message }))).toEqual({
		type: "message",
		message,
	});
});

test("parses a legacy content-only frame with no type field", () => {
	// Older stream formats emitted `{ content: "..." }` without a type tag.
	expect(parseSSEEvent(dataFrame({ content: "legacy" }))).toEqual({
		type: "legacy_content",
		content: "legacy",
	});
});

test("parses the [DONE] sentinel", () => {
	expect(parseSSEEvent("data: [DONE]")).toEqual({ type: "done" });
});

test("returns null for blank lines", () => {
	expect(parseSSEEvent("")).toBeNull();
	expect(parseSSEEvent("   ")).toBeNull();
});

test("returns null for non-data framing lines", () => {
	// SSE spec allows `event:`, `id:`, `retry:` lines; we only consume `data:`.
	expect(parseSSEEvent("event: ping")).toBeNull();
	expect(parseSSEEvent(": comment")).toBeNull();
});

test("returns null for malformed JSON payloads", () => {
	expect(parseSSEEvent("data: {not json}")).toBeNull();
});

test("returns null when the declared type has no matching field", () => {
	// Defensive: the server should never emit these, but we'd rather drop
	// the event than assume an empty string the user didn't intend.
	expect(parseSSEEvent(dataFrame({ type: "delta" }))).toBeNull();
	expect(parseSSEEvent(dataFrame({ type: "content" }))).toBeNull();
	expect(parseSSEEvent(dataFrame({ type: "message" }))).toBeNull();
});

test("returns null for empty delta or content strings", () => {
	// An empty delta is nothing to append — treat the same as missing.
	expect(parseSSEEvent(dataFrame({ type: "delta", delta: "" }))).toBeNull();
});

test("returns null for an unknown type with no legacy-content fallback", () => {
	expect(parseSSEEvent(dataFrame({ type: "something_else" }))).toBeNull();
});
