import React from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, alpha } from "../theme";
import { PressableScale } from "./ui";

export type LegalSection = "privacy" | "terms" | "grievance";
export type PartnerRole = "driver" | "restaurant";

// NOTE: Plain-language placeholder copy so the KREW partner app ships with the
// disclosures the app stores (Apple/Google) and Indian law (Consumer Protection
// E-Commerce Rules 2020, IT Rules 2021, DPDP Act 2023) require. This app is used
// by delivery partners AND restaurant partners, and — unlike the OG customer app
// — collects background location (drivers on duty) and KYC / bank details, which
// must be disclosed. Final wording must be reviewed by legal counsel before
// public launch. Replace {{...}} grievance details with the registered entity's
// info. The full cross-app policy lives at ogapp.in/privacy.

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

function DriverPrivacy() {
  return (
    <>
      <H>What we collect</H>
      <P>Your phone number and name; your identity documents for verification (full name as per Aadhaar, the last 4 digits of your Aadhaar number, images of your Aadhaar front and back, and a selfie); your payout details (UPI ID and/or the last 4 digits of your bank account); and your precise location.</P>
      <H>Background location</H>
      <P>While you are logged in and on active duty, KREW collects your location in the background (even when the app is not open on screen) to assign nearby orders, provide navigation, and let the customer and restaurant track the live delivery. Collection stops when you go off duty or log out. We do not track you off duty.</P>
      <H>Why we collect it</H>
      <P>To verify your identity, assign and navigate deliveries, calculate and pay your earnings, provide support, and prevent fraud.</P>
      <H>Camera & photos</H>
      <P>Used to capture your KYC documents, profile photo, and (where enabled) proof-of-delivery images.</P>
    </>
  );
}

function RestaurantPrivacy() {
  return (
    <>
      <H>What we collect</H>
      <P>Owner/manager name, phone and email; business details (restaurant name and address, FSSAI licence, and GSTIN/PAN where applicable); bank/UPI payout details; and operational data such as your menu, pricing, orders, sales and payouts.</P>
      <H>Why we collect it</H>
      <P>To onboard and verify your business, run your menu and orders, settle payments, generate invoices and reports, provide support, and meet tax and legal obligations.</P>
      <H>Camera & photos</H>
      <P>Used to upload your menu and dish photos.</P>
    </>
  );
}

function SharedPrivacyTail() {
  return (
    <>
      <H>Who we share it with</H>
      <P>Only as needed to run the service: for an active order, the relevant customer, restaurant and delivery partner; our payment processor for settlements; and service providers (hosting, maps, notifications) under contract. We do not sell your personal data.</P>
      <H>How long we keep it</H>
      <P>For as long as your account is active, and afterwards only as required for legal, tax and accounting obligations.</P>
      <H>How we protect it</H>
      <P>Encryption in transit, access controls, and access-restricted storage for documents. We will notify you and the Data Protection Board of India of a breach as required by law.</P>
      <H>Your rights (Digital Personal Data Protection Act, 2023)</H>
      <P>You can access or correct your data, withdraw consent, and request deletion of your account and personal data by contacting our Grievance Officer (see Grievance & Support). You can revoke location, camera or notification permission anytime in device settings; some features may then be limited.</P>
      <H>Full policy</H>
      <P>The complete privacy policy for OG and KREW is available at ogapp.in/privacy.</P>
    </>
  );
}

function PrivacyBody({ role }: { role?: PartnerRole }) {
  return (
    <>
      {role !== "restaurant" && (
        <>
          {!role && <Text style={styles.roleTag}>Delivery partners</Text>}
          <DriverPrivacy />
        </>
      )}
      {role !== "driver" && (
        <>
          <Text style={styles.roleTag}>Restaurant partners</Text>
          <RestaurantPrivacy />
        </>
      )}
      <SharedPrivacyTail />
    </>
  );
}

function TermsBody() {
  return (
    <>
      <H>About the service</H>
      <P>KREW is the partner app for the OG marketplace. Delivery partners and restaurant partners are independent contractors, not employees. KREW facilitates order assignment, coordination, and settlement of your earnings/payouts.</P>
      <H>Your responsibilities</H>
      <P>Provide accurate identity, business and bank details; keep required licences valid; fulfil accepted orders honestly and safely; and use the app lawfully. Misuse may lead to suspension.</P>
      <H>Payouts, fees & taxes</H>
      <P>Earnings, commissions, applicable taxes and settlement timelines are shown in the app. Tax deductions (e.g. TDS) are applied as required by law.</P>
      <H>Limitation of liability</H>
      <P>As a marketplace, our liability is limited to the role we play in facilitating orders and settlements, to the extent permitted by law.</P>
      <H>Governing law</H>
      <P>These terms are governed by the laws of India, with jurisdiction in the courts of Ghaziabad / Delhi NCR.</P>
    </>
  );
}

function GrievanceBody() {
  return (
    <>
      <P>In line with the Consumer Protection (E-Commerce) Rules, 2020 and the IT Rules, 2021, you can reach our Grievance Officer for any complaint about the app, an order, a payout, or your personal data.</P>
      <H>Grievance Officer</H>
      <P>Name: {"{{GRIEVANCE_OFFICER_NAME}}"}</P>
      <P>Email: grievance@ogapp.in</P>
      <P>Phone: {"{{+91-XXXXXXXXXX}}"}</P>
      <P>Address: {"{{Registered business address}}"}</P>
      <H>Response times</H>
      <P>We acknowledge complaints within 48 hours and aim to resolve them within one month of receipt.</P>
      <H>Quick help</H>
      <P>For day-to-day issues you can also use in-app support — we typically reply within 24 hours.</P>
    </>
  );
}

export function LegalModal({
  visible,
  section,
  role,
  onClose,
}: {
  visible: boolean;
  section: LegalSection;
  role?: PartnerRole;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{TITLES[section]}</Text>
          <PressableScale haptic="light" style={styles.closeBtn} onPress={onClose}>
            <Ionicons name="close" size={20} color={colors.text} />
          </PressableScale>
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.draftBanner}>
            <Ionicons name="information-circle-outline" size={15} color={colors.info} />
            <Text style={styles.draftText}>Draft for review — final wording to be confirmed by legal counsel before public launch.</Text>
          </View>
          {section === "privacy" && <PrivacyBody role={role} />}
          {section === "terms" && <TermsBody />}
          {section === "grievance" && <GrievanceBody />}
          <Text style={styles.updated}>Last updated: 14 September 2026 · pilot draft</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginTop: spacing.sm },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 17, fontWeight: "800", color: colors.text, letterSpacing: -0.2 },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.card },
  scroll: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: 2 },
  draftBanner: {
    flexDirection: "row", alignItems: "center", gap: spacing.xs,
    backgroundColor: alpha(colors.info, "1A"), borderRadius: radius.sm,
    borderWidth: 1, borderColor: alpha(colors.info, "40"),
    padding: spacing.sm, marginBottom: spacing.md,
  },
  draftText: { flex: 1, fontSize: 11.5, color: colors.sub, fontWeight: "600" },
  roleTag: { fontSize: 11, fontWeight: "800", color: colors.brand, letterSpacing: 0.4, textTransform: "uppercase", marginTop: spacing.md },
  h: { fontSize: 14, fontWeight: "800", color: colors.text, marginTop: spacing.md, marginBottom: 3 },
  para: { fontSize: 13.5, color: colors.sub, lineHeight: 20 },
  updated: { fontSize: 11, color: colors.muted, marginTop: spacing.lg, fontStyle: "italic" },
});
