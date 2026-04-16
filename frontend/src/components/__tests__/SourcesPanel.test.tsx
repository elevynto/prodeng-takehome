import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import type { Citation } from "../../types";
import { SourcesPanel } from "../SourcesPanel";

function makeCitation(page: number, snippet: string): Citation {
	return {
		reference: `page ${page}`,
		page_number: page,
		snippet,
	};
}

test("renders an alert when no sources are cited", () => {
	render(
		<SourcesPanel citations={[]} sources_cited={0} onJumpToPage={vi.fn()} />,
	);

	const alert = screen.getByRole("alert");
	expect(alert).toHaveTextContent(
		/No document references found — verify this answer independently/i,
	);
});

test("renders a plain count when sources exist but citations are missing (legacy rows)", () => {
	render(
		<SourcesPanel citations={[]} sources_cited={2} onJumpToPage={vi.fn()} />,
	);

	expect(screen.getByText("2 sources cited")).toBeInTheDocument();
	expect(screen.queryByRole("alert")).not.toBeInTheDocument();
	expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("starts collapsed with a toggle that names the source count", () => {
	const citations = [
		makeCitation(2, "Lease term five years."),
		makeCitation(7, "Indemnity clause text."),
	];
	render(
		<SourcesPanel
			citations={citations}
			sources_cited={2}
			onJumpToPage={vi.fn()}
		/>,
	);

	expect(
		screen.getByRole("button", { name: /2 sources cited/i }),
	).toBeInTheDocument();
	// Citation snippets are not visible before expansion.
	expect(screen.queryByText("Lease term five years.")).not.toBeInTheDocument();
});

test("clicking the toggle reveals the citation snippets", async () => {
	const user = userEvent.setup();
	const citations = [makeCitation(2, "Lease term five years.")];
	render(
		<SourcesPanel
			citations={citations}
			sources_cited={1}
			onJumpToPage={vi.fn()}
		/>,
	);

	const toggle = screen.getByRole("button", { name: /1 source cited/i });
	expect(toggle).toHaveAttribute("aria-expanded", "false");

	await user.click(toggle);

	expect(screen.getByText("Lease term five years.")).toBeInTheDocument();
	expect(toggle).toHaveAttribute("aria-expanded", "true");
});

test("clicking a View page button calls onJumpToPage with the page number", async () => {
	const user = userEvent.setup();
	const onJumpToPage = vi.fn();
	const citations = [
		makeCitation(2, "Lease term five years."),
		makeCitation(7, "Indemnity clause."),
	];
	render(
		<SourcesPanel
			citations={citations}
			sources_cited={2}
			onJumpToPage={onJumpToPage}
		/>,
	);

	await user.click(screen.getByRole("button", { name: /2 sources cited/i }));
	await user.click(
		screen.getByRole("button", {
			name: "Jump to page 7 in the document viewer",
		}),
	);

	expect(onJumpToPage).toHaveBeenCalledTimes(1);
	expect(onJumpToPage).toHaveBeenCalledWith(7);
});
