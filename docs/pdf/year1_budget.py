#!/usr/bin/env python3
"""Self-contained generator for the OG/KREW India partner briefing PDF.
No dependencies. Run:  python3 docs/pdf/partner_briefing.py  ->  docs/partner-briefing.pdf"""
import os
import zlib, struct

# ---- Helvetica / Helvetica-Bold AFM widths (em/1000) for ASCII 32..126 ----
HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584]
HELB = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584]
DEF_W = 556  # fallback width for non-ASCII glyphs

def char_width(ch, bold):
    o = ord(ch)
    table = HELB if bold else HELV
    if 32 <= o <= 126:
        return table[o-32]
    # common WinAnsi punctuation widths
    specials = {0x2013:556,0x2014:1000,0x2018:222,0x2019:222,0x201c:333,0x201d:333,0x2022:350,0x2192:584,0x2713:556}
    return specials.get(o, DEF_W)

def run_width(text, bold, size):
    return sum(char_width(c, bold) for c in text) * size / 1000.0

# ---- WinAnsi (cp1252) encoding for byte output ----
def enc(text):
    out = bytearray()
    for ch in text:
        try:
            b = ch.encode('cp1252')
        except UnicodeEncodeError:
            b = b'?'
        for byte in b:
            if byte in (0x28, 0x29, 0x5c):  # ( ) \
                out.append(0x5c)
            out.append(byte)
    return bytes(out)

# ---- Page geometry (A4) ----
PW, PH = 595.28, 841.89
ML, MR, MT, MB = 54, 54, 58, 56
CW = PW - ML - MR
ACCENT = (0.70, 0.33, 0.12)
GRAY   = (0.40, 0.40, 0.40)
DARK   = (0.10, 0.10, 0.10)
BOXBG  = (0.98, 0.96, 0.94)
BOXBD  = (0.90, 0.76, 0.65)
RULE   = (0.90, 0.76, 0.65)

# ---- Inline markup: **bold** within a string -> list of (text,bold) runs ----
def runs_from(text):
    parts = text.split("**")
    runs = []
    for i, p in enumerate(parts):
        if p:
            runs.append((p, i % 2 == 1))
    return runs or [("", False)]

def wrap_runs(runs, size, maxw):
    """Greedy word-wrap a list of (text,bold) runs. Returns list of lines."""
    lines, cur, curw = [], [], 0.0
    space_w = lambda b: char_width(" ", b) * size / 1000.0
    for text, bold in runs:
        tokens = text.split(" ")
        for j, tok in enumerate(tokens):
            lead = " " if j > 0 else ""
            piece = lead + tok
            if piece == "":
                continue
            w = run_width(piece, bold, size)
            if cur and curw + w > maxw:
                lines.append(cur)
                cur, curw = [], 0.0
                piece = tok
                w = run_width(piece, bold, size)
            cur.append((piece, bold))
            curw += w
    if cur:
        lines.append(cur)
    return lines or [[("", False)]]

# ---- Content stream builder ----
class Page:
    def __init__(self):
        self.ops = []
    def text_line(self, x, y, line_runs, size, color):
        self.ops.append("BT")
        self.ops.append(f"1 0 0 1 {x:.2f} {y:.2f} Tm")
        cr, cg, cb = color
        self.ops.append(f"{cr:.3f} {cg:.3f} {cb:.3f} rg")
        curbold = None
        for txt, bold in line_runs:
            if bold != curbold:
                self.ops.append(f"/{'F2' if bold else 'F1'} {size:.2f} Tf")
                curbold = bold
            self.ops.append(f"({enc(txt).decode('latin-1')}) Tj")
        self.ops.append("ET")
    def rect(self, x, y, w, h, fill=None, stroke=None, lw=0.7):
        if fill:
            self.ops.append(f"{fill[0]:.3f} {fill[1]:.3f} {fill[2]:.3f} rg")
            self.ops.append(f"{x:.2f} {y:.2f} {w:.2f} {h:.2f} re f")
        if stroke:
            self.ops.append(f"{stroke[0]:.3f} {stroke[1]:.3f} {stroke[2]:.3f} RG")
            self.ops.append(f"{lw} w")
            self.ops.append(f"{x:.2f} {y:.2f} {w:.2f} {h:.2f} re S")
    def line(self, x1, y1, x2, y2, color, lw=1):
        self.ops.append(f"{color[0]:.3f} {color[1]:.3f} {color[2]:.3f} RG")
        self.ops.append(f"{lw} w")
        self.ops.append(f"{x1:.2f} {y1:.2f} m {x2:.2f} {y2:.2f} l S")
    def stream(self):
        return "\n".join(self.ops).encode('latin-1')

# ---- Layout engine ----
class Doc:
    def __init__(self):
        self.pages = [Page()]
        self.y = PH - MT
    def page(self):
        return self.pages[-1]
    def newpage(self):
        self.pages.append(Page())
        self.y = PH - MT
    def space(self, h):
        self.y -= h
    def ensure(self, h):
        if self.y - h < MB:
            self.newpage()
    def para(self, text, size=10.5, color=DARK, lh=1.42, gap=5, indent=0, bullet=None, maxw=None):
        mw = (maxw if maxw else CW) - indent
        x = ML + indent
        runs = runs_from(text)
        lines = wrap_runs(runs, size, mw - (14 if bullet else 0))
        lh_pts = size * lh
        for i, ln in enumerate(lines):
            self.ensure(lh_pts)
            yy = self.y - size
            if bullet and i == 0:
                self.page().text_line(x, yy, [(bullet, False)], size, color)
            bx = x + (14 if bullet else 0)
            self.page().text_line(bx, yy, ln, size, color)
            self.y -= lh_pts
        self.y -= gap
    def heading(self, text, size, color, gap_before, gap_after, rule=False):
        self.space(gap_before)
        self.ensure(size * 1.4 + (8 if rule else 0))
        yy = self.y - size
        self.page().text_line(ML, yy, runs_from(text), size, color)
        self.y -= size * 1.25
        if rule:
            self.y -= 2
            self.page().line(ML, self.y, PW - MR, self.y, RULE, 1.4)
            self.y -= 6
        self.y -= gap_after
    def box(self, lines, size=10, color=DARK, pad=10):
        # measure
        wrapped = []
        mw = CW - 2*pad
        total = pad*2
        lh = size * 1.4
        for t in lines:
            wl = wrap_runs(runs_from(t), size, mw)
            wrapped.append(wl)
            total += len(wl) * lh
        self.ensure(total)
        top = self.y
        bottom = self.y - total
        self.page().rect(ML, bottom, CW, total, fill=BOXBG, stroke=BOXBD, lw=0.8)
        self.y -= pad
        for wl in wrapped:
            for ln in wl:
                yy = self.y - size
                self.page().text_line(ML + pad, yy, ln, size, color)
                self.y -= lh
        self.y -= pad
    def tag(self, text):
        size = 8.5
        w = run_width(text, True, size) + 16
        self.ensure(16)
        top = self.y
        self.page().rect(ML, top - 13, w, 15, fill=(0.99,0.94,0.90), stroke=None)
        self.page().text_line(ML + 8, top - 10, [(text, True)], size, ACCENT)
        self.y -= 20



# ================= PDF assembly =================
def build_pdf(doc, path):
    objs = []
    def add(data):
        objs.append(data); return len(objs)
    font1 = ("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
    font2 = ("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")
    # reserve ids: 1=catalog,2=pages,3=font1,4=font2, then per page content+page
    catalog_id = 1; pages_id = 2; f1_id = 3; f2_id = 4
    objects = {f1_id: font1.encode(), f2_id: font2.encode()}
    page_ids = []
    next_id = 5
    for pg in doc.pages:
        raw = pg.stream()
        comp = zlib.compress(raw)
        cid = next_id; next_id += 1
        objects[cid] = (f"<< /Length {len(comp)} /Filter /FlateDecode >>\nstream\n").encode() + comp + b"\nendstream"
        pid = next_id; next_id += 1
        objects[pid] = (f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 {PW:.2f} {PH:.2f}] "
                        f"/Resources << /Font << /F1 {f1_id} 0 R /F2 {f2_id} 0 R >> >> /Contents {cid} 0 R >>").encode()
        page_ids.append(pid)
    kids = " ".join(f"{p} 0 R" for p in page_ids)
    objects[pages_id] = (f"<< /Type /Pages /Count {len(page_ids)} /Kids [{kids}] >>").encode()
    objects[catalog_id] = (f"<< /Type /Catalog /Pages {pages_id} 0 R >>").encode()

    max_id = max(objects)
    out = bytearray(b"%PDF-1.5\n%\xe2\xe3\xcf\xd3\n")
    offsets = {}
    for i in range(1, max_id + 1):
        if i not in objects:
            continue
        offsets[i] = len(out)
        out += f"{i} 0 obj\n".encode() + objects[i] + b"\nendobj\n"
    xref_pos = len(out)
    out += f"xref\n0 {max_id+1}\n".encode()
    out += b"0000000000 65535 f \n"
    for i in range(1, max_id + 1):
        if i in offsets:
            out += f"{offsets[i]:010d} 00000 n \n".encode()
        else:
            out += b"0000000000 65535 f \n"
    out += (f"trailer\n<< /Size {max_id+1} /Root {catalog_id} 0 R >>\nstartxref\n{xref_pos}\n%%EOF").encode()
    open(path, "wb").write(out)

# ================= CONTENT =================

D = Doc()
COL_LEAN_R = PW - MR - 100
COL_REAL_R = PW - MR

def row(label, value, size=10.5, color=DARK, bold_val=True, indent=0):
    D.ensure(size * 1.5)
    yy = D.y - size
    D.page().text_line(ML + indent, yy, runs_from(label), size, color)
    vw = run_width(value, bold_val, size)
    D.page().text_line(PW - MR - vw, yy, [(value, bold_val)], size, color)
    D.y -= size * 1.5

def row3(label, lean, real, size=10, color=DARK, bold=True, indent=0):
    D.ensure(size * 1.5)
    yy = D.y - size
    D.page().text_line(ML + indent, yy, runs_from(label), size, color)
    lw = run_width(lean, bold, size); D.page().text_line(COL_LEAN_R - lw, yy, [(lean, bold)], size, color)
    rw = run_width(real, bold, size); D.page().text_line(COL_REAL_R - rw, yy, [(real, bold)], size, color)
    D.y -= size * 1.5

def hdr3(c1, c2):
    D.ensure(13)
    yy = D.y - 9
    w1 = run_width(c1, True, 9); D.page().text_line(COL_LEAN_R - w1, yy, [(c1, True)], 9, GRAY)
    w2 = run_width(c2, True, 9); D.page().text_line(COL_REAL_R - w2, yy, [(c2, True)], 9, GRAY)
    D.y -= 13

def rule_line(gb=2, ga=4):
    D.y -= gb
    D.page().line(ML, D.y, PW - MR, D.y, RULE, 0.8)
    D.y -= ga

D.tag("FOUNDER  ·  YEAR-1 BUDGET")
D.heading("OG / KREW — Year-1 Cost Budget (India)", 16, ACCENT, 2, 2)
D.para("Compliance + infrastructure, with startup credits & discounts. Two columns: **Lean** = best case (all credits, minimal trademark, light CA); **Realistic** = full 2-class trademark + real CA/audit + insurance + business email. Approx 2026 INR (Rs.); ~Rs.83 = $1. Not legal/tax advice — confirm with a CA/CS.", 9, GRAY, gap=6)

D.heading("1.  First-year one-time", 12, ACCENT, 2, 3, rule=True)
hdr3("Lean", "Realistic")
row3("Company incorporation (Pvt Ltd)", "Rs.12,000", "Rs.12,000")
row3("Trademark (1 class  ->  2 classes)", "Rs.17,000", "Rs.34,000")
row3("Lawyer policies / agreements", "Rs.15,000", "Rs.15,000")
row3("DLT registration + SMS header", "Rs.5,900", "Rs.5,900")
row3("Shops & Estab. + Professional Tax", "Rs.2,000", "Rs.2,000")
row3("Google Play (one-time)", "Rs.2,100", "Rs.2,100")
row3("GST + DPIIT Startup + Udyam", "Rs.0", "Rs.0")
rule_line()
row3("ONE-TIME SUBTOTAL", "Rs.54,000", "Rs.71,000", color=ACCENT)

D.heading("2.  Monthly recurring", 12, ACCENT, 6, 3, rule=True)
hdr3("Lean", "Realistic")
D.para("**Infrastructure**", 9.5, DARK, gap=1)
row3("Hosting + DB (Founders Hub credits)", "Rs.0", "Rs.0")
row3("SMS OTP (MSG91, at go-live)", "Rs.1,000", "Rs.1,000")
row3("Maps + Push + Monitoring", "Rs.0", "Rs.0")
row3("Image storage (R2) + Email (SES)", "Rs.400", "Rs.400")
row3("Apple + domain (amortized)", "Rs.785", "Rs.785")
row3("Business email (Workspace)", "Rs.0", "Rs.200")
row3("Infrastructure / month", "Rs.2,200", "Rs.2,400", color=ACCENT)
D.para("**Compliance**", 9.5, DARK, gap=1)
row3("CA / accounting + statutory audit", "Rs.2,000", "Rs.3,500")
row3("FSSAI renewal (amortized)", "Rs.625", "Rs.625")
row3("Insurance - delivery/liability (amortized)", "Rs.0", "Rs.1,500")
row3("Compliance / month", "Rs.2,600", "Rs.5,600", color=ACCENT)
rule_line()
row3("TOTAL MONTHLY RECURRING", "Rs.4,800", "Rs.8,000", color=ACCENT)

D.heading("3.  Year-1 headline", 12, ACCENT, 6, 3, rule=True)
hdr3("Lean", "Realistic")
row3("First-year one-time", "Rs.54,000", "Rs.71,000", color=ACCENT)
row3("Monthly recurring", "Rs.4,800", "Rs.8,000", color=ACCENT)
row3("FIRST-YEAR ALL-IN  (one-time + 12 mo)", "Rs.1,11,600", "Rs.1,67,000", color=ACCENT)
D.para("(~$1,345 lean  ·  ~$2,010 realistic). After year 1 the one-time drops off -> steady state ~Rs.4,800-8,000/month.", 9, GRAY, gap=4)

D.heading("4.  Variable costs (per order — NOT in the totals above)", 12, ACCENT, 6, 4, rule=True)
D.para("These scale with orders and are largely recovered through the delivery fee + restaurant commission. They sit in unit economics, like cost of goods — not fixed runway.", 9.5, DARK, gap=4)
D.box([
 "**Payment gateway:**  ~2.5% of ONLINE GMV   (Rs.0 on cash orders; recovered via commission)",
 "**3PL delivery (Pidge / Borzo), Delhi NCR:**  Rs.40 - 80 per delivery",
 "**Own-fleet driver payout:**  Rs.30 - 50 per delivery",
 "**Net delivery subsidy:**  Rs.10 - 30 per delivered order  (3PL cost minus the flat Rs.39 delivery fee)",
 "**3PL onboarding:**  Rs.0 setup + Rs.5,000 - 25,000 prepaid wallet float (one-time working capital)",
])
D.para("**Watch the subsidy:** the app charges a flat Rs.39 delivery fee; a 3PL delivery costs Rs.50-70, so each delivery order can lose Rs.10-30 until delivery pricing is made distance-based (a known go-live gap). For the FNF cash pilot you simply pay your 1-2 pilot drivers directly; the 3PL contract only matters at real launch.", 9.5, DARK, gap=4)
D.para("Figures are planning estimates (June 2026), not legal/tax advice. Get exact quotes from a CA, an insurer, and Pidge/Borzo before locking budgets.", 8.5, GRAY)

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "year1-budget.pdf")
build_pdf(D, OUT)
print("WROTE", OUT, "| pages:", len(D.pages))
