import { render, screen } from "@testing-library/react";
import type { Message } from "../../types";
import { MessageBubble, StreamingBubble } from "../MessageBubble";

vi.mock("framer-motion", () => {
	const PassThrough = ({ children }: { children?: React.ReactNode }) => (
		<>{children}</>
	);
	return { motion: { div: PassThrough }, AnimatePresence: PassThrough };
});

vi.mock("streamdown", () => ({
	Streamdown: ({ children }: { children?: React.ReactNode }) => (
		<span>{children}</span>
	),
}));

function makeMessage(overrides: Partial<Message>): Message {
	return {
		id: "msg-1",
		conversation_id: "conv-1",
		role: "user",
		content: "Hello",
		sources_cited: 0,
		created_at: new Date().toISOString(),
		...overrides,
	};
}

test("user message renders content", () => {
	render(
		<MessageBubble
			message={makeMessage({
				role: "user",
				content: "Is there an indemnity clause?",
			})}
			onJumpToPage={vi.fn()}
		/>,
	);
	expect(screen.getByText("Is there an indemnity clause?")).toBeInTheDocument();
});

test("assistant message shows the citation toggle when citations are present", () => {
	render(
		<MessageBubble
			message={makeMessage({
				role: "assistant",
				content: "See page 1.",
				sources_cited: 2,
				citations: [
					{ reference: "page 1", page_number: 1, snippet: "Clause one." },
					{ reference: "page 3", page_number: 3, snippet: "Clause three." },
				],
			})}
			onJumpToPage={vi.fn()}
		/>,
	);
	expect(
		screen.getByRole("button", { name: /2 passages/i }),
	).toBeInTheDocument();
});

test("assistant message with no sources shows the verify-independently alert", () => {
	render(
		<MessageBubble
			message={makeMessage({
				role: "assistant",
				content: "No references found.",
				sources_cited: 0,
			})}
			onJumpToPage={vi.fn()}
		/>,
	);
	const alert = screen.getByRole("alert");
	expect(alert).toHaveTextContent(
		/No document references found — verify this answer independently/i,
	);
});

test("system message renders its content", () => {
	render(
		<MessageBubble
			message={makeMessage({
				role: "system",
				content: "Document uploaded successfully.",
			})}
			onJumpToPage={vi.fn()}
		/>,
	);
	expect(
		screen.getByText("Document uploaded successfully."),
	).toBeInTheDocument();
});

test("StreamingBubble shows loading dots when content is empty", () => {
	const { container } = render(<StreamingBubble content="" />);
	// Loading dots are decorative spans with no ARIA role; query by their animation class
	const dots = container.querySelectorAll(".animate-pulse");
	expect(dots.length).toBeGreaterThanOrEqual(3);
});

test("StreamingBubble is a polite live region so screen readers announce the reply", () => {
	render(<StreamingBubble content="" />);
	// <output> carries role="status" implicitly; assert on the accessible name
	// and aria-live so the contract is explicit.
	const region = screen.getByRole("status", {
		name: "Assistant is replying",
	});
	expect(region).toHaveAttribute("aria-live", "polite");
});
