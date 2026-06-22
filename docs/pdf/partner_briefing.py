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

def qa(q, a):
    D.para("**" + q + "**", 10.5, ACCENT, gap=1)
    D.para(a, 10.5, DARK, gap=6, indent=12)

def bullets(items, size=10.5):
    for it in items:
        D.para(it, size, DARK, bullet="•")

# ===================== COVER =====================
D.tag("PARTNER BRIEFING  ·  CONFIDENTIAL")
D.heading("OG & KREW — Operations, Tax & Legal Briefing (India)", 19, ACCENT, 2, 0)
D.para("For the India operating partner. Covers how GST works for food delivery, how Zomato pays restaurants, the legal landscape for OG/KREW, what the apps already do, and the manual registrations you need to start.", 11, GRAY, gap=3)
D.para("Prepared June 2026. NOT legal or tax advice — figures and rules to be confirmed with a Chartered Accountant and a lawyer before commercial launch. All amounts in INR (Rs.) unless noted.", 9.5, GRAY, gap=4)

D.box([
 "**What OG and KREW are:**",
 "OG = the customer app (Delivery, Pickup, Instant Table, Dine-In).",
 "KREW = the partner apps for restaurants, delivery drivers, and admin/operations.",
 "OG/KREW is a marketplace (an e-commerce operator) that connects customers with independent restaurants and delivery partners.",
])

# ===================== SECTION 1: GST =====================
D.newpage()
D.tag("SECTION 1")
D.heading("1. How GST works for food delivery in India", 15, ACCENT, 2, 4, rule=True)
D.para("The defining rule is **Section 9(5) of the GST law — the e-commerce operator (ECO) liability — in force since 1 January 2022.**")

D.heading("The core rules", 12, DARK, 8, 4)
bullets([
 "**Restaurant food is taxed at 5% GST** (without input tax credit) for standalone restaurants. (Restaurants inside hotels with room tariff above Rs.7,500/night are 18% — rare, ignore for the pilot.)",
 "Since Jan 2022, when restaurant food is sold **through an e-commerce operator** (Zomato, Swiggy, and now OG/KREW), the **platform — not the restaurant — must collect AND deposit that 5% GST** to the government. This applies even if the restaurant is small and unregistered.",
 "**The platform's own charges are separate services taxed at 18%:** the platform/convenience fee charged to the customer, and the commission charged to the restaurant. A registered restaurant can claim the 18% on commission back as input credit.",
 "**Delivery fee GST is contested.** Tax authorities have argued it is the platform's 18% service; platforms historically treated it as a pass-through to riders. Assume 18% to be safe and confirm with a CA.",
 "**Packaging charges** ride with the food as a single supply -> taxed at **5%** (paid by the ECO under 9(5)), not a separate 18% item.",
])

D.heading("Collections beyond GST", 12, DARK, 8, 4)
bullets([
 "**TCS (Tax Collected at Source):** does NOT apply to 9(5) restaurant food (because the platform pays the full GST, not just facilitates).",
 "**TDS under Income-Tax Section 194-O:** the platform deducts **0.1%** (reduced from 1% on 1 Oct 2024) of the restaurant's gross sales — this is income tax, separate from GST.",
 "**ECO registration is mandatory** — the platform must be GST-registered regardless of turnover (no Rs.20 lakh exemption for e-commerce operators).",
])

D.box([
 "**Plain-English summary:** On every food order the platform collects 5% GST from the customer and pays it to the government on the restaurant's behalf. On its own platform fee / commission / (likely) delivery fee it charges 18%. The restaurant never handles that 5%. The platform must have its own GSTIN before it can legally collect any of this.",
])

# ===================== SECTION 2: ZOMATO PAYOUTS =====================
D.newpage()
D.tag("SECTION 2")
D.heading("2. How Zomato pays out to restaurants", 15, ACCENT, 2, 4, rule=True)
D.para("This is the model OG/KREW should mirror once commission and online payments are live.")

D.heading("What the customer pays", 12, DARK, 8, 4)
D.para("Food + 5% GST + delivery fee (+ its GST) + platform fee (+ its GST) + packaging.")

D.heading("What Zomato does with it", 12, DARK, 8, 4)
D.para("1.  **Keeps the 5% food GST and deposits it to the government** under Section 9(5). This is NOT given to the restaurant.")
D.para("2.  **Pays the restaurant:** food value + packaging, MINUS commission (typically 18-25%), MINUS 18% GST on that commission, MINUS 0.1% TDS, MINUS any advertising/promo costs the restaurant opted into.")
D.para("3.  **Packaging** belongs to the restaurant (their supply, taxed at 5% via the ECO).")
D.para("4.  **Delivery fee** is Zomato's money — it pays the delivery riders; it is never the restaurant's.")

D.box([
 "**Restaurant net (approx):**  menu price + packaging  -  commission  -  GST on commission  -  0.1% TDS.",
 "The restaurant does NOT receive the 5% food GST that customers paid (the platform deposits it to the government).",
])
D.para("Settlement timing: incumbents pay on a weekly-ish cycle. OG/KREW's wedge with restaurants is **faster payout — 24-48 hours, or daily** — which is a real cash-flow advantage for small kitchens.", 10.5, DARK)

# ===================== SECTION 3: LEGAL LANDSCAPE =====================
D.newpage()
D.tag("SECTION 3")
D.heading("3. Legal landscape for OG / KREW", 15, ACCENT, 2, 4, rule=True)
D.para("A food-delivery + dine-in marketplace in India sits under several regimes. Items marked (PARTNER) need a person to register/file; (APP) are built or buildable in the software.")

D.heading("Entity & tax  (PARTNER)", 12, DARK, 8, 4)
bullets([
 "Register a **Private Limited company** (or LLP) before signing restaurant contracts or using a real payment gateway.",
 "**GSTIN** (mandatory for an e-commerce operator), **TAN** (for TDS), and PAN.",
 "Professional Tax and **Shops & Establishments** registration (state-level) once there is an office/staff.",
])

D.heading("Food safety — FSSAI", 12, DARK, 8, 4)
bullets([
 "**(PARTNER)** The platform needs its **own FSSAI license** as an e-commerce food business (Central license, about Rs.7,500/year).",
 "**(PARTNER)** Onboard only FSSAI-licensed restaurants.",
 "**(APP)** Display each restaurant's FSSAI number in-app and check expiry. We already capture the license at onboarding; in-app display is a pending build.",
])

D.heading("Consumer Protection (E-Commerce) Rules, 2020", 12, DARK, 8, 4)
bullets([
 "**(PARTNER/APP)** Appoint and display a **Grievance Officer** (acknowledge complaints in 48 hours, resolve within one month). A grievance screen is in the app; the officer's name/contact are placeholders to fill.",
 "**(APP)** Display legal name, address, customer-care contact, and a clear refund/cancellation policy.",
 "Avoid misleading discounts; the \"0% commission\" claim must be literally true.",
])

D.heading("IT Act & Data Protection (DPDP Act, 2023)", 12, DARK, 8, 4)
bullets([
 "**(APP)** Privacy Policy + Terms of Service in-app, and consent at signup for data + location. Draft versions are built.",
 "**(APP)** A \"delete my data\" / withdraw-consent flow (pending build).",
 "**(APP, DONE)** Aadhaar data minimisation — driver onboarding keeps only the last 4 digits + a selfie; Aadhaar card images are never stored.",
])

D.heading("Payments, workers, IP  (PARTNER)", 12, DARK, 8, 4)
bullets([
 "**Payments:** do not hold customer money yourself — route through a licensed Payment Aggregator (Razorpay/Cashfree) with their escrow account, per RBI rules. (Cash pilot avoids this.)",
 "**Drivers:** independent-contractor agreements; verify driving licence, vehicle RC, insurance; plan for gig-worker social-security contributions as those rules mature.",
 "**IP:** file trademarks for \"OG\" and \"KREW\" early. Put restaurant and driver agreements in writing.",
])

# ===================== SECTION 4: WHAT THE APP HAS NOW =====================
D.newpage()
D.tag("SECTION 4")
D.heading("4. What OG and KREW have implemented now", 15, ACCENT, 2, 4, rule=True)
D.para("Current state of the software, so you know what works today versus what is waiting on a registration or key.")

D.heading("Working today (ready for a cash friends-and-family pilot)", 12, DARK, 8, 4)
bullets([
 "**Four order modes** end-to-end: Delivery, Pickup, Instant Table, and Dine-In.",
 "**Cash payments** are the default and need no payment gateway: Cash on Delivery, Cash on Pickup, Cash at Counter (instant dine-in).",
 "**Login without paid SMS:** a pilot phone allowlist lets known testers log in (the code is shown in-app); when set, login is locked to those numbers for safety.",
 "**Live driver tracking** on a map (customer iPhone + KREW web) with the driver's moving dot, built the low-cost way (no Google Map ID, driver location streamed over the app's own real-time channel).",
 "**Menu customization** (e.g. pizza/burger options, sizes), **favourites**, restaurant + driver + admin dashboards (KREW), order lifecycle, auto-cancel/no-show handling.",
 "**Admin reporting dashboard:** GMV, payments by method, order pipeline, payout approvals.",
 "**Aadhaar data minimisation** for driver onboarding (last-4 + selfie only).",
 "Draft **Privacy Policy, Terms, and Grievance** screens + signup consent.",
 "**FNF vs Production config profiles** — one switch flips the app between safe pilot settings and full production settings.",
])

D.heading("Built but waiting on YOU to supply an account/key", 12, DARK, 8, 4)
bullets([
 "**Android map tiles** — needs a free Google Maps Android key (iPhone + web already work).",
 "**Image storage (Cloudflare R2)** — code is ready; needs the R2 account keys.",
 "**Online payments (Razorpay)** — code path exists; needs your KYC. Not needed for the cash pilot.",
 "**Real SMS OTP (MSG91)** — needs DLT registration + key. The pilot allowlist covers FNF without it.",
])

D.heading("Planned, documented, ready to build", 12, DARK, 8, 4)
bullets([
 "**GST engine** — correct payout (commission on food value), 18% on fees, packaging, tax invoice with SAC code. Stays off until a real GSTIN is set.",
 "**Reconciliation & reports** — founder/admin financial statements with CSV/print/PDF export (cash reconciliation usable in the pilot now).",
 "**FSSAI display, DPDP delete-my-data, error monitoring** — small config-gated builds.",
])

# ---- GST & taxation: what's implemented today ----
D.heading("GST & taxation — what is implemented today", 12, DARK, 8, 4)
bullets([
 "The app **computes and shows a 5% GST line on the food subtotal** for all four order modes.",
 "**Restaurant GSTIN and FSSAI are captured** at onboarding.",
 "**Environment-gated tax:** the FNF profile keeps GST OFF (no GSTIN -> no tax invoice), and the production profile turns it ON when a real GSTIN is set — so the pilot never collects tax without authority.",
 "**KYC data minimisation** (Aadhaar last-4 + selfie only) — relevant for tax/KYC records.",
 "**A full GST engine is designed and documented** (correct payout on food value, 18% on platform/delivery fees, packaging, SAC-coded tax invoice, 9(5) remittance) — ready to build, switched on by the GSTIN, pending CA confirmation of rates.",
])
D.para("**Not yet built:** tax-invoice generation, the 18% GST on fees, and the corrected restaurant payout split. These are planned (docs/gst-engine-plan.md) and activate at go-live, not during the cash pilot.", 9.5, GRAY)

# ===================== SECTION 5: GAP ANALYSIS =====================
D.newpage()
D.tag("SECTION 5  ·  GO-LIVE")
D.heading("5. OG vs Zomato — gap analysis for go-live", 15, ACCENT, 2, 4, rule=True)
D.para("OG is not in production yet. It already matches Zomato on most consumer-facing features; the gaps that are **surely needed** to go live publicly are concentrated in money movement, tax, logistics-at-scale, and launch infrastructure.")

D.heading("Already at parity (OG has these)", 12, DARK, 8, 4)
bullets([
 "Four order modes; menu with customization (sizes/options); cart; search, filters and sort.",
 "Offers/coupons, loyalty points, ratings & reviews, favourites.",
 "Live driver tracking + ETA; restaurant, driver and admin (KREW) apps; full order lifecycle.",
 "Push notifications; admin dashboard (GMV, payments, payouts); customer support tickets + grievance.",
])

D.heading("Must-close gaps before public launch", 12, ACCENT, 8, 4)
def gap(title, why, status):
    D.para("**" + title + "**", 10.5, DARK, gap=1)
    D.para(why, 10, DARK, gap=1, indent=12)
    D.para("Status: " + status, 9.5, GRAY, gap=6, indent=12)

gap("Online payments (UPI / cards / wallets) + refunds",
    "OG is cash-only today. A public launch needs real online payment since most customers pay online, plus automated refunds to source.",
    "Code path exists; needs Razorpay / payment-aggregator KYC + live keys.")
gap("GST engine + customer tax invoices",
    "Correct 5% collection & remittance under 9(5), 18% on fees, and a proper tax invoice on every order — Zomato issues these.",
    "Designed & documented; build gated on a real GSTIN; confirm rates with a CA.")
gap("Restaurant settlement & reconciliation",
    "Accurate payout = food value minus commission, GST-on-commission and TDS, with statements restaurants can reconcile. OG's current payout is a rough estimate.",
    "Planned (reconciliation-reports-plan); cash reconciliation usable now.")
gap("Public SMS OTP (real, not the pilot allowlist)",
    "The allowlist only works for known testers. Public signup needs real SMS OTP delivery.",
    "Needs DLT registration + MSG91 (or similar) key.")
gap("Distance-based delivery fee + serviceability",
    "OG charges a flat delivery fee and does not strictly price or limit by distance; Zomato prices by distance and blocks undeliverable addresses. A zones table exists but pricing is flat.",
    "Partial; needs distance pricing + a serviceability check at checkout.")
gap("Automated driver dispatch",
    "OG drivers self-pick orders from a list; Zomato auto-assigns the nearest available rider. Self-assign is fine for a handful of drivers but won't scale.",
    "Build (auto-allocation) — needed as the driver count grows.")
gap("Production reliability: monitoring + hosting + notifications",
    "Error monitoring/alerting, a real deployment, and dependable order-update notifications are table stakes for a live service.",
    "Monitoring planned (env-gated); hosting/domain operational task.")
gap("Published apps + legal go-live",
    "Apps live on the App Store / Play Store, and the entity / GSTIN / FSSAI / lawyer-drafted policies in place.",
    "Operational — see manual actions (next section).")

D.box([
 "**Deliberately NOT needed to launch** (avoid over-building now): route optimization / order batching, surge pricing, deep personalization & recommendations, in-app chat, and subscription (Gold-style) programs. Add these later once volume justifies them.",
])

# ===================== ACTION ITEMS =====================
D.newpage()
D.tag("DO THESE NOW")
D.heading("6. Manual actions for the India partner", 15, ACCENT, 2, 4, rule=True)
D.para("These are the things software cannot do for us — they have real lead times and are the true critical path to going live. **Start them in parallel now**, while the cash pilot runs.")

D.box([
 "**Longest lead time first — start today:**",
 "1.  **FSSAI e-commerce license** for the platform (about 1-2 MONTHS — the longest pole). Approx Rs.7,500/year.",
 "2.  **Company registration** (Private Limited) — about 2 weeks.",
 "3.  **GST registration (GSTIN) + TAN** — about 1-2 weeks (needs the company first).",
 "4.  **DLT registration + SMS sender ID** (for real OTP via MSG91) — about 10 days. One-time approx Rs.5,900 plus headers/templates.",
])
D.box([
 "**In parallel:**",
 "5.  **Razorpay / Payment Aggregator KYC** (you + restaurant sub-merchants) — about 1-2 weeks. Only when moving past cash.",
 "6.  **Trademark filing** for \"OG\" and \"KREW\" (classes 35 & 43) — file early; registration takes months.",
 "7.  **Current bank account** for the company (for settlements/payouts).",
 "8.  **Lawyer-drafted** Terms of Service, Privacy Policy (DPDP-aligned), restaurant agreement, and driver agreement.",
 "9.  **Chartered Accountant** to confirm GST rates, the dine-in 9(5) treatment, and the delivery-fee GST question before the GST engine is switched on.",
 "10. **Domain name** + Apple Developer ($99/yr) and Google Play ($25 one-time) accounts to publish the apps.",
])

D.heading("What you can do for the pilot immediately (no registration)", 12, DARK, 8, 4)
bullets([
 "Sign 3-5 founding-partner restaurants in one Indirapuram cluster (Ahinsa Khand) on the one-page 0%-commission agreement.",
 "Recruit 1-2 pilot drivers and install KREW on their phones.",
 "Collect the friends-and-family testers' 10-digit phone numbers and send them to the tech team to enable login.",
 "Run real cash orders; the live order + tracking + payout-promise flow works today.",
])

D.para("Reference plans (in the code repository, docs/ folder): legal-compliance-plan, gst-engine-plan, reconciliation-reports-plan. These contain the detailed build specs once the registrations above are in hand.", 9.5, GRAY)

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "partner-briefing.pdf")
build_pdf(D, OUT)
print("WROTE", OUT, "| pages:", len(D.pages))