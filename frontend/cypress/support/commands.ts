/// <reference types="cypress" />

declare global {
	namespace Cypress {
		interface Chainable {
			stubBackend(): Chainable<void>;
			createConversation(): Chainable<void>;
			uploadDocument(): Chainable<void>;
		}
	}
}

const SAMPLE_CONVERSATION_ID = "11111111-1111-1111-1111-111111111111";
const SAMPLE_DOCUMENT_ID = "22222222-2222-2222-2222-222222222222";

interface StoredConversation {
	id: string;
	title: string;
	created_at: string;
	updated_at: string;
	has_document: boolean;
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
	documents: Record<string, { id: string; filename: string; page_count: number }>;
	messages: Record<string, StoredMessage[]>;
}

Cypress.Commands.add("stubBackend", () => {
	const state: StubState = {
		conversations: [],
		documents: {},
		messages: {},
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
			has_document: false,
		};
		state.conversations = [conversation, ...state.conversations];
		state.messages[conversation.id] = [];
		req.reply({ statusCode: 201, body: conversation });
	}).as("createConversation");

	cy.intercept("GET", "/api/conversations/*", (req) => {
		const id = req.url.split("/").pop() ?? "";
		const conversation = state.conversations.find((c) => c.id === id);
		if (!conversation) {
			req.reply({ statusCode: 404, body: { detail: "Not found" } });
			return;
		}
		const doc = state.documents[id];
		req.reply({
			...conversation,
			documents: doc ? [doc] : [],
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

	cy.intercept("POST", "/api/conversations/*/documents", (req) => {
		const parts = req.url.split("/");
		const id = parts[parts.length - 2] ?? "";
		const document = {
			id: SAMPLE_DOCUMENT_ID,
			filename: "sample.pdf",
			page_count: 1,
		};
		state.documents[id] = document;
		const conv = state.conversations.find((c) => c.id === id);
		if (conv) conv.has_document = true;
		req.reply({ statusCode: 201, body: document });
	}).as("uploadDocument");

	cy.intercept("POST", "/api/conversations/*/messages", (req) => {
		const parts = req.url.split("/");
		const id = parts[parts.length - 2] ?? "";
		const body = req.body as { content: string };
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
			content: "Based on page 2, the lease term is five years.",
			sources_cited: 1,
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
			fixture: "sse-message.txt",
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
