// R105 · the "Now" card: one next step instead of a list. Open tasks with a date (late first, then
// today, then this week) are scored by lateness, a goal they serve, the district in focus now (R94),
// and how much energy the owner has (tired → small things first). "Later" hides one for a few hours.
import { isoDate } from "./capture.js";
import { goalsOfTask } from "./goals.js";

const MIN = { 1: 15, 2: 30, 3: 60 };
const dayNum = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d) / 864e5; }; // calendar days, never local→UTC shifts

export function nowList(store, now = new Date(), { focus = [], energy = "", later = {} } = {}) {
  const today = isoDate(now), t0 = dayNum(today);
  const islandOf = (id) => store.path(id)[0] || null;
  return store.all()
    .filter((n) => n.type === "task" && !n.done && (n.due ? dayNum(n.due) - t0 <= 7 : n.urgent || n.important) && !(later[n.id] && later[n.id] > now.getTime()))
    .map((n) => {
      const days = n.due ? dayNum(n.due) - t0 : null, effort = n.effort || 1, goals = goalsOfTask(store, n.id), district = islandOf(n.id);
      // R47: ⚡ urgent without a date counts as today and goes first; ★ important comes next.
      let score = days == null ? (n.urgent ? 80 : 35) : days < 0 ? 100 + Math.min(30, -days * 5) : days === 0 ? 80 : 40 - days * 4;
      score += n.urgent ? 30 : 0;
      score += n.important ? 15 : 0;
      if (n.time && days === 0) score += 5;
      if (goals.length) score += 15 + (goals.some((g) => g.goal?.stakes === "hard") ? 25 : 0);
      if (district && focus.includes(district)) score += 20;
      if (energy === "tired") score += effort === 1 ? 12 : effort === 3 ? -12 : 0;
      if (energy === "alert") score += effort === 3 ? 10 : 0;
      return { id: n.id, title: n.title, score, district, minutes: MIN[effort] || 15,
        why: { late: days < 0 ? -days : 0, today: days === 0, inDays: days > 0 ? days : 0, undated: days == null, urgent: !!n.urgent, important: !!n.important, time: n.time || "", goal: goals[0]?.title || "", hard: goals.some((g) => g.goal?.stakes === "hard") } };
    })
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
}

// "Later" keeps one away for 3 hours; old entries are dropped.
export function snooze(later, id, now = Date.now(), hours = 3) {
  const out = Object.fromEntries(Object.entries(later || {}).filter(([, t]) => t > now));
  out[id] = now + hours * 36e5; return out;
}
