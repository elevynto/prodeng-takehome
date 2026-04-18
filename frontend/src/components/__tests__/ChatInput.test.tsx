import { TooltipProvider } from "@radix-ui/react-tooltip";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, vi } from "vitest";
import {
	DocumentProvider,
	MAX_DOCUMENTS,
} from "../../contexts/DocumentContext";
import * as api from "../../lib/api";
import type { Document } from "../../types";
import { ChatInput } from "../ChatInput";

function makeDoc(id: string, filename = `${id}.pdf`): Document {
	return {
		id,
		conversation_id: "test-conv",
		filename,
		page_count: 1,
		uploaded_at: "2026-04-16T00:00:00Z",
	};
}

function renderChatInput(
	props: { onSend: () => void; onUpload: () => void; disabled: boolean },
	seededDocs: Document[] = [],
) {
	vi.mocked(api.fetchDocuments).mockResolvedValueOnce(seededDocs);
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

test("sending returns focus to the textarea so the user can keep typing", async () => {
	const user = userEvent.setup();
	renderChatInput({
		onSend: vi.fn(),
		onUpload: vi.fn(),
		disabled: false,
	});

	const textarea = screen.getByRole("textbox");
	await user.type(textarea, "first");

	// Clicking Send used to drop focus onto the button.
	await user.click(screen.getByRole("button", { name: "Send message" }));
	expect(textarea).toHaveFocus();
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
	renderChatInput({
		onSend: vi.fn(),
		onUpload: vi.fn(),
		disabled: false,
	});
	const fileInput = screen.getByLabelText("Select PDF files");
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

test("renders a document card for each loaded document", async () => {
	renderChatInput({ onSend: vi.fn(), onUpload: vi.fn(), disabled: false }, [
		makeDoc("d1", "lease-a.pdf"),
		makeDoc("d2", "lease-b.pdf"),
	]);

	await screen.findByRole("button", { name: "Remove lease-a.pdf" });
	expect(
		screen.getByRole("button", { name: "Remove lease-b.pdf" }),
	).toBeInTheDocument();
});

test("clicking a card's remove button deletes that document via the API", async () => {
	const user = userEvent.setup();
	renderChatInput({ onSend: vi.fn(), onUpload: vi.fn(), disabled: false }, [
		makeDoc("d1", "lease-a.pdf"),
		makeDoc("d2", "lease-b.pdf"),
	]);

	const removeA = await screen.findByRole("button", {
		name: "Remove lease-a.pdf",
	});
	await user.click(removeA);

	expect(api.deleteDocument).toHaveBeenCalledWith("d1");
});

test("at the document cap the paperclip stays enabled but onUpload is gated", async () => {
	const user = userEvent.setup();
	const onUpload = vi.fn();
	const seeded = Array.from({ length: MAX_DOCUMENTS }, (_, i) =>
		makeDoc(`d${i}`, `seeded-${i}.pdf`),
	);
	renderChatInput({ onSend: vi.fn(), onUpload, disabled: false }, seeded);

	await screen.findByRole("button", { name: "Remove seeded-0.pdf" });

	// SPEC: paperclip is visually muted but not disabled — must still be clickable.
	const paperclip = screen.getByRole("button", { name: "Attach PDF document" });
	expect(paperclip).toBeEnabled();

	// Selecting a file at cap must not invoke onUpload.
	const fileInput = screen.getByLabelText(
		"Select PDF files",
	) as HTMLInputElement;
	const eleventh = new File(["dummy"], "eleventh.pdf", {
		type: "application/pdf",
	});
	await user.upload(fileInput, eleventh);

	expect(onUpload).not.toHaveBeenCalled();
});
