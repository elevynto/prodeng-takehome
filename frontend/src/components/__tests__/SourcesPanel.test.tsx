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

test("renders an alert when no citations are present", () => {
	render(<SourcesPanel citations={[]} onJumpToPage={vi.fn()} />);

	const alert = screen.getByRole("alert");
	expect(alert).toHaveTextContent(
		/No document references found — verify this answer independently/i,
	);
});

test("starts collapsed with a toggle that names the citation count", () => {
	const citations = [
		makeCitation(2, "Lease term five years."),
		makeCitation(7, "Indemnity clause text."),
	];
	render(<SourcesPanel citations={citations} onJumpToPage={vi.fn()} />);

	expect(
		screen.getByRole("button", { name: /2 sources cited/i }),
	).toBeInTheDocument();
	// Citation snippets are not visible before expansion.
	expect(screen.queryByText("Lease term five years.")).not.toBeInTheDocument();
});

test("clicking the toggle reveals the citation snippets", async () => {
	const user = userEvent.setup();
	const citations = [makeCitation(2, "Lease term five years.")];
	render(<SourcesPanel citations={citations} onJumpToPage={vi.fn()} />);

	const toggle = screen.getByRole("button", { name: /1 source cited/i });
	expect(toggle).toHaveAttribute("aria-expanded", "false");

	await user.click(toggle);

	expect(screen.getByText("Lease term five years.")).toBeInTheDocument();
	expect(toggle).toHaveAttribute("aria-expanded", "true");
});

test("wraps the anchor phrase in a mark element when present in the snippet", async () => {
	// The backend guarantees `anchor` is the exact-casing substring from the
	// document, so a case-sensitive indexOf finds it inside `snippet`.
	const user = userEvent.setup();
	const citations: Citation[] = [
		{
			reference: "page 2",
			page_number: 2,
			snippet:
				"Preamble text before the relevant clause. Right of way over the access road to Victoria Park Road.",
			anchor: "Right of way over the access road",
		},
	];
	render(<SourcesPanel citations={citations} onJumpToPage={vi.fn()} />);

	await user.click(screen.getByRole("button", { name: /1 source cited/i }));

	const highlighted = screen.getByText("Right of way over the access road");
	expect(highlighted.tagName).toBe("MARK");
});

test("renders the snippet as plain text when no anchor is provided", async () => {
	const user = userEvent.setup();
	const citations = [makeCitation(2, "Lease term five years.")];
	render(<SourcesPanel citations={citations} onJumpToPage={vi.fn()} />);

	await user.click(screen.getByRole("button", { name: /1 source cited/i }));

	// No <mark> appears when citation has no anchor — anything else would
	// imply we fabricated a highlight target.
	expect(document.querySelector("mark")).toBeNull();
});

test("clicking a View page button calls onJumpToPage with null filename/anchor when absent", async () => {
	const user = userEvent.setup();
	const onJumpToPage = vi.fn();
	const citations = [
		makeCitation(2, "Lease term five years."),
		makeCitation(7, "Indemnity clause."),
	];
	render(<SourcesPanel citations={citations} onJumpToPage={onJumpToPage} />);

	await user.click(screen.getByRole("button", { name: /2 sources cited/i }));
	await user.click(
		screen.getByRole("button", {
			name: "Jump to page 7 in the document viewer",
		}),
	);

	expect(onJumpToPage).toHaveBeenCalledTimes(1);
	expect(onJumpToPage).toHaveBeenCalledWith(null, 7, null);
});

test("shows filename next to page and passes it through on jump", async () => {
	const user = userEvent.setup();
	const onJumpToPage = vi.fn();
	const citations: Citation[] = [
		{
			reference: "page 1",
			page_number: 1,
			snippet: "Title Report LN782451",
			anchor: "Title Report LN782451",
			filename: "title-report.pdf",
		},
		{
			reference: "page 1",
			page_number: 1,
			snippet: "Mortgage Deed 1988",
			anchor: "Mortgage Deed 1988",
			filename: "mortgage-deed.pdf",
		},
	];
	render(<SourcesPanel citations={citations} onJumpToPage={onJumpToPage} />);

	await user.click(screen.getByRole("button", { name: /2 sources cited/i }));

	// Filename is rendered alongside the page label so users can tell the two
	// citations apart at a glance.
	expect(screen.getByText("· title-report.pdf")).toBeInTheDocument();
	expect(screen.getByText("· mortgage-deed.pdf")).toBeInTheDocument();

	await user.click(
		screen.getByRole("button", {
			name: "Jump to page 1 of mortgage-deed.pdf in the document viewer",
		}),
	);

	expect(onJumpToPage).toHaveBeenCalledTimes(1);
	expect(onJumpToPage).toHaveBeenCalledWith(
		"mortgage-deed.pdf",
		1,
		"Mortgage Deed 1988",
	);
});
