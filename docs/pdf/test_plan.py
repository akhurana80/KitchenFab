#!/usr/bin/env python3
"""Self-contained generator for the KitchenFab End-to-End Manual Test Plan PDF.
No dependencies. Run:  python3 docs/pdf/test_plan.py  ->  docs/kitchenfab-test-plan.pdf

Covers OG (customer app), KREW (driver/restaurant app), KREW Web app, and the
cross-app integration flows, plus the role-based login accounts for the FNF pilot.
Engine (Page/Doc/PDF assembly) is shared with the other docs/pdf generators."""
import os
import zlib

# ---- Helvetica / Helvetica-Bold AFM widths (em/1000) for ASCII 32..126 ----
HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584]
HELB = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584]
DEF_W = 556

def char_width(ch, bold):
    o = ord(ch)
    table = HELB if bold else HELV
    if 32 <= o <= 126:
        return table[o-32]
    specials = {0x2013:556,0x2014:1000,0x2018:222,0x2019:222,0x201c:333,0x201d:333,0x2022:350,0x2192:584,0x2713:556}
    return specials.get(o, DEF_W)

def run_width(text, bold, size):
    return sum(char_width(c, bold) for c in text) * size / 1000.0

def enc(text):
    out = bytearray()
    for ch in text:
        try:
            b = ch.encode('cp1252')
        except UnicodeEncodeError:
            b = b'?'
        for byte in b:
            if byte in (0x28, 0x29, 0x5c):
                out.append(0x5c)
            out.append(byte)
    return bytes(out)

# ---- Page geometry (A4) ----
PW, PH = 595.28, 841.89
ML, MR, MT, MB = 50, 50, 54, 52
CW = PW - ML - MR
ACCENT = (0.70, 0.33, 0.12)
BLUE   = (0.13, 0.32, 0.55)
GREEN  = (0.15, 0.45, 0.27)
GRAY   = (0.40, 0.40, 0.40)
DARK   = (0.12, 0.12, 0.12)
BOXBG  = (0.98, 0.96, 0.94)
BOXBD  = (0.90, 0.76, 0.65)
RULE   = (0.88, 0.74, 0.62)
THBG   = (0.95, 0.92, 0.88)
ZEBRA  = (0.975, 0.965, 0.955)

def runs_from(text):
    parts = text.split("**")
    runs = []
    for i, p in enumerate(parts):
        if p:
            runs.append((p, i % 2 == 1))
    return runs or [("", False)]

def wrap_runs(runs, size, maxw):
    lines, cur, curw = [], [], 0.0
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
    def box(self, lines, size=9.5, color=DARK, pad=9, bg=BOXBG, bd=BOXBD):
        wrapped = []
        mw = CW - 2*pad
        total = pad*2
        lh = size * 1.42
        for t in lines:
            wl = wrap_runs(runs_from(t), size, mw)
            wrapped.append(wl)
            total += len(wl) * lh
        self.ensure(total)
        bottom = self.y - total
        self.page().rect(ML, bottom, CW, total, fill=bg, stroke=bd, lw=0.8)
        self.y -= pad
        for wl in wrapped:
            for ln in wl:
                yy = self.y - size
                self.page().text_line(ML + pad, yy, ln, size, color)
                self.y -= lh
        self.y -= pad
    def tag(self, text, color=ACCENT):
        size = 8.5
        w = run_width(text, True, size) + 16
        self.ensure(16)
        top = self.y
        self.page().rect(ML, top - 13, w, 15, fill=(0.99,0.94,0.90), stroke=None)
        self.page().text_line(ML + 8, top - 10, [(text, True)], size, color)
        self.y -= 20

def table(D, headers, rows, widths, size=8.8, accent=ACCENT):
    xs = [ML]
    for w in widths[:-1]:
        xs.append(xs[-1] + w)
    lh = size * 1.5
    # header row
    D.ensure(lh + 4)
    hh = lh + 2
    D.page().rect(ML, D.y - hh, CW, hh, fill=THBG, stroke=None)
    yy = D.y - size - 2
    for i, h in enumerate(headers):
        D.page().text_line(xs[i] + 4, yy, [(h, True)], size, accent)
    D.y -= hh
    for r, row in enumerate(rows):
        cell_lines = [wrap_runs(runs_from(str(c)), size, widths[i] - 8) for i, c in enumerate(row)]
        n = max(len(cl) for cl in cell_lines)
        rh = n * lh + 3
        D.ensure(rh)
        if r % 2 == 1:
            D.page().rect(ML, D.y - rh, CW, rh, fill=ZEBRA, stroke=None)
        top = D.y
        for i, cl in enumerate(cell_lines):
            for j, ln in enumerate(cl):
                D.page().text_line(xs[i] + 4, top - size - 2 - j * lh, ln, size, DARK)
        D.y -= rh
        D.page().line(ML, D.y, PW - MR, D.y, (0.9, 0.85, 0.8), 0.4)
    D.y -= 7

_tc_n = [0]
def tc(D, tid, title, steps, expected):
    D.ensure(38)
    D.para(f"**{tid}  {title}**", 9.6, DARK, gap=1.5)
    D.para(f"**Steps:**  {steps}", 9.0, GRAY, gap=1.5, indent=10)
    D.para(f"**Expected:**  {expected}", 9.0, GREEN, gap=6, indent=10)

# ================= PDF assembly =================
def build_pdf(doc, path):
    objects = {}
    catalog_id = 1; pages_id = 2; f1_id = 3; f2_id = 4
    objects[f1_id] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
    objects[f2_id] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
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

D.tag("QA  ·  FNF PILOT  ·  MANUAL TEST PLAN")
D.heading("KitchenFab - End-to-End Test Plan", 17, ACCENT, 2, 1)
D.para("Manual test cases for the **OG customer app**, the **KREW driver/restaurant app**, the **KREW Web app**, and the **cross-app integration** flows. Built for the Friends-&-Family (FNF) pilot data set: 7 live restaurants and role-based login accounts (below). Walk each section top to bottom; log defects in the template on the last page.", 9.6, DARK, gap=6)

D.box([
 "**Apps under test**   ·   OG = customer ordering app (Expo, port 8091)   ·   KREW = driver + restaurant app (Expo, port 8095)   ·   KREW Web = browser admin/restaurant/fleet console (Vite).",
 "**Bring everything up:**  run  scripts/apps-up.sh  (backend on 8081 + public tunnel + both Expo apps + QR codes). The web app runs with  npm run dev  in apps/web-krew.",
], size=9.3)

# ---- Login mechanics ----
D.heading("1.  How login works (read first)", 12.5, BLUE, 8, 3, rule=True)
D.para("All apps use **phone + OTP**. There are no passwords.", 9.6, DARK, gap=3)
D.para("**OTP code in the pilot:** the backend runs in development mode, so the 6-digit code is **NOT sent by SMS** - it is returned in the request-OTP API response and printed to the backend log as  [DEV OTP] <phone> -> <code>  (also [PILOT OTP] for allow-listed numbers). Read the code from the backend console / log and type it in. OTP expires in 5 min, 5 wrong tries locks it, resend cooldown 30s, max 5/hour.", 9.3, DARK, gap=4, bullet="•")
D.para("**Role must match the phone (KREW mobile + KREW Web):** these apps show a role selector (Restaurant, Driver, Admin, Super Admin, Fleet Admin). You must pick the role that matches the number you are logging in with. A mismatch is rejected with \"Incorrect role selected\" - it does NOT silently log you in as the wrong role. The OG app is customer-only, so no role picker.", 9.3, DARK, gap=4, bullet="•")
D.para("**One phone = one role.** The pilot database has been de-duplicated so every number below resolves to exactly one account.", 9.3, DARK, gap=2, bullet="•")

# ---- Accounts ----
D.heading("2.  Role-based test accounts", 12.5, BLUE, 8, 3, rule=True)
table(D,
  ["Role", "Phone", "Account / name", "Where to log in"],
  [
    ["Customer", "9999000001", "Demo Customer (rich order history)", "OG app"],
    ["Super Admin", "9999000004", "Demo Super Admin", "KREW Web + KREW app"],
    ["Admin", "9999999999", "Platform Admin", "KREW Web + KREW app"],
    ["Fleet / Delivery Admin", "9999000006", "Neha Verma", "KREW Web (Fleet) + KREW app"],
    ["Driver", "9999000003", "Demo Driver", "KREW app + KREW Web"],
    ["Restaurant - Pizza Hut & Burger King", "9999000002", "Demo Restaurant Admin", "KREW app + KREW Web"],
    ["Restaurant - Chik Chow", "9111000001", "Chik Chow Owner", "KREW app + KREW Web"],
    ["Restaurant - Singh Ji Chaap Wale", "9111000002", "Singh Ji Chaap Wale Owner", "KREW app + KREW Web"],
    ["Restaurant - Sai Rasoi", "9111000003", "Sai Rasoi Owner", "KREW app + KREW Web"],
    ["Restaurant - Ramu Dosa Wala", "9111000004", "Ramu Dosa Wala Owner", "KREW app + KREW Web"],
    ["Restaurant - Tandoor Point", "9899302286", "Tandoor Point Owner", "KREW app + KREW Web"],
  ],
  [150, 78, 175, 92])
D.para("Spare extra drivers: 9222222222 - 9222222232. Customer 9999000077 (Priya Sharma) is a secondary customer. Use these only if you need parallel sessions.", 8.6, GRAY, gap=3)

# ---- Restaurants ----
D.heading("3.  Pilot restaurants (live data)", 12.5, BLUE, 8, 3, rule=True)
table(D,
  ["Restaurant", "Cuisine", "Items", "Owner login", "Test highlight"],
  [
    ["Singh Ji Chaap Wale", "North Indian (Veg)", "148", "9111000002", "Half/Full variants"],
    ["Sai Rasoi", "Chinese (Veg)", "27", "9111000003", "Half/Full + thalis"],
    ["Ramu Dosa Wala", "South Indian (Veg)", "38", "9111000004", "1pc/2pc + dosas"],
    ["Chik Chow", "Chinese / Tandoor", "109", "9111000001", "Large menu"],
    ["Tandoor Point", "North Indian", "18", "9899302286", "Existing data"],
    ["Pizza Hut - Ghaziabad", "Pizza", "6", "9999000002", "Full customization"],
    ["Burger King - Ghaziabad", "Burgers", "5", "9999000002", "Combo meals"],
  ],
  [128, 110, 38, 78, 110])

# ================= SECTION A: OG =================
D.heading("4.  OG - Customer App (port 8091)", 13.5, ACCENT, 10, 4, rule=True)
tc(D, "TC-OG-01", "Login with OTP", "Open OG -> enter 9999000001 -> request OTP -> read [DEV OTP] code from backend log -> enter it.", "Lands on Home; session persists on app restart.")
tc(D, "TC-OG-02", "OTP resend & cooldown", "On the OTP screen tap Resend immediately, then again after 30s.", "First resend is blocked/greyed for 30s; after cooldown a new code is issued.")
tc(D, "TC-OG-03", "Wrong OTP lockout", "Enter a wrong 6-digit code 5 times.", "Each try rejected; after 5 the code is invalidated and a fresh OTP is required.")
tc(D, "TC-OG-04", "Browse restaurants", "On Home, confirm all 7 approved restaurants are listed with cuisine and are tappable.", "Only approved + active restaurants show; no removed Amber/Abc test kitchens appear.")
tc(D, "TC-OG-05", "Search & filter", "Search \"paneer\"; apply Veg filter and a cuisine filter; sort by rating.", "Results match query/filters; Veg toggle hides non-veg; sort reorders the list.")
tc(D, "TC-OG-06", "Open menu & sections", "Open Singh Ji Chaap Wale; scroll the menu sections.", "Sections render (Tandoor, Paneer Corner, Breads, etc.); prices match the printed menu.")
tc(D, "TC-OG-07", "Half / Full variant", "Open Malai Chaap -> pick Half (Rs.130) then Full (Rs.220); add to cart.", "Price updates with the chosen variant; cart shows the selected variant and price.")
tc(D, "TC-OG-08", "Pizza customization", "Pizza Hut -> Margherita -> choose Large, change crust to Cheese Burst, add 2 toppings.", "Base price follows size; crust/topping deltas add correctly; running total is right.")
tc(D, "TC-OG-09", "Burger combo (required options)", "Burger King -> Veg Whopper Meal -> try to add without choosing a drink.", "Required Drink + Ketchup groups must be chosen before Add; add-ons priced correctly.")
tc(D, "TC-OG-10", "Cart & quantity", "Add several items; change quantities; remove one.", "Line totals and cart subtotal recompute live; empty-cart state shows when cleared.")
tc(D, "TC-OG-11", "Checkout - delivery", "Cart -> Checkout -> select/enter delivery address -> review fees -> place order -> pay.", "Subtotal + tax + delivery + platform fee total correctly; order is created with status.")
tc(D, "TC-OG-12", "Checkout - pickup", "Choose Pickup at checkout (restaurant that supports pickup).", "No delivery address/fee required; order placed as pickup type.")
tc(D, "TC-OG-13", "Apply coupon", "At checkout enter a valid offer code; then an invalid one.", "Valid code applies discount and lowers total; invalid code is rejected with a message.")
tc(D, "TC-OG-14", "Live order tracking", "After placing, open the order -> Track.", "Status updates as the restaurant/driver advance it; map/ETA shown when out for delivery.")
tc(D, "TC-OG-15", "Order history & reorder", "Open Orders tab; reorder a past order.", "History lists past orders with totals; reorder repopulates the cart.")
tc(D, "TC-OG-16", "Rate after delivery", "On a delivered order, submit a 1-5 star rating + comment.", "Rating saved; one rating per order; reflected on the restaurant.")
tc(D, "TC-OG-17", "Favorites", "Favorite a restaurant; open the favorites list; unfavorite.", "Toggle persists and the favorites list updates.")
tc(D, "TC-OG-18", "Wallet", "Open Wallet.", "Balance and transaction history load without error.")
tc(D, "TC-OG-19", "Rewards / loyalty", "Open Rewards after an order.", "Loyalty points/tier reflect order activity.")
tc(D, "TC-OG-20", "Dine-in / Quick dine-in", "Use Dine-In (book table) and Quick Dine-In (scan/enter table) on a dine-in restaurant.", "Table/slot captured; dine-in order created.")
tc(D, "TC-OG-21", "Profile edit", "Edit name / default address / DOB in Profile; save.", "Changes persist after reload.")
tc(D, "TC-OG-22", "Cancel order", "Cancel a just-placed order within the allowed window.", "Cancellation accepted with reason; status -> cancelled; refund path triggered if paid.")

# ================= SECTION B: KREW Restaurant =================
D.heading("5.  KREW - Restaurant role (port 8095)", 13.5, ACCENT, 10, 4, rule=True)
tc(D, "TC-RES-01", "Restaurant login (role match)", "Open KREW -> select Restaurant -> 9111000002 (Singh Ji) -> OTP.", "Logs into Singh Ji owner dashboard; selecting a wrong role is rejected.")
tc(D, "TC-RES-02", "Accept incoming order", "Place an OG order to Singh Ji; in KREW open Orders -> Accept.", "New order appears (with sound/badge); Accept moves it to preparing pipeline.")
tc(D, "TC-RES-03", "Advance order status", "Move the order Preparing -> Ready.", "Status transitions persist and propagate to the customer's tracking screen.")
tc(D, "TC-RES-04", "Reject / cancel with reason", "Reject a new order and pick a reason.", "Order cancelled; customer notified; auto-refund path triggered for paid orders.")
tc(D, "TC-RES-05", "Toggle item availability", "In Menu, mark an item Out of Stock.", "Item shows unavailable in the OG app and cannot be added to cart.")
tc(D, "TC-RES-06", "Edit item price", "Change an item's price; save.", "New price shows in OG after refresh.")
tc(D, "TC-RES-07", "Add menu item", "Add a new item with name/price/veg; save.", "Item appears in the restaurant's OG menu.")
tc(D, "TC-RES-08", "Customization management", "Open a Pizza Hut item's options (login 9999000002).", "Variants/option groups are editable and reflected in OG customization.")
tc(D, "TC-RES-09", "Order-type toggles", "In restaurant Profile toggle delivery/pickup/dine-in support.", "OG honors the toggles (e.g. pickup hidden when off).")
tc(D, "TC-RES-10", "New-order notification", "With KREW backgrounded, place an OG order.", "Push notification alerts the restaurant of the new order.")

# ================= SECTION C: KREW Driver =================
D.heading("6.  KREW - Driver role (port 8095)", 13.5, ACCENT, 10, 4, rule=True)
tc(D, "TC-DRV-01", "Driver login (role match)", "KREW -> select Driver -> 9999000003 -> OTP.", "Driver home loads; wrong-role selection is blocked.")
tc(D, "TC-DRV-02", "Onboarding / KYC", "Complete driver Onboarding: name, Aadhaar last-4, doc photos, selfie, bank/UPI.", "Submission saved as pending; only last-4 Aadhaar stored (no full number/image retained).")
tc(D, "TC-DRV-03", "Go online", "Toggle availability to Online.", "Driver becomes eligible for assignments.")
tc(D, "TC-DRV-04", "Accept assignment", "Place + restaurant-ready an order, then accept it as the driver.", "Assignment appears; Accept binds the order to this driver.")
tc(D, "TC-DRV-05", "Pickup", "Navigate to restaurant; mark Picked Up.", "Status -> picked up; customer tracking reflects it.")
tc(D, "TC-DRV-06", "Deliver", "Mark Out for Delivery then Delivered (confirm/OTP if prompted).", "Status -> delivered; order closes; earning is credited.")
tc(D, "TC-DRV-07", "Earnings & payout", "Open Earnings/Wallet; request a payout.", "Per-delivery earning listed; balance correct; payout request created.")
tc(D, "TC-DRV-08", "Referral", "Open the referral section.", "Referral code shown/shareable.")
tc(D, "TC-DRV-09", "Live location feed", "While out for delivery, move the device/location.", "Customer's OG map updates with the driver's position.")

# ================= SECTION D: KREW Web =================
D.heading("7.  KREW Web App (browser console)", 13.5, ACCENT, 10, 4, rule=True)
D.para("Run  npm run dev  in apps/web-krew. Same phone+OTP+role login as the KREW app.", 9.0, GRAY, gap=4)
D.para("**Super Admin** (9999000004)", 10.5, BLUE, gap=3)
tc(D, "TC-SA-01", "Super Admin login", "Open KREW Web -> Super Admin -> 9999000004 -> OTP.", "Admin dashboard loads with platform-wide data.")
tc(D, "TC-SA-02", "Dashboard metrics", "Review the dashboard.", "Order/restaurant/revenue counts render without error.")
tc(D, "TC-SA-03", "Approve a restaurant", "Open Restaurants -> find a pending one -> Approve (or Reject with reason).", "Approved restaurant becomes visible in OG; rejected one stays hidden.")
tc(D, "TC-SA-04", "Manage users", "Open Users; search a phone; inspect a record.", "Users searchable; roles visible; no duplicate-phone collisions.")
tc(D, "TC-SA-05", "All orders / operations", "Open Orders / Operations.", "Cross-restaurant orders listed and filterable.")
tc(D, "TC-SA-06", "Profile / sign out", "Open Profile; sign out.", "Session ends; redirected to login.")
D.para("**Fleet / Delivery Admin** (9999000006)", 10.5, BLUE, gap=3)
tc(D, "TC-FA-01", "Fleet Admin login", "KREW Web -> Fleet Admin -> 9999000006 -> OTP.", "Fleet console loads.")
tc(D, "TC-FA-02", "Fleet overview", "Open the Fleet screen.", "Drivers and their online/assignment status are listed.")
tc(D, "TC-FA-03", "Assign / dispatch", "For a ready order, assign a driver (own fleet) or dispatch to 3PL (Pidge/Borzo).", "Order is assigned/dispatched; driver or 3PL receives it; status updates.")
tc(D, "TC-FA-04", "Driver approval", "Review a pending driver onboarding -> Approve/Reject.", "Decision saved; approved driver can go online.")
D.para("**Admin** (9999999999)", 10.5, BLUE, gap=3)
tc(D, "TC-AD-01", "Admin oversight", "Login as Admin; browse dashboard/orders/restaurants.", "Read/oversight views load per admin permissions.")

# ================= SECTION E: Integration =================
D.heading("8.  End-to-End Integration (cross-app)", 13.5, GREEN, 10, 4, rule=True)
D.para("These exercise the full flow ACROSS apps. Keep OG (customer), KREW (restaurant), KREW (driver) and KREW Web (fleet) open side by side and watch state sync in real time.", 9.3, DARK, gap=5)
tc(D, "TC-E2E-01", "Full delivery lifecycle", "Customer (OG) orders from Singh Ji -> Restaurant (KREW) accepts -> preparing -> ready -> Fleet (Web) assigns Demo Driver -> Driver (KREW) picks up -> out for delivery -> delivered.", "Every status change appears in real time on all four surfaces; final state delivered everywhere; driver earning + customer loyalty updated.")
tc(D, "TC-E2E-02", "Pickup lifecycle (no driver)", "OG places a Pickup order -> restaurant accepts -> ready -> customer collects.", "No driver assignment; completes as pickup; totals exclude delivery fee.")
tc(D, "TC-E2E-03", "Dine-in flow", "OG dine-in/quick-dine-in booking -> restaurant sees the dine-in order.", "Table/slot captured end-to-end; restaurant fulfils it.")
tc(D, "TC-E2E-04", "Cancel + refund", "Customer cancels a paid order within the window.", "Restaurant notified; order -> cancelled; refund recorded; customer wallet/refund visible.")
tc(D, "TC-E2E-05", "Restaurant rejection", "Restaurant rejects a paid order.", "Customer notified; auto-refund path runs; order -> cancelled.")
tc(D, "TC-E2E-06", "Live tracking sync", "During out-for-delivery, driver location changes.", "OG tracking map + ETA update from the driver's live feed.")
tc(D, "TC-E2E-07", "All new restaurants", "Place one full order to EACH of Singh Ji, Sai Rasoi, Ramu Dosa Wala.", "Each completes end-to-end; variant pricing (Half/Full, 1pc/2pc) carries correctly into the order.")
tc(D, "TC-E2E-08", "Money reconciliation", "After TC-E2E-01, check driver Earnings, customer Wallet/Rewards, restaurant order value.", "Driver earning credited once; customer loyalty updated; amounts reconcile; no orphan ledger rows.")
tc(D, "TC-E2E-09", "Onboard -> visible", "Super Admin approves a new/draft restaurant in Web.", "It immediately becomes orderable in OG.")
tc(D, "TC-E2E-10", "Cross-role notifications", "Trigger order events across the lifecycle.", "Each role receives the right push at the right step (new order, assigned, delivered).")

# ================= SECTION F: Defect log + signoff =================
D.heading("9.  Defect log & sign-off", 12.5, BLUE, 10, 4, rule=True)
D.para("Log every failure here (or in the team tracker) with the test-case ID, severity (Blocker/High/Medium/Low), exact steps, expected vs actual, and a screenshot/video.", 9.3, DARK, gap=5)
table(D,
  ["ID", "Module", "Sev", "Expected vs Actual", "Status"],
  [
    ["", "", "", "", ""],
    ["", "", "", "", ""],
    ["", "", "", "", ""],
    ["", "", "", "", ""],
  ],
  [70, 110, 50, 200, 65])
D.heading("Sign-off matrix", 11, ACCENT, 6, 3)
table(D,
  ["Surface", "Tester", "Pass / Fail / Blocked", "Date"],
  [
    ["OG - Customer app", "", "", ""],
    ["KREW - Restaurant", "", "", ""],
    ["KREW - Driver", "", "", ""],
    ["KREW Web - Super Admin", "", "", ""],
    ["KREW Web - Fleet Admin", "", "", ""],
    ["End-to-end integration", "", "", ""],
  ],
  [165, 120, 130, 80])
D.para("Data set generated for the FNF pilot. If the data needs a reset, re-run database/seeds/cleanup-restaurants.sql, seed-pilot-restaurants.mjs, and cleanup-baddata.sql.", 8.4, GRAY)

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "kitchenfab-test-plan.pdf")
build_pdf(D, OUT)
print("WROTE", OUT, "| pages:", len(D.pages))
