import React, { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, type as t } from "../theme";
import { Card, FadeSlideIn, PressableScale, SectionLabel } from "./ui";

export type LegalSection = "privacy" | "terms" | "grievance";

// NOTE: Plain-language placeholder copy so the pilot ships with the disclosures
// Indian law requires (Consumer Protection E-Commerce Rules 2020, IT Rules 2021,
// DPDP Act 2023). Final wording must be reviewed by legal counsel before public
// launch. This is the KREW (partner-side) text — drivers, restaurant staff and
// admins — and is deliberately different from OG's customer-facing copy in
// apps/mobile-customer/src/components/LegalModal.tsx. Keep the two in step when
// either changes; the grievance officer details must be identical in both.

const TITLES: Record<LegalSection, string> = {
  privacy: "Privacy Policy",
  terms: "Terms of Service",
  grievance: "Grievance & Support",
};

function P({ children }: { children: React.ReactNode }) {
  return <Text style={styles.para}>{children}</Text>;
}
function H({ children }: { children: React.ReactNode }) {
  return <Text style={styles.h}>{children}</Text>;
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
      <P>You can access or correct your data, withdraw consent, and request deletion of your account and personal data. Partner accounts cannot be deleted from inside the app, because they are tied to order and payout records — contact our Grievance Officer (see Grievance & Support) and we will action your request.</P>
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
          as {{...}} placeholders so the pilot never renders template braces.
          Address needs incorporation first (Phase 1 in
          docs/legal-compliance-plan.md). Keep identical to OG's LegalModal. */}
      <H>Response times</H>
      <P>We acknowledge complaints within 48 hours and aim to resolve them within one month of receipt.</P>
      <H>Data requests</H>
      <P>Use the same contact to access, correct, or delete your personal data, or to withdraw consent.</P>
    </>
  );
}

export function LegalModal({
  visible,
  section,
  onClose,
}: {
  visible: boolean;
  section: LegalSection;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{TITLES[section]}</Text>
          <PressableScale haptic="light" style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeTxt}>✕</Text>
          </PressableScale>
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.draftBanner}>
            <Text style={styles.draftText}>Draft for review — final wording to be confirmed by legal counsel before public launch.</Text>
          </View>
          {section === "privacy" && <PrivacyBody />}
          {section === "terms" && <TermsBody />}
          {section === "grievance" && <GrievanceBody />}
          <Text style={styles.updated}>Last updated: pilot draft</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

/**
 * Drop-in "Legal & Policies" block for the role Profile screens. Owns its own
 * modal state so each screen only needs <LegalPoliciesCard index={n} />.
 */
export function LegalPoliciesCard({ index = 0 }: { index?: number }) {
  const [section, setSection] = useState<LegalSection | null>(null);

  return (
    <>
      <FadeSlideIn index={index}>
        <SectionLabel line>Legal & Policies</SectionLabel>
        <Card unpadded style={styles.card}>
          <LegalRow icon="🛡️" label="Privacy Policy" sub="What we collect and why" onPress={() => setSection("privacy")} />
          <LegalRow icon="📄" label="Terms of Service" sub="The rules for partners" onPress={() => setSection("terms")} />
          <LegalRow icon="⚖️" label="Grievance & Support" sub="Raise a complaint or data request" onPress={() => setSection("grievance")} last />
        </Card>
      </FadeSlideIn>
      <LegalModal visible={section !== null} section={section ?? "privacy"} onClose={() => setSection(null)} />
    </>
  );
}

function LegalRow({
  icon,
  label,
  sub,
  onPress,
  last,
}: {
  icon: string;
  label: string;
  sub: string;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <PressableScale haptic="selection" onPress={onPress}>
      <View style={[styles.row, last && { borderBottomWidth: 0 }]}>
        <Text style={styles.rowIcon}>{icon}</Text>
        <View style={styles.rowText}>
          <Text style={styles.rowLabel}>{label}</Text>
          <Text style={styles.rowSub}>{sub}</Text>
        </View>
        <Text style={styles.chevron}>›</Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderLight, marginTop: 8 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderLight,
  },
  headerTitle: { ...t.title, fontSize: 17 },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  closeTxt: { color: colors.text, fontSize: 15, fontWeight: "700" },
  scroll: { flex: 1 },
  content: { padding: 20, paddingBottom: 48, gap: 2 },
  draftBanner: {
    backgroundColor: colors.info + "1A",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.info + "40",
    padding: 12,
    marginBottom: 14,
  },
  draftText: { fontSize: 11.5, color: colors.sub, fontWeight: "600", lineHeight: 16 },
  h: { fontSize: 14, fontWeight: "800", color: colors.text, marginTop: 16, marginBottom: 3 },
  para: { fontSize: 13.5, color: colors.sub, lineHeight: 20 },
  updated: { fontSize: 11, color: colors.sub, marginTop: 20, fontStyle: "italic" },
  card: { marginBottom: 24, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderLight,
  },
  rowIcon: { fontSize: 18 },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { color: colors.text, fontSize: 14, fontWeight: "600" },
  rowSub: { color: colors.sub, fontSize: 11.5 },
  chevron: { color: colors.sub, fontSize: 18, fontWeight: "300" },
});
