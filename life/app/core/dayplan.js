// R94 · where I am and today's focus. A week template of time blocks (each block: hours, a name and the
// districts it is about); a once-a-day override ("change for today" / "day off"); place and energy now.
// Pure logic: the app draws the focus (2D cards, 3D labels, background tint) from focusNow().
import { isoDate } from "./capture.js";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const PLACES = ["home", "work", "road", "other"];
export const ENERGY = ["alert", "ok", "tired"];

const block = (b) => b && typeof b === "object" && TIME.test(b.from) && TIME.test(b.to) && b.from < b.to
  && Array.isArray(b.districts) && b.districts.every((d) => typeof d === "string")
  && (b.label === undefined || typeof b.label === "string") && (b.key === undefined || typeof b.key === "string") && (b.dull === undefined || typeof b.dull === "boolean");
const blocks = (v) => Array.isArray(v) && v.every(block) && [...v].sort((a, b) => a.from.localeCompare(b.from)).every((b, i, s) => i === 0 || s[i - 1].to <= b.from);
export const validPlan = (v) => !!v && typeof v === "object" && !!v.days && [0, 1, 2, 3, 4, 5, 6].every((d) => blocks(v.days[d] || []));
export const validToday = (v) => v === null || (!!v && typeof v === "object" && /^\d{4}-\d{2}-\d{2}$/.test(v.date) && (v.off === true || blocks(v.blocks)));

const weekday = () => [{ key: "work", from: "08:30", to: "17:00", districts: ["work"], dull: true }, { key: "evening", from: "17:00", to: "22:00", districts: ["family", "health", "studies"] }];
// Israeli week: Sunday–Thursday work, Friday half a day of errands then rest, Saturday family and rest.
export const DEFAULT_PLAN = { days: {
  0: weekday(), 1: weekday(), 2: weekday(), 3: weekday(), 4: weekday(),
  5: [{ key: "errands", from: "08:00", to: "13:00", districts: ["paperwork", "money", "shopping"] }, { key: "rest", from: "13:00", to: "22:00", districts: ["health", "family", "home"] }],
  6: [{ key: "family", from: "09:00", to: "22:00", districts: ["family", "health", "home"] }],
} };

const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
/** The blocks that hold for that date: today's override if there is one, else the week template. */
export function planFor(plan, today, date = new Date()) {
  if (today && today.date === isoDate(date)) return today.off ? [] : [...today.blocks];
  return [...((plan?.days || DEFAULT_PLAN.days)[date.getDay()] || [])].sort((a, b) => a.from.localeCompare(b.from));
}
/** The focus right now: the current block and its districts (none in a "dull" block, a day off, or between blocks). */
export function focusNow(plan, today, date = new Date()) {
  const list = planFor(plan, today, date), t = hhmm(date);
  const block = list.find((b) => b.from <= t && t < b.to) || null;
  const off = !!(today && today.date === isoDate(date) && today.off);
  const districts = block && !block.dull ? [...block.districts] : [];
  const mins = (s) => +s.slice(0, 2) * 60 + +s.slice(3);
  const span = list.length ? { from: list[0].from, to: list.at(-1).to } : null;
  const at = span ? Math.min(1, Math.max(0, (mins(t) - mins(span.from)) / Math.max(1, mins(span.to) - mins(span.from)))) : null;
  return { blocks: list, block, districts, off, span, at, now: t };
}
/** A guess for place and energy from the profile and the clock; the owner's own choice wins while it is fresh (4 h). */
export function suggestHere(profile, date = new Date(), saved = null) {
  if (saved && saved.at && date - Date.parse(saved.at) < 4 * 36e5 && PLACES.includes(saved.place) && ENERGY.includes(saved.energy)) return { place: saved.place, energy: saved.energy, guessed: false };
  const t = hhmm(date), d = date.getDay(), inR = (r) => r.days.includes(d) && r.from <= t && t < r.to;
  const ww = profile?.workWeek;
  const place = ww && inR(ww) ? "work" : "home";
  const energy = (profile?.lowTimes || []).some(inR) ? "tired" : (profile?.focusTimes || []).some(inR) ? "alert" : t < "12:00" ? "alert" : t >= "20:00" ? "tired" : "ok";
  return { place, energy, guessed: true };
}
/** Today's list for the energy you have: tired → small things first, alert → big things first (due date stays first). */
export function byEnergy(list, energy) {
  if (energy !== "tired" && energy !== "alert") return list;
  const s = energy === "tired" ? 1 : -1;
  return [...list].sort((a, b) => a.due.localeCompare(b.due) || s * ((a.effort || 1) - (b.effort || 1)) || a.title.localeCompare(b.title));
}
/** The morning card shows once a day, from 05:00, until answered. */
export const morningDue = (answered, date = new Date()) => date.getHours() >= 5 && answered !== isoDate(date);
