import { TooltipProvider } from "@radix-ui/react-tooltip";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChatInput } from "../ChatInput";

// ChatInput uses Radix Tooltip which requires a TooltipProvider ancestor.
function renderChatInput(props: {
	onSend: () => void;
	onUpload: () => void;
	disabled: boolean;
	hasDocument: boolean;
}) {
	return render(
		<TooltipProvider>
			<ChatInput {...props} />
		</TooltipProvider>,
	);
}

test("textarea renders with the correct placeholder", () => {
	renderChatInput({
		onSend: vi.fn(),
		onUpload: vi.fn(),
		disabled: false,
		hasDocument: false,
	});
	expect(screen.getByRole("textbox")).toHaveAttribute(
		"placeholder",
		"Ask a question about your document...",
	);
});

test("typing and pressing Enter calls onSend with trimmed value and clears textarea", async () => {
	const onSend = vi.fn();
	const user = userEvent.setup();
	renderChatInput({
		onSend,
		onUpload: vi.fn(),
		disabled: false,
		hasDocument: false,
	});

	const textarea = screen.getByRole("textbox");
	await user.type(textarea, "  hello world  ");
	await user.keyboard("{Enter}");

	expect(onSend).toHaveBeenCalledWith("hello world");
	expect(textarea).toHaveValue("");
});

test("Shift+Enter does not submit", async () => {
	const onSend = vi.fn();
	const user = userEvent.setup();
	renderChatInput({
		onSend,
		onUpload: vi.fn(),
		disabled: false,
		hasDocument: false,
	});

	const textarea = screen.getByRole("textbox");
	await user.type(textarea, "hello");
	await user.keyboard("{Shift>}{Enter}{/Shift}");

	expect(onSend).not.toHaveBeenCalled();
});

test("file input is present and accepts only PDF files", () => {
	const { container } = renderChatInput({
		onSend: vi.fn(),
		onUpload: vi.fn(),
		disabled: false,
		hasDocument: false,
	});
	// Hidden file inputs have no accessible ARIA role; query by element type
	const fileInput = container.querySelector('input[type="file"]');
	expect(fileInput).toBeInTheDocument();
	expect(fileInput).toHaveAttribute("accept", ".pdf");
});

test("disabled prop disables the textarea and the send button", async () => {
	const onSend = vi.fn();
	const user = userEvent.setup();
	renderChatInput({
		onSend,
		onUpload: vi.fn(),
		disabled: true,
		hasDocument: false,
	});

	expect(screen.getByRole("textbox")).toBeDisabled();

	// The send button has no accessible name (icon-only); verify via disabled attribute
	expect(
		screen.getAllByRole("button").some((btn) => btn.hasAttribute("disabled")),
	).toBe(true);

	await user.keyboard("{Enter}");
	expect(onSend).not.toHaveBeenCalled();
});
