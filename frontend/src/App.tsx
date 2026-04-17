import { useCallback, useState } from "react";
import { ChatSidebar } from "./components/ChatSidebar";
import { ChatWindow } from "./components/ChatWindow";
import { DocumentViewer } from "./components/DocumentViewer";
import { TooltipProvider } from "./components/ui/tooltip";
import { DocumentProvider } from "./contexts/DocumentContext";
import {
	type UseConversationsReturn,
	useConversations,
} from "./hooks/use-conversations";
import { useDocument } from "./hooks/use-document";
import { useMessages } from "./hooks/use-messages";

export default function App() {
	const conversations = useConversations();

	return (
		<TooltipProvider delayDuration={200}>
			<DocumentProvider conversationId={conversations.selectedId}>
				<AppShell conversations={conversations} />
			</DocumentProvider>
		</TooltipProvider>
	);
}

function AppShell({
	conversations,
}: {
	conversations: UseConversationsReturn;
}) {
	const {
		conversations: conversationList,
		selectedId,
		loading: conversationsLoading,
		create,
		select,
		remove,
		refresh: refreshConversations,
	} = conversations;

	const {
		messages,
		loading: messagesLoading,
		error: messagesError,
		streaming,
		streamingContent,
		send,
	} = useMessages(selectedId);

	const { documents, upload, setActiveDocument } = useDocument(selectedId);

	const [jumpToPage, setJumpToPage] = useState<number | null>(null);
	const handleJumpToPageConsumed = useCallback(() => setJumpToPage(null), []);

	const [citationHighlight, setCitationHighlight] = useState<{
		anchor: string;
		filename: string | null;
		page: number;
	} | null>(null);
	const handleDismissHighlight = useCallback(
		() => setCitationHighlight(null),
		[],
	);

	const handleJumpToPage = useCallback(
		(filename: string | null, page: number, anchor: string | null) => {
			// When the citation names a document, activate it before the page
			// jump so the viewer loads the right PDF. DocumentViewer's jump
			// effect is guarded on numPages, so it will re-fire once the new
			// doc has finished loading.
			if (filename) {
				const target = documents.find((d) => d.filename === filename);
				if (target) {
					setActiveDocument(target.id);
				}
			}
			setJumpToPage(page);
			setCitationHighlight(anchor ? { anchor, filename, page } : null);
		},
		[documents, setActiveDocument],
	);

	const handleSend = useCallback(
		async (content: string) => {
			await send(content);
			refreshConversations();
		},
		[send, refreshConversations],
	);

	const handleUpload = useCallback(
		async (file: File) => {
			const doc = await upload(file);
			if (doc) {
				refreshConversations();
			}
		},
		[upload, refreshConversations],
	);

	const handleCreate = useCallback(async () => {
		await create();
	}, [create]);

	return (
		<div className="flex h-screen bg-neutral-50">
			<ChatSidebar
				conversations={conversationList}
				selectedId={selectedId}
				loading={conversationsLoading}
				onSelect={select}
				onCreate={handleCreate}
				onDelete={remove}
			/>

			<ChatWindow
				messages={messages}
				loading={messagesLoading}
				error={messagesError}
				streaming={streaming}
				streamingContent={streamingContent}
				hasDocument={documents.length > 0}
				conversationId={selectedId}
				onSend={handleSend}
				onUpload={handleUpload}
				onJumpToPage={handleJumpToPage}
			/>

			<DocumentViewer
				jumpToPage={jumpToPage}
				onJumpToPageConsumed={handleJumpToPageConsumed}
				citationHighlight={citationHighlight}
				onDismissHighlight={handleDismissHighlight}
			/>
		</div>
	);
}
