import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Conversation } from "../../types";
import { ChatSidebar } from "../ChatSidebar";

vi.mock("framer-motion", () => {
	const PassThrough = ({ children }: { children?: React.ReactNode }) => (
		<>{children}</>
	);
	return { motion: { div: PassThrough }, AnimatePresence: PassThrough };
});

function makeConversation(overrides: Partial<Conversation> = {}): Conversation {
	return {
		id: "conv-1",
		title: "Test Conversation",
		created_at: new Date().toISOString(),
		updated_at: new Date().toISOString(),
		has_document: false,
		...overrides,
	};
}

const defaultProps = {
	conversations: [],
	selectedId: null,
	loading: false,
	onSelect: vi.fn(),
	onCreate: vi.fn(),
	onDelete: vi.fn(),
};

test("renders the New chat button and calls onCreate when clicked", async () => {
	const onCreate = vi.fn();
	const user = userEvent.setup();
	render(<ChatSidebar {...defaultProps} onCreate={onCreate} />);

	await user.click(screen.getByRole("button", { name: "New chat" }));
	expect(onCreate).toHaveBeenCalledOnce();
});

test("renders one button per conversation and calls onSelect with its id when clicked", async () => {
	const onSelect = vi.fn();
	const user = userEvent.setup();
	const conv = makeConversation({
		id: "conv-abc",
		title: "My Lease Agreement",
	});
	render(
		<ChatSidebar
			{...defaultProps}
			conversations={[conv]}
			onSelect={onSelect}
		/>,
	);

	await user.click(screen.getByRole("button", { name: /My Lease Agreement/ }));
	expect(onSelect).toHaveBeenCalledWith("conv-abc");
});

test("calls onDelete with the conversation id when delete button is clicked", () => {
	const onDelete = vi.fn();
	const conv = makeConversation({
		id: "conv-xyz",
		title: "Title Report Review",
	});
	render(
		<ChatSidebar
			{...defaultProps}
			conversations={[conv]}
			onDelete={onDelete}
		/>,
	);

	// fireEvent.mouseEnter reveals the delete button without triggering the
	// mouseleave that userEvent.click would fire when moving the pointer away.
	fireEvent.mouseEnter(
		screen.getByRole("button", { name: /Title Report Review/ }),
	);
	fireEvent.click(screen.getByRole("button", { name: "Delete conversation" }));
	expect(onDelete).toHaveBeenCalledWith("conv-xyz");
});
