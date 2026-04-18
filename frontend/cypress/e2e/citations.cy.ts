const SAMPLE_CONVERSATION_ID = "11111111-1111-1111-1111-111111111111";

interface AssistantMessage {
	id: string;
	conversation_id: string;
	role: "assistant";
	content: string;
	sources_cited: number;
	citations?: Array<{
		reference: string;
		page_number: number;
		snippet: string;
	}>;
	created_at: string;
}

function sseMessageBody(message: AssistantMessage): string {
	return [
		`data: ${JSON.stringify({ type: "message", message })}`,
		"",
		"data: [DONE]",
		"",
	].join("\n");
}

describe("citations", () => {
	beforeEach(() => {
		cy.stubBackend();
		cy.visit("/");
		cy.injectAxe();
	});

	it("renders a View-on-page button inside the sources panel when the assistant cites a page", () => {
		cy.createConversation();
		cy.uploadDocument();

		const message: AssistantMessage = {
			id: "assistant-cited",
			conversation_id: SAMPLE_CONVERSATION_ID,
			role: "assistant",
			content: "Per page 2, the lease term is five years.",
			sources_cited: 1,
			citations: [
				{
					reference: "page 2",
					page_number: 2,
					snippet: "The lease term is five years commencing on the effective date.",
				},
			],
			created_at: "2026-04-16T12:00:00Z",
		};

		cy.intercept("POST", "/api/conversations/*/messages", {
			statusCode: 200,
			headers: { "content-type": "text/event-stream" },
			body: sseMessageBody(message),
		}).as("sendMessageWithCitations");

		cy.intercept("GET", "/api/conversations/*/messages", [message]).as(
			"listMessagesWithCitations",
		);

		cy.get('textarea[placeholder*="Ask a question"]').type(
			"What is the lease term?{enter}",
		);
		cy.wait("@sendMessageWithCitations");

		cy.contains("button", "1 passage").click();

		// "View on page N" button appears and accepts a click. The viewer's
		// actual page-advance is covered at the Vitest layer — react-pdf cannot
		// render the stub PDF bytes in headless Cypress, so numPages stays 0
		// and the jump effect's range guard prevents the footer from
		// transitioning here.
		cy.get('button[aria-label="View on page 2 in the document viewer"]')
			.should("be.visible")
			.click();

		cy.checkA11y(
			undefined,
			{
				runOnly: {
					type: "tag",
					values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
				},
				includedImpacts: ["serious", "critical"],
			},
			(violations) => {
				cy.task("logA11yViolations", violations);
			},
		);
	});

	it("shows the amber verify-independently alert when the response cites nothing", () => {
		cy.createConversation();
		cy.uploadDocument();

		const message: AssistantMessage = {
			id: "assistant-vague",
			conversation_id: SAMPLE_CONVERSATION_ID,
			role: "assistant",
			content: "The document does not specify that.",
			sources_cited: 0,
			citations: [],
			created_at: "2026-04-16T12:00:00Z",
		};

		cy.intercept("POST", "/api/conversations/*/messages", {
			statusCode: 200,
			headers: { "content-type": "text/event-stream" },
			body: sseMessageBody(message),
		}).as("sendMessageNoRefs");

		cy.intercept("GET", "/api/conversations/*/messages", [message]).as(
			"listMessagesNoRefs",
		);

		cy.get('textarea[placeholder*="Ask a question"]').type(
			"Summarise the whole document{enter}",
		);
		cy.wait("@sendMessageNoRefs");

		cy.contains(/No document references found/i).should("be.visible");
	});

	it("shows the amber alert when an assistant message has no citations field", () => {
		// A legacy row or any response with no citations — regardless of the
		// (now display-inert) sources_cited count — renders the verify-
		// independently warning, not an inert plain-text count.
		const legacyMessage = {
			id: "legacy-msg",
			conversation_id: SAMPLE_CONVERSATION_ID,
			role: "assistant",
			content: "Old-format reply that mentions page 1.",
			sources_cited: 2,
			created_at: "2025-01-01T00:00:00Z",
		};

		cy.intercept("GET", "/api/conversations/*/messages", [legacyMessage]).as(
			"listMessagesLegacy",
		);

		cy.createConversation();
		cy.wait("@listMessagesLegacy");

		cy.contains(/No document references found/i).should("be.visible");
		cy.contains(/2 passages/i).should("not.exist");
	});
});
