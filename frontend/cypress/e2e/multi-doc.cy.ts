describe("multi-document flows", () => {
	function uploadViaPaperclip(fileName: string) {
		cy.get('input[aria-label="Select PDF files"]').selectFile(
			{
				contents: Cypress.Buffer.from("%PDF-1.4 stub"),
				fileName,
				mimeType: "application/pdf",
			},
			{ force: true },
		);
		cy.wait("@uploadDocument");
	}

	it("uploads two PDFs and shows both in the input strip and viewer column", () => {
		cy.stubBackend();
		cy.visit("/");
		cy.injectAxe();
		cy.createConversation();

		cy.uploadDocument();
		uploadViaPaperclip("lease-b.pdf");

		// Strip × buttons are always mounted, one per doc.
		cy.get('[aria-label="Remove sample.pdf"]').should("exist");
		cy.get('[aria-label="Remove lease-b.pdf"]').should("exist");
		// Viewer column renders each filename as a button-card.
		cy.contains("button", "sample.pdf").should("exist");
		cy.contains("button", "lease-b.pdf").should("exist");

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

	it("removing a document via the input strip takes it out of both locations", () => {
		cy.stubBackend();
		cy.visit("/");
		cy.createConversation();

		cy.uploadDocument();
		uploadViaPaperclip("second.pdf");

		cy.get('[data-testid="chat-input-document-strip"]').within(() => {
			cy.get('[aria-label="Remove sample.pdf"]').click();
		});
		cy.wait("@deleteDocument");

		cy.get('[aria-label="Remove sample.pdf"]').should("not.exist");
		cy.contains("second.pdf").should("exist");
	});

	it("removing a document via the viewer column takes it out of both locations", () => {
		cy.stubBackend();
		cy.visit("/");
		cy.createConversation();

		cy.uploadDocument();
		uploadViaPaperclip("doc-via-viewer.pdf");

		cy.get('[data-testid="document-viewer-sidebar"]').within(() => {
			cy.contains("button", "doc-via-viewer.pdf").trigger("mouseover");
			cy.get('[aria-label="Remove doc-via-viewer.pdf"]').click({ force: true });
		});
		cy.wait("@deleteDocument");

		cy.get('[aria-label="Remove doc-via-viewer.pdf"]').should("not.exist");
	});

	it("clicking another card in the viewer switches the active document", () => {
		cy.stubBackend();
		cy.visit("/");
		cy.createConversation();

		cy.uploadDocument();
		uploadViaPaperclip("second.pdf");

		cy.contains("button", "second.pdf").click();

		cy.get('[data-testid="viewer-header-filename"]').should(
			"have.text",
			"second.pdf",
		);
	});

	it("uploading another document at the cap is blocked", () => {
		cy.stubBackend({ preseedDocsForNewConv: 20 });
		cy.visit("/");
		cy.createConversation();

		// At cap — try to upload another via the paperclip
		cy.get('input[aria-label="Select PDF files"]').selectFile(
			{
				contents: Cypress.Buffer.from("%PDF-1.4 stub"),
				fileName: "past-cap.pdf",
				mimeType: "application/pdf",
			},
			{ force: true },
		);

		// The upload POST must never have fired because ChatInput gates at cap.
		cy.get("@uploadDocument.all").should("have.length", 0);

		// Paperclip stays enabled per SPEC ("not disabled — still allows hover").
		cy.get('[aria-label="Attach PDF document"]').should("not.be.disabled");
	});

	it("asks a cross-document question and renders an answer referencing both files", () => {
		cy.stubBackend();
		cy.visit("/");
		cy.createConversation();

		cy.uploadDocument();
		uploadViaPaperclip("lease-b.pdf");

		cy.get('textarea[placeholder*="Ask a question"]').type(
			"Compare the two leases.{enter}",
		);
		cy.wait("@sendMessage");

		cy.contains(/according to lease-a\.pdf/i).should("be.visible");
		cy.contains(/lease-b\.pdf adds a two-year renewal/i).should("be.visible");
	});
});
