import {
	type ReactNode,
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import * as api from "../lib/api";
import type { Document } from "../types";

export const MAX_DOCUMENTS = 20;

interface DocumentContextValue {
	documents: Document[];
	activeDocumentId: string | null;
	activeDocument: Document | null;
	loading: boolean;
	error: string | null;
	addDocument: (doc: Document) => void;
	removeDocument: (id: string) => Promise<void>;
	setActiveDocument: (id: string | null) => void;
	refresh: () => Promise<void>;
}

const DocumentContext = createContext<DocumentContextValue | null>(null);

interface DocumentProviderProps {
	conversationId: string | null;
	children: ReactNode;
}

export function DocumentProvider({
	conversationId,
	children,
}: DocumentProviderProps) {
	const [documents, setDocuments] = useState<Document[]>([]);
	const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const refresh = useCallback(async () => {
		if (!conversationId) {
			setDocuments([]);
			setActiveDocumentId(null);
			return;
		}
		try {
			setLoading(true);
			setError(null);
			const fetched = await api.fetchDocuments(conversationId);
			setDocuments(fetched);
			setActiveDocumentId(fetched[0]?.id ?? null);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to load documents");
		} finally {
			setLoading(false);
		}
	}, [conversationId]);

	useEffect(() => {
		refresh();
	}, [refresh]);

	const addDocument = useCallback((doc: Document) => {
		setDocuments((prev) => {
			if (prev.length >= MAX_DOCUMENTS) return prev;
			if (prev.some((d) => d.id === doc.id)) return prev;
			return [...prev, doc];
		});
		setActiveDocumentId((prev) => prev ?? doc.id);
	}, []);

	const removeDocument = useCallback(
		async (id: string) => {
			try {
				await api.deleteDocument(id);
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Failed to delete document",
				);
				return;
			}
			const remaining = documents.filter((d) => d.id !== id);
			setDocuments(remaining);
			setActiveDocumentId((prev) =>
				prev === id ? (remaining[0]?.id ?? null) : prev,
			);
		},
		[documents],
	);

	const setActiveDocument = useCallback((id: string | null) => {
		setActiveDocumentId(id);
	}, []);

	const activeDocument = useMemo(
		() => documents.find((d) => d.id === activeDocumentId) ?? null,
		[documents, activeDocumentId],
	);

	const value = useMemo<DocumentContextValue>(
		() => ({
			documents,
			activeDocumentId,
			activeDocument,
			loading,
			error,
			addDocument,
			removeDocument,
			setActiveDocument,
			refresh,
		}),
		[
			documents,
			activeDocumentId,
			activeDocument,
			loading,
			error,
			addDocument,
			removeDocument,
			setActiveDocument,
			refresh,
		],
	);

	return (
		<DocumentContext.Provider value={value}>
			{children}
		</DocumentContext.Provider>
	);
}

export function useDocumentContext(): DocumentContextValue {
	const ctx = useContext(DocumentContext);
	if (ctx === null) {
		throw new Error(
			"useDocumentContext must be used inside <DocumentProvider>",
		);
	}
	return ctx;
}
