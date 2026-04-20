import { useCallback, useState } from "react";
import { useDocumentContext } from "../contexts/DocumentContext";
import * as api from "../lib/api";
import type { Document } from "../types";

export function useDocument(conversationId: string | null) {
	const {
		documents,
		activeDocument,
		activeDocumentId,
		loading,
		error: contextError,
		addDocument,
		removeDocument,
		setActiveDocument,
		refresh,
	} = useDocumentContext();

	const [uploading, setUploading] = useState(false);
	const [uploadError, setUploadError] = useState<string | null>(null);

	const upload = useCallback(
		async (file: File): Promise<Document | null> => {
			if (!conversationId) return null;
			if (documents.some((d) => d.filename === file.name)) return null;
			try {
				setUploading(true);
				setUploadError(null);
				const doc = await api.uploadDocument(conversationId, file);
				addDocument(doc);
				return doc;
			} catch (err) {
				setUploadError(
					err instanceof Error ? err.message : "Failed to upload document",
				);
				return null;
			} finally {
				setUploading(false);
			}
		},
		[conversationId, addDocument, documents],
	);

	return {
		documents,
		activeDocument,
		activeDocumentId,
		loading,
		uploading,
		error: uploadError ?? contextError,
		addDocument,
		removeDocument,
		setActiveDocument,
		upload,
		refresh,
	};
}
