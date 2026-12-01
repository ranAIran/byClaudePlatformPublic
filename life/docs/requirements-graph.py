# Open requirements of Life Archipelago as a networkx-style graph, written as SVG (text drawn by the browser,
# so Hebrew is shaped correctly). Layout: networkx spring layout with fixed seed, groups pulled to their own area.
import math, sys, networkx as nx

S = {  # status: fill, stroke, legend
    "ask":   ("#fff3c4", "#c99a06", "מחכה לתשובות שלך"),
    "go":    ("#d9f7e3", "#1f8f4e", "מוגדר, מחכה ל\"סע\""),
    "new":   ("#ffe1dc", "#d1452f", "חדש (30.11–1.12)"),
    "later": ("#dde9ff", "#3b6fd4", "בהמשך / רעיון שמור"),
    "ops":   ("#ece9f2", "#6b6480", "תחזוקה ובדיקות"),
}
N = [  # id, label (Hebrew), status, size
    ("R65", "פעילות עם משך", "ask", 1.0),
    ("R72", "לוג זמנים: תכנון מול ביצוע", "ask", 1.0),
    ("R73", "סקצ'בוק: ציורים ופתקים", "ask", 1.0),
    ("R69", "מזג אוויר: ענן גשם", "ask", 1.0),
    ("R68", "פחות נקודות על איחור", "go", 1.0),
    ("R70", "מצב מיקוד (תצוגה מקדימה)", "go", 1.1),
    ("R78", "קטע \"לקלוד\"", "go", 1.1),
    ("R79", "מתי כל מכשיר סונכרן", "go", 0.9),
    ("R81", "הטלפון כמנהל", "go", 1.0),
    ("R82", "תצוגת השלכות", "go", 1.0),
    ("R83", "הודעת וואטסאפ מהאפליקציה", "go", 1.0),
    ("R84", "שעון מעורר חכם: זריחה, רטט, משימה", "ask", 1.1),
    ("R85", "רובע כסף: מגדל $ / ₪ / ש״ח", "ask", 1.0),
    ("R88", "סריקת דפי טיוטה לפריטים (+LLM)", "new", 1.2),
    ("R74", "פתקים לעיון מאוחר (מה-PC)", "new", 1.1),
    ("R75", "קטגוריות: לימודים, עסק", "new", 1.0),
    ("R76", "Claude כמנהל: הרשאות מדורגות", "new", 1.2),
    ("R77", "עיר גמישה: מרחקים וגשרים מפותלים", "new", 1.1),
    ("R9",  "טקסט מסריקות (OCR)", "later", 0.9),
    ("R80", "סנכרון תמונות מוצפן", "later", 0.9),
    ("R46", "חלונות זמן למטרות", "later", 0.8),
    ("R47", "חשוב / דחוף", "later", 0.9),
    ("R48", "מדף משאלות", "later", 0.8),
    ("IN",  "תיבת דואר REST", "later", 0.8),
    ("MCP", "שרת MCP (R23/R25)", "later", 0.8),
    ("PH",  "בדיקה בטלפון: תזכורות, שמירה, מסך שחור", "ops", 1.1),
    ("ENV", "סביבת ענן נפרדת + ביטול טוקן", "ops", 0.8),
    ("MAIN", "מיזוג ל-main", "ops", 0.8),
    ("LAT", "עדכון ענף latent", "ops", 0.7),
    ("MAIL", "אימייל בקומיט הראשון", "ops", 0.7),
]
E = [  # related requirements (undirected), with a short reason shown on hover
    ("R65", "R72", "משך"), ("R72", "R68", "זמן ביצוע"), ("R65", "R69", "פעילות בחוץ"),
    ("R70", "R47", "מה חשוב"), ("R70", "R68", "איחור"), ("R70", "R82", "מחיר"),
    ("R74", "R78", "פתקים"), ("R74", "R73", "פתקים"), ("R74", "R48", "מדפים"), ("R74", "IN", "קליטה מבחוץ"),
    ("R76", "R78", "Claude"), ("R76", "IN", "כתיבה מבחוץ"), ("R76", "R81", "ניהול"), ("R76", "MCP", "גישה"),
    ("R75", "R77", "בניין לכל קטגוריה"), ("R77", "R70", "מרחק = חשיבות"),
    ("R9", "R80", "תמונות"), ("R9", "R78", "Claude קורא"), ("R79", "PH", "אמינות"), ("R79", "R81", "מכשירים"),
    ("R83", "R82", "משימות עם מחיר"), ("R46", "R47", "מטרות"), ("R46", "R65", "חלון זמן"),
    ("R84", "R69", "בוקר: מזג אוויר"), ("R84", "R65", "תחילת היום"), ("R84", "PH", "בדיקה בטלפון"),
    ("R85", "R75", "בניינים חדשים"), ("R85", "R77", "מקום בעיר"),
    ("R88", "R9", "זיהוי טקסט"), ("R88", "R73", "כתב יד"), ("R88", "R74", "פתקים"), ("R88", "R78", "LLM / Claude"),
    ("ENV", "R76", "מפתחות"), ("MAIN", "LAT", "ענפים"), ("MAIL", "MAIN", "היסטוריה"),
]
G = nx.Graph()
for n, l, s, z in N: G.add_node(n, label=l, status=s, size=z)
for a, b, w in E: G.add_edge(a, b, why=w)
anchor = {"ask": (-1, 0.6), "go": (0.9, 0.4), "new": (0, -0.2), "later": (-0.6, -1), "ops": (1.1, -1)}
init = {n: (anchor[d["status"]][0] + 0.2 * math.cos(i), anchor[d["status"]][1] + 0.2 * math.sin(i)) for i, (n, d) in enumerate(G.nodes(data=True))}
L = G.copy(); L.add_node("ROOT")  # a hidden centre ties the separate groups together for the layout only
for comp in nx.connected_components(G): L.add_edge("ROOT", max(comp, key=G.degree))
pos = nx.kamada_kawai_layout(L); pos = nx.spring_layout(L, pos=pos, seed=7, k=0.62, iterations=150); pos.pop("ROOT")

W, H, PAD = 1500, 1050, 150
xs, ys = [p[0] for p in pos.values()], [p[1] for p in pos.values()]
sx = lambda x: PAD + (x - min(xs)) / (max(xs) - min(xs)) * (W - 2 * PAD)
sy = lambda y: PAD + 30 + (max(ys) - y) / (max(ys) - min(ys)) * (H - 2 * PAD - 60)
P = {n: [sx(x), sy(y)] for n, (x, y) in pos.items()}
# Push apart circles whose labels would collide (screen units), keeping them inside the page.
for _ in range(400):
    moved = False
    for a in P:
        for b in P:
            if a >= b: continue
            dx, dy = P[b][0] - P[a][0], P[b][1] - P[a][1]; d = math.hypot(dx, dy) or 0.01
            need = 175 if abs(dy) < 60 else 105
            if d < need:
                f = (need - d) / 2 / d; P[a][0] -= dx * f; P[a][1] -= dy * f; P[b][0] += dx * f; P[b][1] += dy * f; moved = True
    for n in P: P[n][0] = min(max(P[n][0], 110), W - 110); P[n][1] = min(max(P[n][1], 110), H - 60)
    if not moved: break
esc = lambda t: t.replace("&", "&amp;").replace("<", "&lt;").replace('"', "&quot;")

out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="Segoe UI, Arial, sans-serif">',
       '<style>.e{stroke:#9a93ab;stroke-width:1.6;opacity:.55}.n text{fill:#17141f;paint-order:stroke;stroke:#fbfaf7;stroke-width:4px;stroke-linejoin:round}.id{font-weight:800;font-size:13px}.lb{font-size:12.5px}.t{font-size:24px;font-weight:800;fill:#17141f}.s{font-size:13px;fill:#5c5668}</style>',
       f'<rect width="{W}" height="{H}" fill="#fbfaf7"/>',
       f'<text class="t" x="{W-30}" y="44" text-anchor="start" direction="rtl">Life Archipelago: דרישות פתוחות</text>',
       f'<text class="s" x="{W-30}" y="68" text-anchor="start" direction="rtl">1.12.2026 · קו = קשר בין דרישות · עיגול גדול = משפיע יותר</text>']
for a, b, d in G.edges(data=True):
    (x1, y1), (x2, y2) = P[a], P[b]
    out.append(f'<line class="e" x1="{x1:.0f}" y1="{y1:.0f}" x2="{x2:.0f}" y2="{y2:.0f}"><title>{esc(d["why"])}</title></line>')
for n, d in G.nodes(data=True):
    x, y = P[n]; f, s, _ = S[d["status"]]; r = 15 + 5 * G.degree(n) ** 0.7 * d["size"]
    out.append(f'<g class="n"><circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.0f}" fill="{f}" stroke="{s}" stroke-width="2.4"/>'
               f'<text class="id" x="{x:.0f}" y="{y+4:.0f}" text-anchor="middle" direction="ltr">{esc(n)}</text>'
               f'<text class="lb" x="{x:.0f}" y="{y+r+16:.0f}" text-anchor="middle" direction="rtl">{esc(d["label"])}</text></g>')
lx, ly = 40, H - 36 - 22 * (len(S) - 1)
out.append(f'<rect x="{lx-14}" y="{ly-24}" width="240" height="{22*len(S)+18}" rx="10" fill="#fff" stroke="#ddd8e6"/>')
for i, (k, (f, s, t)) in enumerate(S.items()):
    out.append(f'<circle cx="{lx+200}" cy="{ly+22*i-4}" r="7" fill="{f}" stroke="{s}" stroke-width="2"/><text class="s" x="{lx+186}" y="{ly+22*i}" text-anchor="start" direction="rtl">{t}</text>')
out.append("</svg>")
open(sys.argv[1], "w").write("\n".join(out))
print("nodes", G.number_of_nodes(), "edges", G.number_of_edges())
