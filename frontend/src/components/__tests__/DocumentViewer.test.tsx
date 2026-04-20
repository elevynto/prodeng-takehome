import { TooltipProvider } from "@radix-ui/react-tooltip";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useEffect } from "react";
import { afterEach, beforeEach, vi } from "vitest";
import { DocumentProvider } from "../../contexts/DocumentContext";
import * as api from "../../lib/api";
import type { Document } from "../../types";
import { DocumentViewer } from "../DocumentViewer";

// react-pdf pulls in pdfjs which cannot run under jsdom; stub the surface the
// viewer uses so DOM assertions on the sidebar column are all we exercise.
const pdfMockState = vi.hoisted(() => ({ simulateError: false }));

vi.mock("react-pdf", () => ({
	// The callback fires on a deferred macrotask — after both this component's
	// effects AND the viewer's own "activeDocument?.id" reset effect commit,
	// so setPdfError isn't overwritten by the reset in the same batch.
	Document: ({
		children,
		onLoadSuccess,
		onLoadError,
	}: {
		children?: ReactNode;
		onLoadSuccess?: (args: { numPages: number }) => void;
		onLoadError?: (error: Error) => void;
	}) => {
		useEffect(() => {
			const t = setTimeout(() => {
				if (pdfMockState.simulateError) {
					onLoadError?.(new Error("corrupt pdf"));
				} else {
					onLoadSuccess?.({ numPages: 5 });
				}
			}, 0);
			return () => clearTimeout(t);
		}, [onLoadSuccess, onLoadError]);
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

function renderViewer(
	seededDocs: Document[],
	props: { jumpToPage?: number | null; onJumpToPageConsumed?: () => void } = {},
) {
	vi.mocked(api.fetchDocuments).mockResolvedValueOnce(seededDocs);
	return render(
		<TooltipProvider>
			<DocumentProvider conversationId="c1">
				<DocumentViewer {...props} />
			</DocumentProvider>
		</TooltipProvider>,
	);
}

beforeEach(() => {
	pdfMockState.simulateError = false;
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

	expect(screen.getByTestId("viewer-header-filename")).toHaveTextContent(
		"lease-b.pdf",
	);
});

test("hovering a card exposes the remove button which deletes the document", async () => {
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

test("jumpToPage prop navigates the viewer to that page and calls onJumpToPageConsumed", async () => {
	const onJumpToPageConsumed = vi.fn();
	vi.mocked(api.fetchDocuments).mockResolvedValueOnce([
		makeDoc("d1", "lease.pdf"),
	]);
	const { rerender } = render(
		<TooltipProvider>
			<DocumentProvider conversationId="c1">
				<DocumentViewer
					jumpToPage={null}
					onJumpToPageConsumed={onJumpToPageConsumed}
				/>
			</DocumentProvider>
		</TooltipProvider>,
	);

	// Wait for the document to load so numPages is populated.
	await screen.findByText("Page 1 of 5");

	rerender(
		<TooltipProvider>
			<DocumentProvider conversationId="c1">
				<DocumentViewer
					jumpToPage={3}
					onJumpToPageConsumed={onJumpToPageConsumed}
				/>
			</DocumentProvider>
		</TooltipProvider>,
	);

	await waitFor(() => {
		expect(screen.getByText("Page 3 of 5")).toBeInTheDocument();
	});
	expect(onJumpToPageConsumed).toHaveBeenCalledTimes(1);
});

test("document sidebar wraps each card in a listitem", async () => {
	renderViewer([makeDoc("d1", "lease-a.pdf"), makeDoc("d2", "lease-b.pdf")]);
	await screen.findByRole("button", { name: /lease-a\.pdf/i });

	const items = screen.getAllByRole("listitem");
	expect(items).toHaveLength(2);
});

test("the resize handle exposes a keyboard-accessible separator", async () => {
	renderViewer([makeDoc("d1", "lease.pdf")]);
	await screen.findByRole("button", { name: /lease\.pdf/i });

	const handle = screen.getByRole("separator");
	expect(handle).toHaveAttribute("aria-orientation", "vertical");
	expect(handle).toHaveAttribute("tabindex", "0");

	// ArrowLeft grows the panel (matches the drag direction); the min/max
	// clamp prevents runaway values, and the aria-valuenow attribute reflects
	// the current width so screen readers can announce it.
	const initial = Number(handle.getAttribute("aria-valuenow"));
	fireEvent.keyDown(handle, { key: "ArrowLeft" });
	const grown = Number(handle.getAttribute("aria-valuenow"));
	expect(grown).toBeGreaterThan(initial);

	fireEvent.keyDown(handle, { key: "ArrowRight" });
	const shrunk = Number(handle.getAttribute("aria-valuenow"));
	expect(shrunk).toBeLessThan(grown);
});

test("renders the error banner when the PDF fails to load", async () => {
	pdfMockState.simulateError = true;
	renderViewer([makeDoc("d1", "corrupt.pdf")]);

	const banner = await screen.findByText(/Failed to load PDF: corrupt pdf/i);
	expect(banner).toBeVisible();
});

test("jumpToPage out of range is ignored and does not call onJumpToPageConsumed", async () => {
	const onJumpToPageConsumed = vi.fn();
	vi.mocked(api.fetchDocuments).mockResolvedValueOnce([
		makeDoc("d1", "lease.pdf"),
	]);
	const { rerender } = render(
		<TooltipProvider>
			<DocumentProvider conversationId="c1">
				<DocumentViewer
					jumpToPage={null}
					onJumpToPageConsumed={onJumpToPageConsumed}
				/>
			</DocumentProvider>
		</TooltipProvider>,
	);

	await screen.findByText("Page 1 of 5");

	rerender(
		<TooltipProvider>
			<DocumentProvider conversationId="c1">
				<DocumentViewer
					jumpToPage={999}
					onJumpToPageConsumed={onJumpToPageConsumed}
				/>
			</DocumentProvider>
		</TooltipProvider>,
	);

	// Footer stays on page 1; the range guard prevents both the page change
	// and the consumer callback.
	expect(screen.getByText("Page 1 of 5")).toBeInTheDocument();
	expect(onJumpToPageConsumed).not.toHaveBeenCalled();
});
