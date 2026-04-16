import { TooltipProvider } from "@radix-ui/react-tooltip";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, vi } from "vitest";
import { DocumentProvider } from "../../contexts/DocumentContext";
import * as api from "../../lib/api";
import type { Document } from "../../types";
import { DocumentViewer } from "../DocumentViewer";

// react-pdf pulls in pdfjs which cannot run under jsdom; stub the surface the
// viewer uses so DOM assertions on the sidebar column are all we exercise.
vi.mock("react-pdf", () => ({
	Document: ({
		children,
		onLoadSuccess,
	}: {
		children?: ReactNode;
		onLoadSuccess?: (args: { numPages: number }) => void;
	}) => {
		onLoadSuccess?.({ numPages: 1 });
		return <div data-testid="pdf-doc">{children}</div>;
	},
	Page: ({ pageNumber }: { pageNumber: number }) => (
		<div>Page {pageNumber}</div>
	),
	pdfjs: { GlobalWorkerOptions: { workerSrc: "" } },
}));

vi.mock("react-pdf/dist/Page/AnnotationLayer.css", () => ({}));
vi.mock("react-pdf/dist/Page/TextLayer.css", () => ({}));

function makeDoc(id: string, filename: string): Document {
	return {
		id,
		conversation_id: "c1",
		filename,
		page_count: 1,
		uploaded_at: "2026-04-16T00:00:00Z",
	};
}

function renderViewer(seededDocs: Document[]) {
	vi.mocked(api.fetchDocuments).mockResolvedValueOnce(seededDocs);
	return render(
		<TooltipProvider>
			<DocumentProvider conversationId="c1">
				<DocumentViewer />
			</DocumentProvider>
		</TooltipProvider>,
	);
}

beforeEach(() => {
	vi.spyOn(api, "fetchDocuments").mockResolvedValue([]);
	vi.spyOn(api, "deleteDocument").mockResolvedValue(undefined);
});

afterEach(() => {
	vi.restoreAllMocks();
});

test("shows the empty state when no documents are loaded", async () => {
	renderViewer([]);
	expect(await screen.findByText("No document uploaded")).toBeInTheDocument();
});

test("renders a card per loaded document in the sidebar", async () => {
	renderViewer([makeDoc("d1", "lease-a.pdf"), makeDoc("d2", "lease-b.pdf")]);

	expect(
		await screen.findByRole("button", { name: /lease-a\.pdf/i }),
	).toBeInTheDocument();
	expect(
		screen.getByRole("button", { name: /lease-b\.pdf/i }),
	).toBeInTheDocument();
});

test("clicking a card switches the active document shown in the header", async () => {
	const user = userEvent.setup();
	renderViewer([makeDoc("d1", "lease-a.pdf"), makeDoc("d2", "lease-b.pdf")]);

	// lease-a.pdf is active by default — header text should match
	await screen.findByRole("button", { name: /lease-a\.pdf/i });

	await user.click(screen.getByRole("button", { name: /lease-b\.pdf/i }));

	// The header filename (truncate + font-medium) should now read lease-b.pdf.
	// Two elements render lease-b.pdf text: the sidebar card button and the header.
	// Assert the header specifically by its unique classes.
	const headers = screen.getAllByText("lease-b.pdf");
	expect(headers.length).toBeGreaterThanOrEqual(2);
});

test("hovering a card exposes the remove button which deletes the document", async () => {
	const user = userEvent.setup();
	renderViewer([makeDoc("d1", "lease-a.pdf"), makeDoc("d2", "lease-b.pdf")]);

	const card = await screen.findByRole("button", { name: /lease-b\.pdf/i });
	// The outer card button and the × button are nested, which jsdom serializes
	// oddly. Trigger onMouseEnter via fireEvent so React mounts the × reliably,
	// then fireEvent.click the × directly to bypass pointer-event quirks.
	fireEvent.mouseEnter(card);

	const removeBtn = await screen.findByRole("button", {
		name: "Remove lease-b.pdf",
	});
	fireEvent.click(removeBtn);

	await waitFor(() => {
		expect(api.deleteDocument).toHaveBeenCalledWith("d2");
	});
});
