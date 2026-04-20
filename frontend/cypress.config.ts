export default {
	e2e: {
		baseUrl: process.env.CYPRESS_BASE_URL ?? "http://frontend:5173",
		specPattern: "cypress/e2e/**/*.cy.ts",
		supportFile: "cypress/support/e2e.ts",
		fixturesFolder: "cypress/fixtures",
		video: false,
		screenshotOnRunFailure: false,
		setupNodeEvents(on: Cypress.PluginEvents) {
			on("task", {
				// Let specs shove axe-core violation details into the terminal
				// so failing a11y assertions tell us exactly which rule + node.
				logA11yViolations(violations: unknown) {
					// biome-ignore lint/suspicious/noConsole: deliberate test-runner diagnostic
					console.log(
						"\n── axe violations ──\n",
						JSON.stringify(violations, null, 2),
					);
					return null;
				},
			});
		},
	},
};
