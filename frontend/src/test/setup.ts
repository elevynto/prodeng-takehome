import "@testing-library/jest-dom";

// jsdom does not implement ResizeObserver, which Radix UI ScrollArea requires.
globalThis.ResizeObserver = class ResizeObserver {
	observe() {}
	unobserve() {}
	disconnect() {}
};
