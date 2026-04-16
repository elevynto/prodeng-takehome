import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, vi } from "vitest";
import * as api from "../../lib/api";
import type { Document } from "../../types";
import {
	DocumentProvider,
	MAX_DOCUMENTS,
	useDocumentContext,
} from "../DocumentContext";

function makeDoc(id: string, filename = `${id}.pdf`): Document {
	return {
		id,
		conversation_id: "c1",
		filename,
		page_count: 1,
		uploaded_at: "2026-04-16T00:00:00Z",
	};
}

function Harness() {
	const {
		documents,
		activeDocument,
		addDocument,
		removeDocument,
		setActiveDocument,
	} = useDocumentContext();
	return (
		<div>
			<ul aria-label="documents">
				{documents.map((d) => (
					<li key={d.id}>{d.filename}</li>
				))}
			</ul>
			<p data-testid="count">{documents.length}</p>
			<p data-testid="active">{activeDocument?.id ?? "none"}</p>
			<button
				type="button"
				onClick={() => addDocument(makeDoc(`doc-${documents.length + 1}`))}
			>
				Add document
			</button>
			<button type="button" onClick={() => setActiveDocument("doc-2")}>
				Activate doc-2
			</button>
			{documents.map((d) => (
				<button key={d.id} type="button" onClick={() => removeDocument(d.id)}>
					Remove {d.filename}
				</button>
			))}
		</div>
	);
}

beforeEach(() => {
	vi.spyOn(api, "fetchDocuments").mockResolvedValue([]);
	vi.spyOn(api, "deleteDocument").mockResolvedValue(undefined);
});

afterEach(() => {
	vi.restoreAllMocks();
});

test("addDocument appends and sets first as active", async () => {
	const user = userEvent.setup();
	render(
		<DocumentProvider conversationId="c1">
			<Harness />
		</DocumentProvider>,
	);
	// Initial fetch completes with []
	await screen.findByTestId("count");

	await user.click(screen.getByRole("button", { name: "Add document" }));

	expect(screen.getByTestId("count").textContent).toBe("1");
	expect(screen.getByTestId("active").textContent).toBe("doc-1");
});

test("addDocument silently ignores the 11th upload at the cap", async () => {
	const initial = Array.from({ length: MAX_DOCUMENTS }, (_, i) =>
		makeDoc(`seed-${i}`),
	);
	vi.mocked(api.fetchDocuments).mockResolvedValueOnce(initial);

	const user = userEvent.setup();
	render(
		<DocumentProvider conversationId="c1">
			<Harness />
		</DocumentProvider>,
	);

	await screen.findByText("seed-0.pdf");
	expect(screen.getByTestId("count").textContent).toBe(String(MAX_DOCUMENTS));

	await user.click(screen.getByRole("button", { name: "Add document" }));

	expect(screen.getByTestId("count").textContent).toBe(String(MAX_DOCUMENTS));
});

test("removeDocument calls the API and promotes the next doc to active", async () => {
	const seeded = [makeDoc("doc-1"), makeDoc("doc-2")];
	vi.mocked(api.fetchDocuments).mockResolvedValueOnce(seeded);

	const user = userEvent.setup();
	render(
		<DocumentProvider conversationId="c1">
			<Harness />
		</DocumentProvider>,
	);

	await screen.findByText("doc-1.pdf");
	expect(screen.getByTestId("active").textContent).toBe("doc-1");

	await act(async () => {
		await user.click(screen.getByRole("button", { name: "Remove doc-1.pdf" }));
	});

	expect(api.deleteDocument).toHaveBeenCalledWith("doc-1");
	expect(screen.getByTestId("count").textContent).toBe("1");
	expect(screen.getByTestId("active").textContent).toBe("doc-2");
});

test("removeDocument clears active only when the last doc is removed", async () => {
	const seeded = [makeDoc("doc-1")];
	vi.mocked(api.fetchDocuments).mockResolvedValueOnce(seeded);

	const user = userEvent.setup();
	render(
		<DocumentProvider conversationId="c1">
			<Harness />
		</DocumentProvider>,
	);

	await screen.findByText("doc-1.pdf");

	await act(async () => {
		await user.click(screen.getByRole("button", { name: "Remove doc-1.pdf" }));
	});

	expect(screen.getByTestId("count").textContent).toBe("0");
	expect(screen.getByTestId("active").textContent).toBe("none");
});

test("setActiveDocument switches the active doc", async () => {
	const seeded = [makeDoc("doc-1"), makeDoc("doc-2")];
	vi.mocked(api.fetchDocuments).mockResolvedValueOnce(seeded);

	const user = userEvent.setup();
	render(
		<DocumentProvider conversationId="c1">
			<Harness />
		</DocumentProvider>,
	);

	await screen.findByText("doc-2.pdf");
	expect(screen.getByTestId("active").textContent).toBe("doc-1");

	await user.click(screen.getByRole("button", { name: "Activate doc-2" }));

	expect(screen.getByTestId("active").textContent).toBe("doc-2");
});
