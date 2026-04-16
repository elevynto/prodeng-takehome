import {
	ChevronLeft,
	ChevronRight,
	FileText,
	Loader2,
	Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Document as PDFDocument, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import { useDocumentContext } from "../contexts/DocumentContext";
import { getDocumentUrl } from "../lib/api";
import { Button } from "./ui/button";
import { ScrollArea } from "./ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
	"pdfjs-dist/build/pdf.worker.min.mjs",
	import.meta.url,
).toString();

const MIN_WIDTH = 280;
const MAX_WIDTH = 900;
const DEFAULT_WIDTH = 560;
const COLUMN_WIDTH = 160;

interface DocumentViewerProps {
	jumpToPage?: number | null;
	onJumpToPageConsumed?: () => void;
}

export function DocumentViewer({
	jumpToPage,
	onJumpToPageConsumed,
}: DocumentViewerProps = {}) {
	const { documents, activeDocument, setActiveDocument, removeDocument } =
		useDocumentContext();
	const [numPages, setNumPages] = useState<number>(0);
	const [currentPage, setCurrentPage] = useState(1);
	const [pdfLoading, setPdfLoading] = useState(true);
	const [pdfError, setPdfError] = useState<string | null>(null);
	const [width, setWidth] = useState(DEFAULT_WIDTH);
	const [dragging, setDragging] = useState(false);
	const [hoveredId, setHoveredId] = useState<string | null>(null);
	const containerRef = useRef<HTMLDivElement>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the id is the trigger — resetting page state on document switch is the whole point
	useEffect(() => {
		setCurrentPage(1);
		setPdfLoading(true);
		setPdfError(null);
	}, [activeDocument?.id]);

	useEffect(() => {
		if (jumpToPage && jumpToPage >= 1 && jumpToPage <= numPages) {
			setCurrentPage(jumpToPage);
			onJumpToPageConsumed?.();
		}
	}, [jumpToPage, numPages, onJumpToPageConsumed]);

	const handleMouseDown = useCallback(
		(e: React.MouseEvent) => {
			e.preventDefault();
			setDragging(true);

			const startX = e.clientX;
			const startWidth = width;

			const handleMouseMove = (moveEvent: MouseEvent) => {
				const delta = startX - moveEvent.clientX;
				const newWidth = Math.min(
					MAX_WIDTH,
					Math.max(MIN_WIDTH, startWidth + delta),
				);
				setWidth(newWidth);
			};

			const handleMouseUp = () => {
				setDragging(false);
				window.removeEventListener("mousemove", handleMouseMove);
				window.removeEventListener("mouseup", handleMouseUp);
			};

			window.addEventListener("mousemove", handleMouseMove);
			window.addEventListener("mouseup", handleMouseUp);
		},
		[width],
	);

	if (documents.length === 0 || activeDocument === null) {
		return (
			<div
				style={{ width }}
				className="flex h-full flex-shrink-0 flex-col items-center justify-center border-l border-neutral-200 bg-neutral-50"
			>
				<FileText className="mb-3 h-10 w-10 text-neutral-300" />
				<p className="text-sm text-neutral-400">No document uploaded</p>
			</div>
		);
	}

	// Canvas takes the full panel width minus the column (when shown) and the
	// 32px of horizontal padding (px-4 each side).
	const pdfPageWidth = width - COLUMN_WIDTH - 32;
	const pdfUrl = getDocumentUrl(activeDocument.id);

	return (
		<div
			ref={containerRef}
			style={{ width }}
			className="relative flex h-full flex-shrink-0 flex-col border-l border-neutral-200 bg-white"
		>
			{/* Resize handle */}
			<div
				className={`absolute top-0 left-0 z-10 h-full w-1.5 cursor-col-resize transition-colors hover:bg-neutral-300 ${
					dragging ? "bg-neutral-400" : ""
				}`}
				onMouseDown={handleMouseDown}
			/>

			{/* Header */}
			<div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3">
				<div className="min-w-0">
					<p
						data-testid="viewer-header-filename"
						className="truncate text-sm font-medium text-neutral-800"
					>
						{activeDocument.filename}
					</p>
					<p className="text-xs text-neutral-400">
						{activeDocument.page_count} page
						{activeDocument.page_count !== 1 ? "s" : ""}
					</p>
				</div>
			</div>

			{/* Body: PDF canvas + document list column */}
			<div className="flex flex-1 min-h-0">
				<div className="flex-1 overflow-y-auto p-4">
					{pdfError && (
						<div className="rounded-lg bg-red-50 p-3 text-sm text-red-600">
							{pdfError}
						</div>
					)}

					<PDFDocument
						file={pdfUrl}
						onLoadSuccess={({ numPages: pages }) => {
							setNumPages(pages);
							setPdfLoading(false);
							setPdfError(null);
						}}
						onLoadError={(error) => {
							setPdfError(`Failed to load PDF: ${error.message}`);
							setPdfLoading(false);
						}}
						loading={
							<div className="flex items-center justify-center py-12">
								<Loader2 className="h-6 w-6 animate-spin text-neutral-400" />
							</div>
						}
					>
						{!pdfLoading && !pdfError && (
							<Page
								pageNumber={currentPage}
								width={Math.max(pdfPageWidth, 0)}
								loading={
									<div className="flex items-center justify-center py-12">
										<Loader2 className="h-5 w-5 animate-spin text-neutral-300" />
									</div>
								}
							/>
						)}
					</PDFDocument>
				</div>

				<div
					data-testid="document-viewer-sidebar"
					className="flex flex-shrink-0 flex-col border-l border-neutral-100"
					style={{ width: COLUMN_WIDTH }}
				>
					<ScrollArea className="flex-1">
						<div className="py-2 pl-2 pr-3">
							{documents.map((doc) => (
								<Tooltip key={doc.id}>
									<TooltipTrigger asChild>
										<button
											type="button"
											className={`group flex w-full items-center rounded-lg px-3 py-2.5 text-left transition-colors ${
												activeDocument.id === doc.id
													? "bg-neutral-100"
													: "hover:bg-neutral-50"
											}`}
											onClick={() => setActiveDocument(doc.id)}
											onMouseEnter={() => setHoveredId(doc.id)}
											onMouseLeave={() => setHoveredId(null)}
										>
											<div className="min-w-0 flex-1 overflow-hidden">
												<p className="truncate text-sm font-medium text-neutral-800">
													{doc.filename}
												</p>
												<p className="mt-0.5 text-xs text-neutral-400">PDF</p>
											</div>

											<div className="ml-2 w-6 flex-shrink-0">
												{hoveredId === doc.id && (
													<Tooltip>
														<TooltipTrigger asChild>
															<button
																type="button"
																className="rounded p-1 text-neutral-400 hover:bg-neutral-200 hover:text-red-500"
																onClick={(e) => {
																	e.stopPropagation();
																	void removeDocument(doc.id);
																}}
																aria-label={`Remove ${doc.filename}`}
															>
																<Trash2 className="h-3.5 w-3.5" />
															</button>
														</TooltipTrigger>
														<TooltipContent>Remove file</TooltipContent>
													</Tooltip>
												)}
											</div>
										</button>
									</TooltipTrigger>
									<TooltipContent>{doc.filename}</TooltipContent>
								</Tooltip>
							))}
						</div>
					</ScrollArea>
				</div>
			</div>

			{/* Page navigation */}
			{numPages > 0 && (
				<div className="flex items-center justify-center gap-3 border-t border-neutral-100 px-4 py-2.5">
					<Button
						variant="ghost"
						size="icon"
						aria-label="Previous page"
						className="h-7 w-7"
						disabled={currentPage <= 1}
						onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
					>
						<ChevronLeft className="h-4 w-4" />
					</Button>
					<span className="text-xs text-neutral-500">
						Page {currentPage} of {numPages}
					</span>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Next page"
						className="h-7 w-7"
						disabled={currentPage >= numPages}
						onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
					>
						<ChevronRight className="h-4 w-4" />
					</Button>
				</div>
			)}
		</div>
	);
}
