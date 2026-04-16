import { render, screen } from "@testing-library/react";

test("renders a heading into the document", () => {
	render(<h1>Hello</h1>);
	expect(screen.getByRole("heading", { name: "Hello" })).toBeInTheDocument();
});
