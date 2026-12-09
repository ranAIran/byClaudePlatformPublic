// 0.20.0 · owner: "a sub-task can't be marked done in the edit screen". Ticking a step in the editor is kept on save.
import { describe, it, expect } from "vitest";
import { createStore, memoryBackend } from "../app/core/store.js";
import { applyEdit } from "../app/core/edit.js";

describe("R33 steps can be ticked in the editor", () => {
  const make = () => { const s = createStore(memoryBackend()); const id = s.add({ type: "task", title: "Tax return", parent: "paperwork", steps: [{ title: "Find the form", done: false }, { title: "Fill it", done: false }] }); return { s, id }; };
  it("a step ticked in the editor is saved as done", () => {
    const { s, id } = make();
    expect(applyEdit(s, id, { steps: [{ from: 0, title: "Find the form", done: true }, { from: 1, title: "Fill it", done: false }] }).ok).toBe(true);
    expect(s.get(id).steps.map((x) => x.done)).toEqual([true, false]);
  });
  it("a step un-ticked in the editor is saved as open", () => {
    const { s, id } = make();
    applyEdit(s, id, { steps: [{ from: 0, title: "Find the form", done: true }, { from: 1, title: "Fill it" }] });
    applyEdit(s, id, { steps: [{ from: 0, title: "Find the form", done: false }, { from: 1, title: "Fill it" }] });
    expect(s.get(id).steps[0].done).toBe(false);
  });
  it("a form without the done field keeps what was there", () => {
    const { s, id } = make();
    applyEdit(s, id, { steps: [{ from: 0, title: "Find the form", done: true }, { from: 1, title: "Fill it" }] });
    applyEdit(s, id, { steps: [{ from: 0, title: "Find the form, the 2026 one" }, { from: 1, title: "Fill it" }] });
    expect(s.get(id).steps[0]).toMatchObject({ title: "Find the form, the 2026 one", done: true });
  });
});
