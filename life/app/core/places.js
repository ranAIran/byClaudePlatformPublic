// Suggests where a capture belongs: an island or a room. Keyword scoring, English and Hebrew.
// Rooms rank above their island when they match, so "fridge" goes to the kitchen, not just Home.

export const PLACE_WORDS = {
  paperwork: { en: ["passport", "bill", "tax", "taxes", "insurance", "renew", "license", "licence", "form", "bank", "invoice", "receipt", "visa", "id", "fine", "pension", "mortgage", "contract", "warranty", "electricity", "arnona"], he: ["דרכון", "חשבון", "חשבונית", "מס", "מיסים", "ביטוח", "רישיון", "טופס", "בנק", "קבלה", "ויזה", "תעודת", "קנס", "פנסיה", "משכנתא", "חוזה", "אחריות", "חשמל", "ארנונה", "לחדש", "ביטוח לאומי"] },
  health: { en: ["gym", "workout", "run", "running", "doctor", "dentist", "sleep", "yoga", "walk", "swim", "legs", "pills", "vitamins", "clinic", "checkup", "physio"], he: ["כושר", "אימון", "ריצה", "רופא", "רופאה", "רופא שיניים", "שינה", "יוגה", "הליכה", "שחייה", "כדורים", "ויטמינים", "קופת חולים", "בדיקה", "פיזיותרפיה"] },
  family: { en: ["mom", "mother", "dad", "father", "grandma", "grandpa", "kids", "son", "daughter", "birthday", "wife", "husband", "sister", "brother", "parents", "family", "anniversary"], he: ["אמא", "אבא", "סבתא", "סבא", "ילדים", "הבן", "הבת", "יום הולדת", "אשתי", "בעלי", "אחות", "אח", "הורים", "משפחה", "יום נישואין"] },
  work: { en: ["meeting", "project", "client", "report", "deadline", "boss", "team", "presentation", "office hours", "colleague", "standup", "review", "salary"], he: ["פגישה", "פרויקט", "לקוח", "דוח", "דדליין", "מנהל", "צוות", "מצגת", "עמית", "משכורת", "עבודה"] },
  shopping: { en: ["buy", "shop", "shopping", "consumption", "groceries", "supermarket", "store", "mall", "order", "milk", "eggs", "bread", "pharmacy"], he: ["לקנות", "קניות", "קנייה", "צרכנות", "סופר", "סופרמרקט", "סופר פארם", "חנות", "קניון", "להזמין", "חלב", "ביצים", "לחם", "בית מרקחת", "רשימת קניות"] },
  kitchen: { en: ["fridge", "dishwasher", "cook", "oven", "kitchen", "recipe", "coffee", "microwave"], he: ["מקרר", "מדיח", "לבשל", "תנור", "מטבח", "מתכון", "קפה", "מיקרוגל"] },
  living: { en: ["tv", "sofa", "couch", "lamp", "living room", "plants", "netflix", "router"], he: ["טלוויזיה", "ספה", "מנורה", "סלון", "עציצים", "צמחים", "ראוטר"] },
  bedroom: { en: ["bed", "sheets", "closet", "wardrobe", "bedroom", "mattress", "pillow"], he: ["מיטה", "סדינים", "ארון", "חדר שינה", "מזרן", "כרית"] },
  office: { en: ["laptop", "printer", "desk", "backup", "computer", "monitor", "wifi", "wi-fi"], he: ["מחשב", "מדפסת", "שולחן עבודה", "גיבוי", "מסך"] },
  money: { en: ["money", "salary", "pay", "payment", "refund", "credit", "credit card", "savings", "save", "invest", "loan", "transfer", "budget", "cash", "debt"], he: ["כסף", "משכורת", "תשלום", "לשלם", "החזר", "זיכוי", "אשראי", "כרטיס אשראי", "חיסכון", "לחסוך", "השקעה", "הלוואה", "העברה", "להעביר", "תקציב", "מזומן", "חוב", "ישראכרט", "הוראת קבע"] },
  studies: { en: ["study", "studies", "homework", "exam", "test", "course", "lecture", "class", "assignment", "lesson", "learn", "reading", "university", "degree"], he: ["לימודים", "ללמוד", "שיעורי בית", "מבחן", "בחינה", "קורס", "הרצאה", "שיעור", "מטלה", "להגיש", "הגשה", "קריאה", "אוניברסיטה", "תואר", "סמינריון", "מחברת"] },
  garden: { en: ["garden", "gardening", "lawn", "mow", "grass", "hedge", "prune", "pruning", "weeds", "weeding", "water the plants", "sprinkler", "compost", "seedlings", "yard", "branches"], he: ["גינה", "בגינה", "גינון", "דשא", "לכסח", "כיסוח", "גזם", "לגזום", "גיזום", "עשבים", "עשבייה", "השקיה", "להשקות", "ממטרה", "טפטפות", "קומפוסט", "שתילים", "חצר", "ענפים", "גדר חיה"] },
  home: { en: ["repair", "clean", "plumber", "electrician", "rent", "paint", "laundry", "washing machine", "home", "house"], he: ["תיקון", "לנקות", "אינסטלטור", "חשמלאי", "שכירות", "צבע", "כביסה", "מכונת כביסה", "בית"] },
};
const ORDER = ["money", "studies", "paperwork", "shopping", "health", "family", "work", "kitchen", "living", "bedroom", "office", "garden", "home"];
const WEIGHT = { bill: 2, passport: 2, tax: 2, insurance: 2, "חשבון": 2, "דרכון": 2, "ביטוח": 2, buy: 2, supermarket: 2, "לקנות": 2, "סופר": 2, "סופר פארם": 2, "קניות": 2 };

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const HE_PREFIXES = "ובלמהשכ";
// A Hebrew word matches as itself or with one attached prefix letter (לסבתא, בבנק, והחשבון);
// a phrase ("יום הולדת") matches as contained text. Plain containment would let "אח" match "אחריות".
function heMatch(words, t, w) {
  if (w.includes(" ")) return t.includes(w);
  return words.some((x) => x === w || (x.length === w.length + 1 && HE_PREFIXES.includes(x[0]) && x.slice(1) === w) || (x.length === w.length + 2 && HE_PREFIXES.includes(x[0]) && HE_PREFIXES.includes(x[1]) && x.slice(2) === w));
}

// R98 · the raw match scores (only places whose words appear), used for confident filing and bag groups.
export function placeScores(text) {
  const t = String(text || "").toLowerCase();
  const words = t.split(/[\s.,!?;:()"'״׳-]+/).filter(Boolean);
  const scores = {};
  for (const id of ORDER) {
    const { en, he } = PLACE_WORDS[id];
    let s = 0;
    for (const w of en) if (new RegExp(`(^|[^a-z])${esc(w)}(s)?([^a-z]|$)`).test(t)) s += WEIGHT[w] || 1;
    for (const w of he) if (heMatch(words, t, w)) s += WEIGHT[w] || 1;
    if (s) scores[id] = s;
  }
  return scores;
}
// R98 · a place we are sure enough of to file an item there at once: the only match, or twice the next one.
export function confidentPlace(text) {
  const r = Object.entries(placeScores(text)).sort((a, b) => b[1] - a[1]);
  if (!r.length) return null;
  return r.length === 1 || r[0][1] >= 2 * r[1][1] ? r[0][0] : null;
}

export function suggestPlaces(text) {
  const t = String(text || "").toLowerCase();
  const words = t.split(/[\s.,!?;:()"'״׳-]+/).filter(Boolean);
  const scores = {};
  for (const id of ORDER) {
    const { en, he } = PLACE_WORDS[id];
    let s = 0;
    for (const w of en) if (new RegExp(`(^|[^a-z])${esc(w)}(s)?([^a-z]|$)`).test(t)) s += WEIGHT[w] || 1;
    for (const w of he) if (heMatch(words, t, w)) s += WEIGHT[w] || 1;
    if (s) scores[id] = s;
  }
  const ranked = Object.keys(scores).sort((a, b) => scores[b] - scores[a] || ORDER.indexOf(a) - ORDER.indexOf(b));
  for (const id of ["home", "paperwork", "work", "health", "family"]) if (!ranked.includes(id)) ranked.push(id);
  return ranked;
}
