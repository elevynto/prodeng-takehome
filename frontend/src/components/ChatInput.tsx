import { Paperclip, SendHorizontal } from "lucide-react";
import { type KeyboardEvent, useCallback, useRef, useState } from "react";
import { MAX_DOCUMENTS, useDocumentContext } from "../contexts/DocumentContext";
import { DocumentCard } from "./DocumentCard";
import { Button } from "./ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

interface ChatInputProps {
	onSend: (content: string) => void;
	onUpload: (file: File) => void | Promise<void>;
	disabled: boolean;
}

export function ChatInput({ onSend, onUpload, disabled }: ChatInputProps) {
	const { documents, removeDocument } = useDocumentContext();
	const [value, setValue] = useState("");
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const atCap = documents.length >= MAX_DOCUMENTS;

	const handleSend = useCallback(() => {
		const trimmed = value.trim();
		if (!trimmed || disabled) return;
		onSend(trimmed);
		setValue("");
		if (textareaRef.current) {
			textareaRef.current.style.height = "auto";
			// Return focus so the user can keep typing without another click —
			// clicking Send was dropping focus onto the button before.
			textareaRef.current.focus();
		}
	}, [value, disabled, onSend]);

	const handleKeyDown = useCallback(
		(e: KeyboardEvent<HTMLTextAreaElement>) => {
			if (e.key === "Enter" && !e.shiftKey) {
				e.preventDefault();
				handleSend();
			}
		},
		[handleSend],
	);

	const handleInput = useCallback(() => {
		const textarea = textareaRef.current;
		if (!textarea) return;
		textarea.style.height = "auto";
		textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`;
	}, []);

	const handleFileChange = useCallback(
		async (e: React.ChangeEvent<HTMLInputElement>) => {
			const files = Array.from(e.target.files ?? []);
			// Track a provisional count locally: each `onUpload` is async and the
			// context state we read won't update mid-loop.
			let provisional = documents.length;
			for (const file of files) {
				if (provisional >= MAX_DOCUMENTS) break;
				await onUpload(file);
				provisional += 1;
			}
			if (fileInputRef.current) {
				fileInputRef.current.value = "";
			}
		},
		[onUpload, documents.length],
	);

	return (
		<div className="border-t border-neutral-200 bg-white p-3">
			{documents.length > 0 && (
				<div
					data-testid="chat-input-document-strip"
					className="mb-2 flex gap-2 overflow-x-auto py-1"
				>
					{documents.map((doc) => (
						<DocumentCard
							key={doc.id}
							document={doc}
							onRemove={() => {
								void removeDocument(doc.id);
							}}
						/>
					))}
				</div>
			)}

			<div className="flex items-end gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2">
				<Tooltip>
					<TooltipTrigger asChild>
						<div>
							<Button
								variant="ghost"
								size="icon"
								aria-label="Attach PDF document"
								className="h-8 w-8 flex-shrink-0"
								onClick={() => fileInputRef.current?.click()}
							>
								<Paperclip
									className={`h-4 w-4 ${atCap ? "text-neutral-300" : "text-neutral-500"}`}
								/>
							</Button>
						</div>
					</TooltipTrigger>
					{atCap && <TooltipContent>Max documents added</TooltipContent>}
				</Tooltip>

				<input
					ref={fileInputRef}
					type="file"
					accept=".pdf"
					multiple
					aria-label="Select PDF files"
					className="hidden"
					onChange={handleFileChange}
				/>

				<textarea
					ref={textareaRef}
					value={value}
					onChange={(e) => setValue(e.target.value)}
					onInput={handleInput}
					onKeyDown={handleKeyDown}
					placeholder="Ask a question about your document..."
					rows={1}
					className="max-h-[200px] min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-sm text-neutral-800 placeholder-neutral-500 outline-none"
					disabled={disabled}
				/>

				<Button
					variant="ghost"
					size="icon"
					aria-label="Send message"
					className="h-8 w-8 flex-shrink-0"
					disabled={!value.trim() || disabled}
					onClick={handleSend}
				>
					<SendHorizontal
						className={`h-4 w-4 ${
							value.trim() && !disabled
								? "text-neutral-900"
								: "text-neutral-300"
						}`}
					/>
				</Button>
			</div>
		</div>
	);
}
