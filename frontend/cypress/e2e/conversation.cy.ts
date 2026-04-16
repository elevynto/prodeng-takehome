describe("conversation happy path", () => {
	beforeEach(() => {
		cy.stubBackend();
		cy.visit("/");
	});

	it("shows the empty state when no conversation is selected", () => {
		cy.contains(/select a conversation or create a new one/i).should(
			"be.visible",
		);
	});

	it("creates a new conversation that appears in the sidebar", () => {
		cy.createConversation();
		cy.contains("button", "New conversation").should("be.visible");
	});

	it("deletes a conversation, removing it from the sidebar", () => {
		cy.createConversation();
		const conversationItem = () => cy.contains("button", "New conversation");

		conversationItem().trigger("mouseover");
		cy.get('button[title="Delete conversation"]').click();
		cy.wait("@deleteConversation");

		cy.contains("button", "New conversation").should("not.exist");
	});

	it("uploads a PDF and renders the document filename in the viewer", () => {
		cy.createConversation();
		cy.uploadDocument();

		cy.contains("sample.pdf").should("be.visible");
	});

	it("submits a question and renders the streamed assistant response", () => {
		cy.createConversation();
		cy.uploadDocument();

		cy.get('textarea[placeholder*="Ask a question"]').type(
			"What is the lease term?{enter}",
		);
		cy.wait("@sendMessage");

		cy.contains(/the lease term is five years/i).should("be.visible");
		// The fixture's canned message has no citations; SourcesPanel renders
		// the verify-independently alert in that case.
		cy.contains(/No document references found/i).should("be.visible");
	});

	it("removes the document viewer after deleting the conversation", () => {
		cy.createConversation();
		cy.uploadDocument();
		cy.contains("sample.pdf").should("be.visible");

		cy.contains("button", "New conversation").trigger("mouseover");
		cy.get('button[title="Delete conversation"]').click();
		cy.wait("@deleteConversation");

		cy.contains(/no document uploaded/i).should("be.visible");
	});
});
