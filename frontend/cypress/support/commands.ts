/// <reference types="cypress" />

declare global {
	namespace Cypress {
		interface Chainable {
			stubBackend(options?: StubBackendOptions): Chainable<void>;
			createConversation(): Chainable<void>;
			uploadDocument(): Chainable<void>;
		}
	}
}

interface StubBackendOptions {
	preseedDocsForNewConv?: number;
}

const SAMPLE_CONVERSATION_ID = "11111111-1111-1111-1111-111111111111";

interface StoredConversation {
	id: string;
	title: string;
	created_at: string;
	updated_at: string;
	has_document: boolean;
}

interface StoredDocument {
	id: string;
	conversation_id: string;
	filename: string;
	page_count: number;
	uploaded_at: string;
}

interface StoredMessage {
	id: string;
	conversation_id: string;
	role: "user" | "assistant" | "system";
	content: string;
	sources_cited: number;
	created_at: string;
}

interface StubState {
	conversations: StoredConversation[];
	documents: Record<string, StoredDocument[]>;
	messages: Record<string, StoredMessage[]>;
	docIdCounter: number;
}

function parseMultipartFilename(body: unknown): string {
	if (typeof body !== "string") return "sample.pdf";
	const match = body.match(/filename="([^"]+)"/);
	return match?.[1] ?? "sample.pdf";
}

Cypress.Commands.add("stubBackend", (options?: StubBackendOptions) => {
	const preseedCount = options?.preseedDocsForNewConv ?? 0;
	const state: StubState = {
		conversations: [],
		documents: {},
		messages: {},
		docIdCounter: 0,
	};

	const makeDoc = (convId: string, filename: string): StoredDocument => {
		state.docIdCounter += 1;
		return {
			id: `doc-${state.docIdCounter}`,
			conversation_id: convId,
			filename,
			page_count: 1,
			uploaded_at: new Date().toISOString(),
		};
	};

	cy.intercept("GET", "/api/conversations", (req) => {
		req.reply(state.conversations);
	}).as("listConversations");

	cy.intercept("POST", "/api/conversations", (req) => {
		const conversation: StoredConversation = {
			id: SAMPLE_CONVERSATION_ID,
			title: "New conversation",
			created_at: new Date().toISOString(),
			updated_at: new Date().toISOString(),
			has_document: preseedCount > 0,
		};
		state.conversations = [conversation, ...state.conversations];
		state.messages[conversation.id] = [];
		state.documents[conversation.id] = [];
		for (let i = 0; i < preseedCount; i += 1) {
			state.documents[conversation.id].push(
				makeDoc(conversation.id, `seeded-${i + 1}.pdf`),
			);
		}
		req.reply({ statusCode: 201, body: conversation });
	}).as("createConversation");

	cy.intercept("GET", "/api/conversations/*", (req) => {
		const id = req.url.split("/").pop() ?? "";
		const conversation = state.conversations.find((c) => c.id === id);
		if (!conversation) {
			req.reply({ statusCode: 404, body: { detail: "Not found" } });
			return;
		}
		req.reply({
			...conversation,
			documents: state.documents[id] ?? [],
		});
	}).as("getConversation");

	cy.intercept("DELETE", "/api/conversations/*", (req) => {
		const id = req.url.split("/").pop() ?? "";
		state.conversations = state.conversations.filter((c) => c.id !== id);
		delete state.documents[id];
		delete state.messages[id];
		req.reply({ statusCode: 204 });
	}).as("deleteConversation");

	cy.intercept("GET", "/api/conversations/*/messages", (req) => {
		const parts = req.url.split("/");
		const id = parts[parts.length - 2] ?? "";
		req.reply(state.messages[id] ?? []);
	}).as("listMessages");

	cy.intercept("GET", "/api/conversations/*/documents", (req) => {
		const parts = req.url.split("/");
		const id = parts[parts.length - 2] ?? "";
		req.reply(state.documents[id] ?? []);
	}).as("listDocuments");

	cy.intercept("POST", "/api/conversations/*/documents", (req) => {
		const parts = req.url.split("/");
		const id = parts[parts.length - 2] ?? "";
		const filename = parseMultipartFilename(req.body);
		const doc = makeDoc(id, filename);
		if (!state.documents[id]) state.documents[id] = [];
		state.documents[id].push(doc);
		const conv = state.conversations.find((c) => c.id === id);
		if (conv) conv.has_document = true;
		req.reply({ statusCode: 201, body: doc });
	}).as("uploadDocument");

	cy.intercept("DELETE", "/api/documents/*", (req) => {
		const docId = req.url.split("/").pop() ?? "";
		for (const convId of Object.keys(state.documents)) {
			state.documents[convId] = state.documents[convId].filter(
				(d) => d.id !== docId,
			);
		}
		req.reply({ statusCode: 204 });
	}).as("deleteDocument");

	cy.intercept("POST", "/api/conversations/*/messages", (req) => {
		const parts = req.url.split("/");
		const id = parts[parts.length - 2] ?? "";
		const body = req.body as { content: string };
		const docCount = state.documents[id]?.length ?? 0;
		const isMultiDoc = docCount >= 2;
		const assistantContent = isMultiDoc
			? "According to lease-a.pdf, the term is five years. lease-b.pdf adds a two-year renewal option."
			: "Based on page 2, the lease term is five years.";
		const sourcesCited = isMultiDoc ? 0 : 1;
		const userMessage: StoredMessage = {
			id: `user-${Date.now()}`,
			conversation_id: id,
			role: "user",
			content: body.content,
			sources_cited: 0,
			created_at: new Date().toISOString(),
		};
		const assistantMessage: StoredMessage = {
			id: `assistant-${Date.now()}`,
			conversation_id: id,
			role: "assistant",
			content: assistantContent,
			sources_cited: sourcesCited,
			created_at: new Date().toISOString(),
		};
		state.messages[id] = [
			...(state.messages[id] ?? []),
			userMessage,
			assistantMessage,
		];
		req.reply({
			statusCode: 200,
			headers: { "content-type": "text/event-stream" },
			fixture: isMultiDoc ? "sse-multi-doc.txt" : "sse-message.txt",
		});
	}).as("sendMessage");
});

Cypress.Commands.add("createConversation", () => {
	cy.get('button[title="New chat"]').click();
	cy.wait("@createConversation");
});

Cypress.Commands.add("uploadDocument", () => {
	cy.contains("button", /upload a pdf document/i)
		.find('input[type="file"]')
		.selectFile(
			{
				contents: Cypress.Buffer.from("%PDF-1.4 stub"),
				fileName: "sample.pdf",
				mimeType: "application/pdf",
			},
			{ force: true },
		);
	cy.wait("@uploadDocument");
});

export {};
