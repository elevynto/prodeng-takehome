import { render, screen } from "@testing-library/react";
import { EmptyState } from "../EmptyState";

test("renders the call-to-action heading", () => {
	render(<EmptyState onUpload={vi.fn()} />);
	expect(
		screen.getByRole("heading", { name: "Upload a document to get started" }),
	).toBeInTheDocument();
});

test("renders the descriptive copy", () => {
	render(<EmptyState onUpload={vi.fn()} />);
	expect(
		screen.getByText(/leases, title reports, contracts/i),
	).toBeInTheDocument();
});
