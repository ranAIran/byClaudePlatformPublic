// R93 · notes for Claude. An item can be marked for Claude: written with "@קלוד", "לקלוד:" or "@claude" at the start,
// or switched on in the editor. Claude reads these first (life/tools/claude-agent.mjs). Pure, no DOM.
const MARK = /^\s*(?:@\s*(?:קלוד|claude)|לקלוד|ל-?claude|for\s+claude)\s*[:,\-–]?\s*/i;
export function markerOf(raw) {
  const s = String(raw ?? "");
  const m = MARK.exec(s);
  return m ? { forClaude: true, text: s.slice(m[0].length).trim() } : { forClaude: false, text: s.trim() };
}
// Open items marked for Claude, newest change first.
export const claudeInbox = (store) => store.all().map((n, i) => [n, i]).filter(([n]) => n.forClaude && !n.done && !n.system)
  .sort(([a, i], [b, j]) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : j - i)).map(([n]) => n); // same time: the later one first
