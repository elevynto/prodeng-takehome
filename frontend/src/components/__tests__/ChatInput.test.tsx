import { TooltipProvider } from "@radix-ui/react-tooltip";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, vi } from "vitest";
import { DocumentProvider } from "../../contexts/DocumentContext";
import * as api from "../../lib/api";
import { ChatInput } from "../ChatInput";

function renderChatInput(props: {
	onSend: () => void;
	onUpload: () => void;
	disabled: boolean;
}) {
	return render(
		<TooltipProvider>
			<DocumentProvider conversationId="test-conv">
				<ChatInput {...props} />
			</DocumentProvider>
		</TooltipProvider>,
	);
}

beforeEach(() => {
	vi.spyOn(api, "fetchDocuments").mockResolvedValue([]);
	vi.spyOn(api, "deleteDocument").mockResolvedValue(undefined);
});

afterEach(() => {
	vi.restoreAllMocks();
});

test("textarea renders with the correct placeholder", () => {
	renderChatInput({
		onSend: vi.fn(),
		onUpload: vi.fn(),
		disabled: false,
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
	});

	const textarea = screen.getByRole("textbox");
	await user.type(textarea, "hello");
	await user.keyboard("{Shift>}{Enter}{/Shift}");

	expect(onSend).not.toHaveBeenCalled();
});

test("file input is present, accepts only PDF files, and allows multiple selection", () => {
	const { container } = renderChatInput({
		onSend: vi.fn(),
		onUpload: vi.fn(),
		disabled: false,
	});
	// Hidden file inputs have no accessible ARIA role; query by element type
	const fileInput = container.querySelector('input[type="file"]');
	expect(fileInput).toBeInTheDocument();
	expect(fileInput).toHaveAttribute("accept", ".pdf");
	expect(fileInput).toHaveAttribute("multiple");
});

test("disabled prop disables the textarea and the send button", async () => {
	const onSend = vi.fn();
	const user = userEvent.setup();
	renderChatInput({
		onSend,
		onUpload: vi.fn(),
		disabled: true,
	});

	expect(screen.getByRole("textbox")).toBeDisabled();

	expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();

	await user.keyboard("{Enter}");
	expect(onSend).not.toHaveBeenCalled();
});
