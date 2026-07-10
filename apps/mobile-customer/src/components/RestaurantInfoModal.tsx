import React from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing, typography } from '../theme';
import { Button, PressableScale } from './ui';
import { lightImpact } from '../utils/haptics';
import type { MenuItem } from '../api';

/**
 * Zomato-style "restaurant details" sheet: address + directions, open/closed,
 * live-since, and the legal/compliance block (Legal Name, GST, FSSAI).
 * All data rides on the menu payload — no extra fetch.
 */

/** Zomato-style GST masking: state code + last 3 visible (09XXXXXXXXXX1Z3). */
function maskGst(gst?: string | null): string | null {
  if (!gst) return null;
  if (gst.length !== 15) return gst;
  return `${gst.slice(0, 2)}${'X'.repeat(10)}${gst.slice(12)}`;
}

function liveSinceYear(createdAt?: string): string | null {
  if (!createdAt) return null;
  const y = new Date(createdAt).getFullYear();
  return Number.isFinite(y) ? String(y) : null;
}

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Any menu row — they all carry the restaurant fields. */
  info: MenuItem | null;
  isClosed: boolean;
  cuisine?: string | null;
};

export function RestaurantInfoModal({ visible, onClose, info, isClosed, cuisine }: Props) {
  if (!info) return null;

  const openDirections = () => {
    lightImpact();
    const query = info.restaurant_lat && info.restaurant_lng
      ? `${info.restaurant_lat},${info.restaurant_lng}`
      : encodeURIComponent(info.restaurant_address ?? info.restaurant_name);
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`);
  };

  const gst = maskGst(info.restaurant_gst_number);
  const since = liveSinceYear(info.restaurant_created_at);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Restaurant Details</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close restaurant details">
            <Ionicons name="close" size={24} color={colors.text} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* Name + cuisine + address + directions */}
          <View style={styles.card}>
            <Text style={styles.name}>{info.restaurant_name}</Text>
            {cuisine ? <Text style={styles.cuisine}>{cuisine}</Text> : null}
            <Text style={styles.address}>{info.restaurant_address}</Text>
            <PressableScale
              style={styles.directionsBtn}
              scaleTo={0.92}
              haptic
              onPress={openDirections}
              accessibilityRole="button"
              accessibilityLabel="Get directions to this restaurant"
            >
              <Ionicons name="navigate" size={18} color={colors.primary} />
            </PressableScale>
          </View>

          {/* Open / closed + live since */}
          <View style={styles.card}>
            <View style={styles.row}>
              <Ionicons name="time-outline" size={16} color={isClosed ? colors.error : colors.success} />
              <Text style={[styles.rowText, { color: isClosed ? colors.error : colors.success, fontWeight: fontWeights.bold }]}>
                {isClosed ? 'Currently closed' : 'Open now'}
              </Text>
              <Text style={styles.rowSub}>{isClosed ? '· not accepting orders' : '· accepting orders'}</Text>
            </View>
            {since && (
              <View style={[styles.row, styles.rowDivider]}>
                <Ionicons name="phone-portrait-outline" size={16} color={colors.textSub} />
                <Text style={styles.rowText}>Live on OG since {since}</Text>
              </View>
            )}
          </View>

          {/* Legal / compliance block */}
          <View style={styles.legalBlock}>
            <Text style={styles.legalLabel}>Legal Name</Text>
            <Text style={styles.legalValue}>{info.restaurant_legal_name || info.restaurant_name}</Text>

            <Text style={styles.legalLabel}>GST Number</Text>
            <Text style={styles.legalValue}>{gst ?? 'Not provided'}</Text>

            <Text style={styles.legalLabel}>FSSAI Lic No</Text>
            <Text style={styles.legalValue}>{info.restaurant_fssai_license || 'Not provided'}</Text>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Button label="Go back to menu" size="lg" fullWidth onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  handle: {
    width: 40, height: 4, borderRadius: radius.full,
    backgroundColor: colors.borderStrong, alignSelf: 'center', marginTop: spacing.sm,
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
  },
  headerTitle: { fontSize: 17, fontWeight: fontWeights.heavy, color: colors.text, letterSpacing: letterSpacing.snug },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },

  card: {
    backgroundColor: colors.card, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.border, padding: spacing.lg,
    ...shadows.sm,
  },
  name: { fontSize: 22, fontWeight: fontWeights.black, color: colors.text, letterSpacing: letterSpacing.snug },
  cuisine: { ...typography.sm, color: colors.textSub, marginTop: 4 },
  address: { ...typography.sm, color: colors.text, marginTop: spacing.sm, lineHeight: 20 },
  directionsBtn: {
    marginTop: spacing.md, width: 44, height: 44, borderRadius: 22,
    borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primaryFaded,
    alignItems: 'center', justifyContent: 'center',
  },

  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.xs },
  rowText: { fontSize: 14.5, color: colors.text, fontWeight: fontWeights.semibold },
  rowSub: { ...typography.sm, color: colors.textMuted },

  legalBlock: { paddingHorizontal: spacing.xs, gap: 2 },
  legalLabel: { ...typography.sm, color: colors.textMuted, marginTop: spacing.md },
  legalValue: { fontSize: 15, color: colors.textSub, fontWeight: fontWeights.semibold, letterSpacing: 0.3 },

  footer: { padding: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border },
});
