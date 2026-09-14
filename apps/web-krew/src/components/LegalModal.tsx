import { useEffect, useState } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { ChevronRight, FileText, Info, ShieldCheck, X } from './icons';

export type LegalSection = 'privacy' | 'terms' | 'grievance';

// NOTE: Plain-language placeholder copy so the pilot ships with the disclosures
// Indian law requires (Consumer Protection E-Commerce Rules 2020, IT Rules 2021,
// DPDP Act 2023). Final wording must be reviewed by legal counsel before public
// launch. This is the partner-side text and mirrors KREW mobile's
// apps/mobile-react/src/components/LegalModal.tsx — keep the two in step, and
// keep the grievance officer details identical to OG's copy as well.

const TITLES: Record<LegalSection, string> = {
  privacy: 'Privacy Policy',
  terms: 'Terms of Service',
  grievance: 'Grievance & Support',
};

function H({ children }: { children: React.ReactNode }) {
  return <h3 className="text-sm font-bold text-text mt-5 mb-1">{children}</h3>;
}
function P({ children }: { children: React.ReactNode }) {
  return <p className="text-[13.5px] text-sub leading-relaxed">{children}</p>;
}

function PrivacyBody() {
  return (
    <>
      <H>Who this applies to</H>
      <P>KREW is the partner app and web console for delivery partners, restaurant staff, and platform administrators. This notice covers the data we process about you as a partner, not the data of customers placing orders.</P>
      <H>What we collect</H>
      <P>Your name, phone number, email, and role; your profile photo if you add one; and the activity you perform in KREW, such as accepting orders, updating order status, and changing your restaurant's settings.</P>
      <H>Location (delivery partners)</H>
      <P>While you are on duty we collect your device location to assign nearby orders and to show customers live tracking for the order you are carrying. Location is not collected when you are off duty. GPS breadcrumbs are automatically deleted after 90 days.</P>
      <H>Background location (delivery partners)</H>
      <P>While you are logged in and on active duty, KREW collects your location in the background — even when the app is not open on screen — to assign nearby orders, provide navigation, and let the customer and restaurant track the live delivery. Collection stops when you go off duty or log out. We do not track you off duty.</P>
      <H>Identity verification (delivery partners)</H>
      <P>For verification we collect the last 4 digits of your Aadhaar number and a selfie. We deliberately do not store images of your Aadhaar card — only the last 4 digits and the selfie are retained.</P>
      <H>Why we collect it</H>
      <P>To create and verify your account, route and track orders, calculate earnings and payouts, provide support, and prevent fraud and misuse.</P>
      <H>Who we share it with</H>
      <P>Only as needed to run an order: the customer sees the first name and live location of the delivery partner carrying their order; the restaurant and our support team see what they need to fulfil and resolve it. We do not sell your personal data.</P>
      <H>How long we keep it</H>
      <P>For as long as your partner account is active, and afterwards only as required for legal, tax, and accounting obligations. Location history is purged on the 90-day schedule above.</P>
      <H>Camera & photos</H>
      <P>Used to capture your verification selfie and profile photo, to upload menu and dish photos, and, where enabled, proof-of-delivery images.</P>
      <H>Restaurant partners — what we collect</H>
      <P>Owner or manager name, phone and email; business details (restaurant name and address, FSSAI licence, and GSTIN/PAN where applicable); bank or UPI payout details; and operational data such as your menu, pricing, orders, sales and payouts.</P>
      <H>How we protect it</H>
      <P>Encryption in transit, access controls, and access-restricted storage for documents. We will notify you and the Data Protection Board of India of a breach as required by law.</P>
      <H>Your rights (Digital Personal Data Protection Act, 2023)</H>
      <P>You can access or correct your data, withdraw consent, and request deletion of your account and personal data. Partner accounts cannot be deleted from inside the app, because they are tied to order and payout records — contact our Grievance Officer (see Grievance &amp; Support) and we will action your request.</P>
      <H>Permissions</H>
      <P>You can revoke location, camera, or notification permission anytime in your device or browser settings. Core partner features — receiving orders, live tracking, and verification — may stop working if you do.</P>
    </>
  );
}

function TermsBody() {
  return (
    <>
      <H>About the service</H>
      <P>KREW is the operations app and web console for OG. It is provided to independent delivery partners, partner restaurants, and platform administrators to receive, fulfil, and manage orders.</P>
      <H>Your account</H>
      <P>Your login is personal to you. Do not share it. You are responsible for activity performed under your account, and you must keep your contact details accurate.</P>
      <H>Independent partners</H>
      <P>Delivery partners and restaurants operate as independent contractors, not employees of the platform. Nothing in these terms creates an employment relationship. Your commercial arrangement — commission, payouts, and deductions — is governed by your partner agreement.</P>
      <H>How you must work</H>
      <P>Accept and complete orders you have taken on, handle food hygienically and in line with FSSAI requirements, follow traffic and safety law while riding, and treat customers and restaurant staff respectfully.</P>
      <H>Order and status accuracy</H>
      <P>Only mark an order picked up or delivered when it has actually happened. Falsifying order status, earnings, or verification data is grounds for immediate suspension.</P>
      <H>Earnings and payouts</H>
      <P>Earnings shown in KREW are calculated from completed orders and are subject to reconciliation. Payout timing and any deductions follow your partner agreement.</P>
      <H>Payouts, fees & taxes</H>
      <P>Earnings, commissions, applicable taxes and settlement timelines are shown in KREW. Tax deductions (e.g. TDS) are applied as required by law.</P>
      <H>Suspension</H>
      <P>We may suspend or remove access for fraud, repeated cancellations, safety incidents, food-safety failures, or misuse of KREW or of customer data.</P>
      <H>Limitation of liability</H>
      <P>As a marketplace, our liability is limited to the role we play in coordinating orders, to the extent permitted by law.</P>
      <H>Governing law</H>
      <P>These terms are governed by the laws of India, with jurisdiction in the courts of Ghaziabad / Delhi NCR.</P>
    </>
  );
}

function GrievanceBody() {
  return (
    <>
      <P>In line with the Consumer Protection (E-Commerce) Rules, 2020 and the IT Rules, 2021, you can reach our Grievance Officer for any complaint about KREW, an order, your earnings, or your personal data.</P>
      <H>Grievance Officer</H>
      <P>Name: Arun Khurana</P>
      <P>Email: arunkhurana0629@gmail.com</P>
      {/* TODO (before public launch): add Phone and Address — the Consumer
          Protection (E-Commerce) Rules, 2020 require a customer-care phone
          number and the registered business address. Omitted rather than shown
          as placeholders so the pilot never renders template braces. Address
          needs incorporation first (Phase 1 in docs/legal-compliance-plan.md). */}
      <H>Response times</H>
      <P>We acknowledge complaints within 48 hours and aim to resolve them within one month of receipt.</P>
      <H>Data requests</H>
      <P>Use the same contact to access, correct, or delete your personal data, or to withdraw consent.</P>
    </>
  );
}

export default function LegalModal({
  section,
  onClose,
}: {
  section: LegalSection | null;
  onClose: () => void;
}) {
  const panelRef = useFocusTrap<HTMLDivElement>(section !== null);

  useEffect(() => {
    if (section === null) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [section, onClose]);

  if (section === null) return null;

  return (
    <div
      className="modal-overlay flex items-center justify-center p-4"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={TITLES[section]}
        className="modal-panel w-full max-w-2xl flex flex-col max-h-[85vh]"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0">
          <h2 className="text-lg font-bold text-text">{TITLES[section]}</h2>
          <button
            type="button"
            className="icon-chip w-9 h-9 rounded-xl bg-card text-sub hover:text-text"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-5 overflow-y-auto">
          <div className="flex items-start gap-2 rounded-lg border border-info/40 bg-info/10 p-3 mb-2">
            <Info size={15} className="text-info flex-shrink-0 mt-0.5" />
            <p className="text-[11.5px] text-sub font-semibold leading-snug">
              Draft for review — final wording to be confirmed by legal counsel before public launch.
            </p>
          </div>
          {section === 'privacy' && <PrivacyBody />}
          {section === 'terms' && <TermsBody />}
          {section === 'grievance' && <GrievanceBody />}
          <p className="text-[11px] text-sub italic mt-6">Last updated: pilot draft</p>
        </div>
      </div>
    </div>
  );
}

/**
 * Drop-in "Legal & Policies" card for the role Profile screens. Owns its own
 * modal state, so a screen only needs <LegalPoliciesCard />.
 */
export function LegalPoliciesCard() {
  const [section, setSection] = useState<LegalSection | null>(null);

  return (
    <>
      <div className="card overflow-hidden">
        <div className="px-5 py-3 border-b border-border">
          <p className="text-xs font-bold text-sub uppercase tracking-widest">Legal &amp; Policies</p>
        </div>
        <div className="divide-y divide-border">
          <LegalRow icon={<ShieldCheck size={16} />} label="Privacy Policy" sub="What we collect and why" onClick={() => setSection('privacy')} />
          <LegalRow icon={<FileText size={16} />} label="Terms of Service" sub="The rules for partners" onClick={() => setSection('terms')} />
          <LegalRow icon={<Info size={16} />} label="Grievance & Support" sub="Raise a complaint or data request" onClick={() => setSection('grievance')} />
        </div>
      </div>
      <LegalModal section={section} onClose={() => setSection(null)} />
    </>
  );
}

function LegalRow({
  icon,
  label,
  sub,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  sub: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 px-5 py-3.5 text-left hover:bg-card/60 transition-colors"
    >
      <span className="icon-chip w-8 h-8 rounded-lg bg-card text-sub flex-shrink-0">{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm text-text font-semibold">{label}</span>
        <span className="block text-xs text-sub">{sub}</span>
      </span>
      <ChevronRight size={16} className="text-sub flex-shrink-0" />
    </button>
  );
}
