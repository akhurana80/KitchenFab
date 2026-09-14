# KitchenFab (OG / KREW) — Legal & Compliance Plan

> Working checklist for an Indian food-delivery + dine-in marketplace. **Not legal advice** — every item marked *(lawyer/CA)* must be confirmed with a qualified professional before commercial launch. Code items are things the app can implement.

## Order types in scope
OG offers **Delivery, Pickup, Instant Table, and Dine-In**. As a marketplace facilitating restaurant services, OG/KREW is an **e-commerce operator (ECO)** under GST and an **intermediary** under the IT Act.

---

## 1. GST (see also the founder Q&A)
- Restaurant food = **5% GST**; under **Section 9(5)** the ECO (OG) collects *and remits* it to the government (not the restaurant), for all four modes. *(CA)*
- OG's own charges (platform fee, commission, delivery fee) = **18%** services. Delivery-fee GST is **contested** — confirm. *(CA)*
- Packaging rides with food at **5%**. TCS not applicable on 9(5) food; **194-O TDS 0.1%** on restaurant gross. *(CA)*
- **App gaps:** no GST on platform/delivery fee; payout formula (`total × 0.82`) deducts commission from the *total* incl. tax — should be commission-on-food-value; no tax invoice (SAC 996331); no packaging line. *(build, after CA signs off rates)*

## 2. Entity & registrations *(founder + lawyer/CA)*
- Private Limited (or LLP) before signing restaurant contracts / using a real PG.
- **GSTIN** (mandatory for ECO, no threshold), **TAN** (194-O / salary TDS), PAN.
- Professional Tax / **Shops & Establishments** (state) once there's an office/staff.

## 3. Food safety — FSSAI
- *(founder)* Platform's own **FSSAI license** as e-commerce FBO (Central, ~₹7,500/yr).
- *(founder)* Onboard only FSSAI-licensed restaurants.
- *(build)* **Display each restaurant's FSSAI number in-app; validate/expire it.** (We already capture `fssai_license` at onboarding — display + check still pending.)

## 4. Consumer Protection (E-Commerce) Rules, 2020
- *(build/founder)* Appoint + **display a Grievance Officer** (ack 48h, resolve ≤1 month). → *Started: grievance screen in app, details are placeholders.*
- *(build)* Display legal name, address, customer-care contact, **refund/cancellation policy**. → *Started in Terms screen.*
- No misleading discounts; "0% commission" claims must be literally true.

## 5. IT Act + Data Protection
- *(build)* **Privacy Policy + Terms of Service** in-app. → **DONE (draft)** — `LegalModal` in **both** apps: OG customer (`apps/mobile-customer`) linked from Profile + login, and KREW partner (`apps/mobile-react`) linked from the driver + restaurant Profile screens (role-aware: driver = background location + Aadhaar/KYC + payout; restaurant = business/tax/bank).
- *(build)* **Hosted public policy** for the Play/App Store listings → **DONE (draft)** — `docs/privacy-policy.html`, covers all three roles (customer / delivery partner / restaurant partner), to be published at **ogapp.in/privacy**. Entity name, officer name/phone/address remain `{{...}}` placeholders for the founder to fill; grievance email defaulted to grievance@ogapp.in.
- *(build)* **Consent at signup** for data + location. → **DONE** — consent line on login.
- *(build, DPDP Act 2023)* **Data-deletion / withdraw-consent** endpoint + flow. *(pending)*
- ⚠️ *(build)* **Aadhaar minimisation.** → **DONE** — driver onboarding now stores only Aadhaar **last-4 + selfie**; card images are never persisted (migration 018 purges any existing) and are no longer collected by the KREW form.

## 6. Payments / RBI *(founder + PG)*
- Don't hold customer funds — route via a **licensed Payment Aggregator** (Razorpay/Cashfree) nodal/escrow; follow RBI refund timelines. (Cash pilot sidesteps this.)

## 7. Gig workers (drivers) *(founder + lawyer)*
- Independent-contractor agreements; verify DL + RC + insurance.
- **Code on Social Security 2020** + state gig-welfare acts → welfare-fund contributions (emerging).
- Consider delivery-partner accident insurance.

## 8. IP & contracts *(founder + lawyer)*
- **Trademark "OG" and "KREW"** (classes 35 & 43).
- Restaurant partner agreement (1-pager exists) + driver agreement.

---

## Phased plan

### Phase 0 — FNF pilot (cash, friends) — minimal exposure
- [x] Privacy Policy + Terms screens (draft) — `LegalModal`
- [x] Signup consent (data + location) — login screen
- [x] Aadhaar minimisation — last-4 + selfie only; card images never stored (migration 018)
- [x] Grievance & Support contact screen (placeholders to fill)
- [x] KREW partner Privacy/Terms/Grievance (driver + restaurant) — `apps/mobile-react` `LegalModal`
- [x] Hosted public privacy policy for store listings — `docs/privacy-policy.html` (→ ogapp.in/privacy)
- [ ] *(founder)* Fill entity name + grievance officer name/phone/address (`{{...}}` in `LegalModal.tsx` and `privacy-policy.html`); publish the HTML at ogapp.in/privacy

### Phase 1 — before commission / online payments / public listing *(founder + lawyer/CA)*
- [ ] Incorporate; GSTIN + TAN; platform FSSAI; trademark filing
- [ ] Lawyer-drafted ToS + Privacy (DPDP-aligned); restaurant + driver agreements
- [ ] Appoint Grievance Officer; publish refund/cancellation policy
- [ ] Onboard licensed Payment Aggregator (escrow)
- [ ] GST: fix payout (commission-on-food-value), 18% on platform/delivery fees, packaging line, SAC-coded tax invoice
- [ ] FSSAI number display + expiry validation in-app
- [ ] DPDP data-deletion / consent-withdrawal flow

### Phase 2 — scale
- [ ] DPO + data-protection process; gig-worker social-security contributions; insurance; hygiene ratings; periodic FSSAI re-validation

---

*Code areas:* `backend/src` (Express + Postgres), `apps/mobile-customer` (OG), `apps/web-krew` (KREW). *Reference:* Go-Live Cost Plan; founder GST Q&A.
