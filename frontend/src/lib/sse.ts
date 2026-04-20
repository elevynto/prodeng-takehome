import type { Message } from "../types";

// Discriminated union of the SSE frames the messages endpoint emits. Keeping
// the shapes closed at the type level lets the consumer `switch` without
// re-validating each field. `legacy_content` covers the pre-typed-delta
// shape that older handlers send — `{ content: "..." }` with no `type`.
export type SSEEvent =
	| { type: "delta"; delta: string }
	| { type: "content"; content: string }
	| { type: "message"; message: Message }
	| { type: "legacy_content"; content: string }
	| { type: "done" };

// Parse a single line from an SSE stream. Returns the structured event when
// the line carries one, or null for anything we should ignore — blank
// lines, non-`data:` framing, the `[DONE]` sentinel aside, malformed JSON,
// and well-formed JSON that doesn't populate the required field for its
// declared type (e.g. `{ "type": "delta" }` with no `delta`).
export function parseSSEEvent(line: string): SSEEvent | null {
	const trimmed = line.trim();
	if (!trimmed || !trimmed.startsWith("data: ")) return null;
	const data = trimmed.slice("data: ".length);
	if (data === "[DONE]") return { type: "done" };

	let parsed: {
		type?: string;
		content?: string;
		delta?: string;
		message?: Message;
	};
	try {
		parsed = JSON.parse(data);
	} catch {
		return null;
	}

	// Match the pre-refactor truthiness check on purpose: an empty string
	// adds nothing to the accumulated content, and the old consumer silently
	// dropped it. Preserving that keeps streaming behaviour bit-for-bit
	// identical.
	if (parsed.type === "delta" && parsed.delta) {
		return { type: "delta", delta: parsed.delta };
	}
	if (parsed.type === "content" && parsed.content) {
		return { type: "content", content: parsed.content };
	}
	if (parsed.type === "message" && parsed.message) {
		return { type: "message", message: parsed.message };
	}
	if (!parsed.type && parsed.content) {
		return { type: "legacy_content", content: parsed.content };
	}
	return null;
}
