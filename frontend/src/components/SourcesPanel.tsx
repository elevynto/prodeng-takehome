import { ChevronDown, ChevronUp, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { Citation } from "../types";

interface SourcesPanelProps {
	citations: Citation[];
	sources_cited: number;
	onJumpToPage: (page: number) => void;
}

export function SourcesPanel({
	citations,
	sources_cited,
	onJumpToPage,
}: SourcesPanelProps) {
	const [expanded, setExpanded] = useState(false);

	if (sources_cited === 0) {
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

	const label = `${sources_cited} source${sources_cited !== 1 ? "s" : ""} cited`;

	if (citations.length === 0) {
		return <p className="mt-1.5 text-xs text-neutral-400">{label}</p>;
	}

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
							key={`${c.page_number}-${c.reference}`}
							className="rounded-md border border-neutral-200 bg-white px-3 py-2"
						>
							<p className="text-[10px] uppercase tracking-wide text-neutral-400">
								Page {c.page_number}
							</p>
							<p className="mt-1 truncate rounded bg-neutral-100 px-2 py-1 font-mono text-xs text-neutral-700">
								{c.snippet}
							</p>
							<button
								type="button"
								onClick={() => onJumpToPage(c.page_number)}
								aria-label={`Jump to page ${c.page_number} in the document viewer`}
								className="mt-1 text-xs text-blue-600 transition-colors hover:text-blue-800"
							>
								View page {c.page_number} →
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
