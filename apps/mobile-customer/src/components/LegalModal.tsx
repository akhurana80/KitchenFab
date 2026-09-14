import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontWeights, letterSpacing, radius, spacing } from '../theme';
import { PressableScale } from './ui';

export type LegalSection = 'privacy' | 'terms' | 'grievance';

// NOTE: This is plain-language placeholder copy so the pilot ships with the
// disclosures the app stores (Apple/Google) and Indian law (Consumer
// Protection E-Commerce Rules 2020, IT Rules 2021, DPDP Act 2023) require.
// Final wording must be reviewed by legal counsel before public launch.
// Grievance officer name + email are filled in; phone and registered address
// are still outstanding — see the TODO in GrievanceBody below.

const TITLES: Record<LegalSection, string> = {
  privacy: 'Privacy Policy',
  terms: 'Terms of Service',
  grievance: 'Grievance & Support',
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
      <H>What we collect</H>
      <P>Your phone number, name, delivery addresses, approximate and precise location (to find nearby restaurants and enable live order tracking), and your order history.</P>
      <H>Why we collect it</H>
      <P>To create your account, take and deliver your orders, show accurate delivery estimates, provide support, and prevent fraud.</P>
      <H>Who we share it with</H>
      <P>Only as needed to fulfil your order: the restaurant you order from, the delivery partner assigned to you, and our payment processor. We do not sell your personal data.</P>
      <H>How long we keep it</H>
      <P>For as long as your account is active, and afterwards only as required for legal, tax, and accounting obligations.</P>
      <H>How we protect it</H>
      <P>We use encryption in transit, access controls, and access-restricted storage. No system is perfectly secure, but we take reasonable measures to protect your data and will notify you and the Data Protection Board of India of a breach as required by law.</P>
      <H>Children</H>
      <P>Our app is not directed to children under 18 and we do not knowingly collect their data. If we learn we have, we will delete it.</P>
      <H>Your rights (Digital Personal Data Protection Act, 2023)</H>
      <P>You can access or correct your data, withdraw consent, and request deletion of your account and personal data by contacting our Grievance Officer (see Grievance & Support).</P>
      <H>Location & notifications</H>
      <P>You can revoke location or notification permission anytime in your device settings; some features (nearby search, live tracking) may then be limited.</P>
    </>
  );
}

function TermsBody() {
  return (
    <>
      <H>About the service</H>
      <P>OG is a technology platform (a marketplace) that connects you with independent restaurants and delivery partners. We facilitate ordering, payment collection, and delivery coordination; the restaurant is responsible for the food and its quality.</P>
      <H>Orders, pricing & taxes</H>
      <P>Prices, applicable GST, delivery fee, and any platform fee are shown before you confirm. The total at checkout is what applies to your order.</P>
      <H>Payments</H>
      <P>You can pay by cash (on delivery / pickup / at counter) or by the online methods offered at checkout.</P>
      <H>Cancellations & refunds</H>
      <P>Cancellation and refund eligibility depends on the order's stage and type, and is shown to you when you cancel. Refunds for prepaid orders are issued to the original payment method.</P>
      <H>Your responsibilities</H>
      <P>Provide accurate delivery details, be reachable, and use the app lawfully. Misuse may lead to account suspension.</P>
      <H>Limitation of liability</H>
      <P>As a marketplace, our liability is limited to the role we play in facilitating your order, to the extent permitted by law.</P>
      <H>Governing law</H>
      <P>These terms are governed by the laws of India, with jurisdiction in the courts of Ghaziabad / Delhi NCR.</P>
    </>
  );
}

function GrievanceBody() {
  return (
    <>
      <P>In line with the Consumer Protection (E-Commerce) Rules, 2020 and the IT Rules, 2021, you can reach our Grievance Officer for any complaint about the app, an order, or your personal data.</P>
      <H>Grievance Officer</H>
      <P>Name: Arun Khurana</P>
      <P>Email: arunkhurana0629@gmail.com</P>
      {/* TODO (before public launch): add Phone and Address. The Consumer
          Protection (E-Commerce) Rules, 2020 require a customer-care phone
          number and the registered business address to be displayed. They are
          omitted rather than shown as {{...}} placeholders so the pilot never
          renders template braces to users. Address needs incorporation first
          (Phase 1 in docs/legal-compliance-plan.md). */}
      <H>Response times</H>
      <P>We acknowledge complaints within 48 hours and aim to resolve them within one month of receipt.</P>
      <H>Quick help</H>
      <P>For order issues you can also use “Contact Support” on your Profile screen — we typically reply within 24 hours.</P>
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
          <PressableScale haptic style={styles.closeBtn} onPress={onClose}>
            <Ionicons name="close" size={20} color={colors.text} />
          </PressableScale>
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.draftBanner}>
            <Ionicons name="information-circle-outline" size={15} color={colors.info} />
            <Text style={styles.draftText}>Draft for review — final wording to be confirmed by legal counsel before public launch.</Text>
          </View>
          {section === 'privacy' && <PrivacyBody />}
          {section === 'terms' && <TermsBody />}
          {section === 'grievance' && <GrievanceBody />}
          <Text style={styles.updated}>Last updated: pilot draft</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginTop: spacing.sm },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 17, fontWeight: fontWeights.heavy, color: colors.text, letterSpacing: letterSpacing.snug },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  scroll: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: 2 },
  draftBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    backgroundColor: colors.infoFaded, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.info + '40',
    padding: spacing.sm, marginBottom: spacing.md,
  },
  draftText: { flex: 1, fontSize: 11.5, color: colors.textSub, fontWeight: fontWeights.semibold },
  h: { fontSize: 14, fontWeight: fontWeights.heavy, color: colors.text, marginTop: spacing.md, marginBottom: 3 },
  para: { fontSize: 13.5, color: colors.textSub, lineHeight: 20 },
  updated: { fontSize: 11, color: colors.textMuted, marginTop: spacing.lg, fontStyle: 'italic' },
});
