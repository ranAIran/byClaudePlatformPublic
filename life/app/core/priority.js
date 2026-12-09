// R47 (first part) · one-tap importance. ⚡ (or "!!") marks an item urgent, ★ marks it important.
// The capture screen adds these marks from its two toggles; they are read here and removed from the title.
const URGENT = /^(⚡️?|!!)$/, IMPORTANT = /^(★|⭐️?)$/;
export function prioOf(raw) {
  const words = String(raw ?? "").trim().split(/\s+/);
  let urgent = false, important = false;
  const take = (w) => { if (URGENT.test(w)) return (urgent = true); if (IMPORTANT.test(w)) return (important = true); return false; };
  while (words.length > 1 && take(words[0])) words.shift();
  while (words.length > 1 && take(words[words.length - 1])) words.pop();
  return { text: words.join(" "), urgent, important };
}
