// "שוטף" (routine, 0.21.0): small, steady things — a course lesson, speed reading, homework, checking the account
// every two days. The owner asked for it as a section of the items, not a separate category: in every list
// these sit in their own "🔁 Routine" group. A repeating task counts as routine by itself.
export const isRoutine = (n) => n?.type === "task" && (!!n.routine || !!n.repeat);
export function splitRoutine(list) {
  const main = [], routine = [];
  for (const n of list) (isRoutine(n) ? routine : main).push(n);
  return { main, routine };
}
// "🔁 …", "שוטף: …", "routine: …" at the start of a capture.
const MARK = /^(?:🔁️?\s*|(?:שוטף|routine)\s*[:：-]\s*)/i;
export function routineOf(raw) {
  const s = String(raw ?? "").trim(), m = MARK.exec(s);
  return m && s.length > m[0].length ? { text: s.slice(m[0].length).trim(), routine: true } : { text: s, routine: false };
}
