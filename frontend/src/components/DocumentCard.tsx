import { FileText, X } from "lucide-react";
import type { Document } from "../types";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

interface DocumentCardProps {
	document: Document;
	onRemove: () => void;
}

export function DocumentCard({ document, onRemove }: DocumentCardProps) {
	return (
		<div className="group flex items-center gap-2 rounded-md border border-neutral-200 bg-white px-2 py-1.5 transition-colors hover:bg-neutral-50">
			<Tooltip>
				<TooltipTrigger asChild>
					<div className="flex min-w-0 items-center gap-2">
						<FileText className="h-4 w-4 flex-shrink-0 text-neutral-500" />
						<div className="flex min-w-0 flex-col">
							<span className="truncate text-xs font-medium text-neutral-800">
								{document.filename}
							</span>
							<span className="text-[10px] uppercase tracking-wide text-neutral-400">
								PDF
							</span>
						</div>
					</div>
				</TooltipTrigger>
				<TooltipContent>{document.filename}</TooltipContent>
			</Tooltip>

			<Tooltip>
				<TooltipTrigger asChild>
					<button
						type="button"
						onClick={onRemove}
						aria-label={`Remove ${document.filename}`}
						className="flex-shrink-0 rounded p-1 text-neutral-400 transition-colors hover:bg-red-50 hover:text-red-500 group-hover:text-neutral-500"
					>
						<X className="h-3.5 w-3.5" />
					</button>
				</TooltipTrigger>
				<TooltipContent>Remove file</TooltipContent>
			</Tooltip>
		</div>
	);
}
