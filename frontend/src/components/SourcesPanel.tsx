import { ChevronDown, ChevronUp, TriangleAlert } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";
import type { Citation } from "../types";

interface SourcesPanelProps {
	citations: Citation[];
	onJumpToPage: (
		filename: string | null,
		page: number,
		anchor: string | null,
	) => void;
}

function renderSnippet(
	snippet: string,
	anchor: string | null | undefined,
): ReactNode {
	if (!anchor) return snippet;
	const idx = snippet.indexOf(anchor);
	if (idx === -1) return snippet;
	return (
		<Fragment>
			{snippet.slice(0, idx)}
			<mark className="rounded bg-amber-200 px-0.5 text-neutral-900">
				{anchor}
			</mark>
			{snippet.slice(idx + anchor.length)}
		</Fragment>
	);
}

export function SourcesPanel({ citations, onJumpToPage }: SourcesPanelProps) {
	const [expanded, setExpanded] = useState(false);

	if (citations.length === 0) {
		return (
			<div
				role="alert"
				className="mt-1.5 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
			>
				<TriangleAlert
					aria-hidden="true"
					className="mt-0.5 h-3.5 w-3.5 flex-shrink-0"
				/>
				<span>
					No document references found — verify this answer independently
				</span>
			</div>
		);
	}

	const label =
		citations.length === 1 ? "1 passage" : `${citations.length} passages`;

	return (
		<div className="mt-1.5">
			<button
				type="button"
				onClick={() => setExpanded((v) => !v)}
				aria-expanded={expanded}
				className="flex items-center gap-1 text-xs text-neutral-500 transition-colors hover:text-neutral-700"
			>
				{label}
				{expanded ? (
					<ChevronUp aria-hidden="true" className="h-3 w-3" />
				) : (
					<ChevronDown aria-hidden="true" className="h-3 w-3" />
				)}
			</button>

			{expanded && (
				<ul className="mt-2 space-y-2">
					{citations.map((c) => (
						<li
							key={`${c.filename ?? ""}-${c.page_number}-${c.reference}`}
							className="rounded-md border border-neutral-200 bg-white px-3 py-2"
						>
							<p className="flex flex-wrap items-baseline gap-x-2 text-[10px] uppercase tracking-wide text-neutral-600">
								<span>Page {c.page_number}</span>
								{c.filename && (
									<span
										className="truncate normal-case text-neutral-600"
										title={c.filename}
									>
										· {c.filename}
									</span>
								)}
							</p>
							<p className="mt-1 break-words rounded bg-neutral-100 px-2 py-1 font-mono text-xs leading-relaxed text-neutral-700">
								{renderSnippet(c.snippet, c.anchor)}
							</p>
							<button
								type="button"
								onClick={() =>
									onJumpToPage(
										c.filename ?? null,
										c.page_number,
										c.anchor ?? null,
									)
								}
								aria-label={
									c.filename
										? `View on page ${c.page_number} of ${c.filename} in the document viewer`
										: `View on page ${c.page_number} in the document viewer`
								}
								className="mt-1 text-xs text-blue-600 transition-colors hover:text-blue-800"
							>
								View on page {c.page_number}
								{c.filename ? ` in ${c.filename}` : ""} →
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
