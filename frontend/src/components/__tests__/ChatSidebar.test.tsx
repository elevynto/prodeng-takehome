import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Conversation } from "../../types";
import { ChatSidebar } from "../ChatSidebar";

vi.mock("framer-motion", () => {
	const PassThrough = ({ children }: { children?: React.ReactNode }) => (
		<>{children}</>
	);
	const Li = ({
		children,
		...props
	}: React.LiHTMLAttributes<HTMLLIElement>) => <li {...props}>{children}</li>;
	return {
		motion: { div: PassThrough, li: Li },
		AnimatePresence: PassThrough,
	};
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

test("renders the New conversation button with an accessible name and calls onCreate", async () => {
	const onCreate = vi.fn();
	const user = userEvent.setup();
	render(<ChatSidebar {...defaultProps} onCreate={onCreate} />);

	await user.click(screen.getByRole("button", { name: "New conversation" }));
	expect(onCreate).toHaveBeenCalledOnce();
});

test("renders each conversation as a listitem with a select button", async () => {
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

	const items = screen.getAllByRole("listitem");
	expect(items).toHaveLength(1);

	await user.click(screen.getByRole("button", { name: /My Lease Agreement/ }));
	expect(onSelect).toHaveBeenCalledWith("conv-abc");
});

test("delete button carries a descriptive aria-label and fires onDelete with the conversation id", () => {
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

	// Hover state lives on the <li> now, not on the inner select button —
	// fireEvent.mouseEnter the listitem to reveal the delete button.
	fireEvent.mouseEnter(screen.getByRole("listitem"));
	fireEvent.click(
		screen.getByRole("button", {
			name: "Delete conversation: Title Report Review",
		}),
	);
	expect(onDelete).toHaveBeenCalledWith("conv-xyz");
});
