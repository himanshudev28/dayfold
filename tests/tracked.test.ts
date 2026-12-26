import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createStore, useTracked } from "../src/lib/tracked";

describe("useTracked", () => {
  // A part of the page that hydrates late must match the server's HTML, even
  // though the saved planner has already replaced the starting one (React #418).
  it("renders the starting value on the server snapshot, whatever the store holds now", () => {
    const store = createStore({ name: "demo" });
    store.set({ name: "saved" });
    const View = () => createElement("p", null, useTracked(store).name);
    expect(store.get().name).toBe("saved");
    expect(renderToString(createElement(View))).toBe("<p>demo</p>");
  });
});
