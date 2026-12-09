// 0.21.0 · "שוטף" (routine): small steady tasks (a course lesson, speed reading, homework, check the account every two days).
// Owner: put it as a sub-section of the items. A repeating task, or one marked routine, goes into the "🔁 Routine" group.
import { describe, it, expect } from "vitest";
import { isRoutine, splitRoutine } from "../app/core/routine.js";
import { createStore, memoryBackend } from "../app/core/store.js";
import { applyEdit } from "../app/core/edit.js";

describe("routine", () => {
  it("a repeating task or a marked one is routine; notes and plain tasks are not", () => {
    expect(isRoutine({ type: "task", repeat: { every: 2, unit: "day" } })).toBe(true);
    expect(isRoutine({ type: "task", routine: true })).toBe(true);
    expect(isRoutine({ type: "task" })).toBe(false);
    expect(isRoutine({ type: "note", routine: true })).toBe(false);
  });
  it("splitRoutine keeps the order inside each group", () => {
    const L = [{ id: 1, type: "task" }, { id: 2, type: "task", routine: true }, { id: 3, type: "note" }, { id: 4, type: "task", repeat: "x" }];
    expect(splitRoutine(L)).toEqual({ main: [L[0], L[2]], routine: [L[1], L[3]] });
  });
  it("the editor sets and clears it; a capture marked 🔁 or שוטף: is routine", () => {
    const s = createStore(memoryBackend()); const id = s.capture("קריאה מהירה 20 דקות");
    applyEdit(s, id, { routine: true }); expect(s.get(id)).toMatchObject({ type: "task", routine: true });
    applyEdit(s, id, { routine: false }); expect(s.get(id).routine).toBeFalsy();
    expect(s.get(s.capture("🔁 לימוד קורס"))).toMatchObject({ type: "task", routine: true, title: "לימוד קורס" });
    expect(s.get(s.capture("שוטף: תרגילי בית"))).toMatchObject({ type: "task", routine: true, title: "תרגילי בית" });
  });
});
