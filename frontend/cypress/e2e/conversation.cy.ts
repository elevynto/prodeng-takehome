describe("conversation happy path", () => {
	beforeEach(() => {
		cy.stubBackend();
		cy.visit("/");
		cy.injectAxe();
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

		// Hover lives on the <li> — trigger the mouseover there so React's
		// synthetic onMouseEnter fires on the listitem and reveals the delete
		// button.
		cy.contains("li", "New conversation").trigger("mouseover");
		cy.get('button[title="Delete conversation"]').click();
		cy.wait("@deleteConversation");

		cy.contains("li", "New conversation").should("not.exist");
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

		// Run the WCAG 2.0/2.1 A+AA rule set against the fully-populated page.
		// Anything serious or critical should block the spec — minor or
		// moderate issues are logged but don't fail.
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

	it("removes the document viewer after deleting the conversation", () => {
		cy.createConversation();
		cy.uploadDocument();
		cy.contains("sample.pdf").should("be.visible");

		cy.contains("li", "New conversation").trigger("mouseover");
		cy.get('button[title="Delete conversation"]').click();
		cy.wait("@deleteConversation");

		cy.contains(/no document uploaded/i).should("be.visible");
	});
});
