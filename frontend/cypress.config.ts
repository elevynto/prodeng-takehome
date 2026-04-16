export default {
	e2e: {
		baseUrl: process.env.CYPRESS_BASE_URL ?? "http://frontend:5173",
		specPattern: "cypress/e2e/**/*.cy.ts",
		supportFile: "cypress/support/e2e.ts",
		fixturesFolder: "cypress/fixtures",
		video: false,
		screenshotOnRunFailure: false,
	},
};
