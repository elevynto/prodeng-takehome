describe("edge cases", () => {
	beforeEach(() => {
		cy.stubBackend();
		cy.visit("/");
		cy.injectAxe();
	});

	it("shows a visible error banner when the message send fails", () => {
		cy.createConversation();
		cy.uploadDocument();

		// Override the default sendMessage stub with a 500 so ensureOk() throws
		// inside api.sendMessage, which propagates to use-messages' catch block
		// and surfaces through ChatWindow's error banner.
		cy.intercept("POST", "/api/conversations/*/messages", {
			statusCode: 500,
			body: "backend unavailable",
		}).as("sendMessageFail");

		cy.get('textarea[placeholder*="Ask a question"]').type(
			"What does page 1 say?{enter}",
		);
		cy.wait("@sendMessageFail");

		cy.contains(/API error 500/i).should("be.visible");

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
});
