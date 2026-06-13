import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Clipboard, Image, Pressable, RefreshControl,
  ScrollView, Share, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { api, Offer, RewardsPoints } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { showToast } from '../../components/Toast';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing, typography } from '../../theme';
import { Button, Card, FadeSlideIn, PressableScale } from '../../components/ui';
import { EarnAnywhereStrip } from '../../components/EarnAnywhereStrip';
import { selectionTap, successFeedback } from '../../utils/haptics';

// ── Tier system ──────────────────────────────────────────────────────────────

type Tier = 'bronze' | 'silver' | 'gold' | 'platinum';

const TIERS: Record<Tier, {
  label: string; emoji: string; color: string; faded: string;
  min: number; next: number | null; benefits: string[];
}> = {
  bronze: {
    label: 'Bronze', emoji: '🥉', color: colors.tierBronze, faded: colors.tierBronzeFaded,
    min: 0, next: 500,
    benefits: ['1 pt per ₹10 spent', 'Birthday bonus (50 pts)', 'Access to member deals'],
  },
  silver: {
    label: 'Silver', emoji: '🥈', color: colors.tierSilver, faded: colors.tierSilverFaded,
    min: 500, next: 2000,
    benefits: ['1.5 pts per ₹10 spent', '2 free deliveries / month', 'Priority customer support', 'Early access to new dishes'],
  },
  gold: {
    label: 'Gold', emoji: '🥇', color: colors.tierGold, faded: colors.tierGoldFaded,
    min: 2000, next: 5000,
    benefits: ['2 pts per ₹10 spent', 'Unlimited free delivery', 'Monthly mystery reward', 'Exclusive menu access', 'Personal chef notes'],
  },
  platinum: {
    label: 'Platinum', emoji: '💎', color: colors.tierPlatinum, faded: colors.tierPlatinumFaded,
    min: 5000, next: null,
    benefits: ['3 pts per ₹10 spent', 'Free delivery + priority lane', 'Quarterly dining experience', 'Direct chef hotline', 'Dedicated account manager', 'Exclusive events invite'],
  },
};

const TIER_ORDER: Tier[] = ['bronze', 'silver', 'gold', 'platinum'];

const REDEEM_ITEMS = [
  { id: '1', icon: 'bicycle-outline' as const, label: 'Free Delivery', sub: '1 order', pts: 50, accent: colors.info },
  { id: '2', icon: 'pricetag-outline' as const, label: '₹20 Off', sub: 'Any order', pts: 100, accent: colors.success },
  { id: '3', icon: 'pricetag-outline' as const, label: '₹50 Off', sub: 'Min. ₹300', pts: 200, accent: colors.success },
  { id: '4', icon: 'cafe-outline' as const, label: 'Free Dessert', sub: '~₹80 value', pts: 300, accent: colors.accentPurple },
  { id: '5', icon: 'pricetag-outline' as const, label: '₹100 Off', sub: 'Min. ₹500', pts: 450, accent: colors.primary },
  { id: '6', icon: 'restaurant-outline' as const, label: 'Free Meal', sub: 'Up to ₹250', pts: 800, accent: colors.primary },
  { id: '7', icon: 'star-outline' as const, label: 'Double Points', sub: 'On next order', pts: 350, accent: colors.warning },
  { id: '8', icon: 'gift-outline' as const, label: 'Surprise Box', sub: "Chef's choice", pts: 1200, accent: colors.accentPink },
];

// ── QR Code renderer (pure-JS, no native libs needed) ───────────────────────

function QRCodeView({ value, size }: { value: string; size: number }) {
  const [matrix, setMatrix] = useState<{ data: Uint8ClampedArray; sz: number } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const QR = require('qrcode');
        const qr = QR.create(value || 'AMBER', { errorCorrectionLevel: 'M' });
        setMatrix({ data: qr.modules.data, sz: qr.modules.size });
      } catch {}
    })();
  }, [value]);

  if (!matrix) {
    return (
      <View style={{ width: size, height: size, backgroundColor: 'white', borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color="black" size="small" />
      </View>
    );
  }

  const cell = size / matrix.sz;
  return (
    <View style={{ width: size, height: size, backgroundColor: 'white', borderRadius: radius.sm, overflow: 'hidden' }}>
      {Array.from({ length: matrix.sz }, (_, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {Array.from({ length: matrix.sz }, (_, c) => (
            <View
              key={c}
              style={{ width: cell, height: cell, backgroundColor: matrix.data[r * matrix.sz + c] ? 'black' : 'white' }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

// ── Inner tab: Redeem ────────────────────────────────────────────────────────

function RedeemTab({ points }: { points: number }) {
  function handleRedeem(item: typeof REDEEM_ITEMS[0]) {
    if (points < item.pts) {
      showToast({ message: `You need ${item.pts - points} more points`, type: 'error' });
      return;
    }
    Alert.alert(
      `Redeem ${item.label}?`,
      `This will use ${item.pts} pts from your balance.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Redeem', onPress: () => { successFeedback(); showToast({ message: `${item.label} coupon added to your account!`, type: 'success' }); } },
      ]
    );
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={tab.content}>
      <View style={tab.balanceRow}>
        <Ionicons name="star" size={16} color={colors.primary} />
        <Text style={tab.balancePts}>{points.toLocaleString()} pts available</Text>
      </View>

      <View style={tab.grid}>
        {REDEEM_ITEMS.map((item, i) => {
          const canAfford = points >= item.pts;
          return (
            <FadeSlideIn key={item.id} delay={Math.min(i, 8) * 60} style={tab.redeemCardWrap}>
              <PressableScale haptic scaleTo={0.96} onPress={() => handleRedeem(item)}>
                <Card elevation="sm" style={[tab.redeemCard, !canAfford && tab.redeemCardDim]}>
                  <View style={[tab.redeemIconWrap, { backgroundColor: canAfford ? `${item.accent}20` : colors.surface }]}>
                    <Ionicons name={item.icon} size={22} color={canAfford ? item.accent : colors.textMuted} />
                  </View>
                  <Text style={[tab.redeemLabel, !canAfford && { color: colors.textMuted }]}>{item.label}</Text>
                  <Text style={tab.redeemSub}>{item.sub}</Text>
                  <View style={[tab.redeemPtsBadge, { backgroundColor: canAfford ? `${item.accent}18` : colors.surface }]}>
                    <Ionicons name="star" size={9} color={canAfford ? item.accent : colors.textMuted} />
                    <Text style={[tab.redeemPtsText, { color: canAfford ? item.accent : colors.textMuted }]}>
                      {item.pts} pts
                    </Text>
                  </View>
                </Card>
              </PressableScale>
            </FadeSlideIn>
          );
        })}
      </View>
    </ScrollView>
  );
}

// ── Inner tab: My Status ─────────────────────────────────────────────────────

function StatusTab({ rewardsData }: { rewardsData: RewardsPoints | null }) {
  const points = rewardsData?.points ?? 0;
  const currentTier = rewardsData?.tier ?? 'bronze';
  const cfg = TIERS[currentTier];
  const nextThreshold = cfg.next;
  const progress = nextThreshold != null
    ? Math.min(1, (points - cfg.min) / (nextThreshold - cfg.min))
    : 1;

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={tab.content}>
      {/* Current tier card */}
      <FadeSlideIn>
      <View style={[tab.tierCard, { borderColor: cfg.color, backgroundColor: cfg.faded, shadowColor: cfg.color }]}>
        <Text style={tab.tierEmoji}>{cfg.emoji}</Text>
        <Text style={[tab.tierLabel, { color: cfg.color }]}>{cfg.label} Member</Text>
        <Text style={tab.tierPts}>{points.toLocaleString()} pts</Text>

        {nextThreshold != null ? (
          <>
            <View style={tab.progressBar}>
              <View style={[tab.progressFill, { width: `${progress * 100}%` as any, backgroundColor: cfg.color }]} />
            </View>
            <Text style={tab.progressHint}>
              {rewardsData?.pointsToNextTier ?? 0} pts to{' '}
              <Text style={{ color: TIERS[TIER_ORDER[TIER_ORDER.indexOf(currentTier) + 1]].color, fontWeight: fontWeights.heavy }}>
                {TIERS[TIER_ORDER[TIER_ORDER.indexOf(currentTier) + 1]].label}
              </Text>
            </Text>
          </>
        ) : (
          <Text style={[tab.progressHint, { color: cfg.color }]}>You're at the highest tier! 🎉</Text>
        )}
      </View>
      </FadeSlideIn>

      {/* Current benefits */}
      <FadeSlideIn delay={60}>
      <View style={tab.section}>
        <Text style={tab.sectionTitle}>Your {cfg.label} Benefits</Text>
        {cfg.benefits.map((b, i) => (
          <View key={i} style={tab.benefitRow}>
            <View style={[tab.benefitDot, { backgroundColor: cfg.color }]} />
            <Text style={tab.benefitText}>{b}</Text>
          </View>
        ))}
      </View>
      </FadeSlideIn>

      {/* All tiers roadmap */}
      <FadeSlideIn delay={120}>
      <View style={tab.section}>
        <Text style={tab.sectionTitle}>Status Roadmap</Text>
        {TIER_ORDER.map((tier, i) => {
          const t = TIERS[tier];
          const isActive = tier === currentTier;
          const isPast = TIER_ORDER.indexOf(tier) < TIER_ORDER.indexOf(currentTier);
          return (
            <View key={tier} style={[tab.roadmapRow, isActive && { backgroundColor: t.faded, borderColor: t.color, borderWidth: 1.5 }]}>
              <Text style={[tab.roadmapEmoji, (isPast || isActive) ? {} : { opacity: 0.4 }]}>{t.emoji}</Text>
              <View style={tab.roadmapInfo}>
                <Text style={[tab.roadmapName, { color: (isPast || isActive) ? t.color : colors.textMuted }]}>{t.label}</Text>
                <Text style={tab.roadmapRange}>
                  {t.next != null ? `${t.min.toLocaleString()}–${(t.next - 1).toLocaleString()} pts` : `${t.min.toLocaleString()}+ pts`}
                </Text>
              </View>
              {isPast && <Ionicons name="checkmark-circle" size={20} color={colors.success} />}
              {isActive && <View style={[tab.activePip, { backgroundColor: t.color }]} />}
            </View>
          );
        })}
      </View>
      </FadeSlideIn>

      <HistorySection history={rewardsData?.history ?? []} />
    </ScrollView>
  );
}

// ── Point history helper ──────────────────────────────────────────────────────

const REASON_LABELS: Record<string, string> = {
  order: 'Order completed',
  review: 'Review submitted',
  scan: 'QR scan at restaurant',
  birthday: 'Birthday bonus',
  referral_given: 'Friend joined via referral',
  referral_received: 'Welcome referral bonus',
};

function HistorySection({ history }: { history: RewardsPoints['history'] }) {
  if (!history || history.length === 0) return null;
  return (
    <View style={tab.section}>
      <Text style={tab.sectionTitle}>Points History</Text>
      {history.map(item => (
        <View key={item.id} style={tab.historyRow}>
          <View style={[tab.historyDot, { backgroundColor: item.points > 0 ? colors.success : colors.error }]} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={tab.historyLabel}>{item.note || REASON_LABELS[item.reason] || item.reason}</Text>
            <Text style={tab.historyDate}>{new Date(item.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
          </View>
          <Text style={[tab.historyPts, { color: item.points > 0 ? colors.success : colors.error }]}>
            {item.points > 0 ? '+' : ''}{item.points} pts
          </Text>
        </View>
      ))}
    </View>
  );
}

// ── Inner tab: My Rewards (banner style) ────────────────────────────────────

const BANNER_COLORS = [
  { bg: 'rgba(245,158,11,0.18)', border: colors.primary, text: colors.primary },
  { bg: 'rgba(59,130,246,0.18)', border: colors.info, text: colors.info },
  { bg: 'rgba(34,197,94,0.18)', border: colors.success, text: colors.success },
  { bg: 'rgba(168,85,247,0.18)', border: colors.accentPurple, text: colors.accentPurple },
];

function MyRewardsTab({ offers }: { offers: Offer[] }) {
  if (offers.length === 0) {
    return (
      <View style={tab.emptyWrap}>
        <Text style={{ fontSize: 48 }}>🎁</Text>
        <Text style={tab.emptyTitle}>No rewards yet</Text>
        <Text style={tab.emptySub}>Place orders to earn rewards and coupons</Text>
      </View>
    );
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={tab.content}>
      {offers.map((o, idx) => {
        const style = BANNER_COLORS[idx % BANNER_COLORS.length];
        const valueText = o.discount_type === 'percent'
          ? `${o.discount_value}% OFF`
          : `₹${Math.round(o.discount_value)} OFF`;
        return (
          <FadeSlideIn key={o.id} delay={Math.min(idx, 8) * 60}>
          <View style={[tab.bannerCard, { backgroundColor: style.bg, borderColor: style.border }]}>
            <View style={tab.bannerLeft}>
              <View style={[tab.bannerValueBadge, { backgroundColor: style.border }]}>
                <Text style={tab.bannerValueText}>{valueText}</Text>
              </View>
              <Text style={tab.bannerTitle}>{o.title}</Text>
              {o.min_order_paise > 0 && (
                <Text style={tab.bannerMin}>Min. order ₹{Math.round(o.min_order_paise / 100)}</Text>
              )}
            </View>
            <View style={tab.bannerRight}>
              <View style={[tab.bannerCodeBox, { borderColor: style.border }]}>
                <Text style={[tab.bannerCodeLabel, { color: style.text }]}>CODE</Text>
                <Text style={[tab.bannerCode, { color: style.text }]}>{o.code}</Text>
              </View>
              <Text style={[tab.bannerUseBtn, { color: style.text }]}>Use at checkout →</Text>
            </View>
          </View>
          </FadeSlideIn>
        );
      })}

      {/* Static bonus rewards */}
      {[
        { icon: '🎂', title: 'Birthday Bonus', sub: '50 free points on your birthday', badge: 'AUTO' },
        { icon: '👥', title: 'Refer a Friend', sub: 'You both get ₹100 credit', badge: 'REFER' },
        { icon: '⭐', title: 'Review Reward', sub: '10 pts for every verified review', badge: '10 PTS' },
      ].map((r, i) => (
        <View key={i} style={tab.staticRewardRow}>
          <Text style={{ fontSize: 28 }}>{r.icon}</Text>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={tab.staticRewardTitle}>{r.title}</Text>
            <Text style={tab.staticRewardSub}>{r.sub}</Text>
          </View>
          <View style={tab.staticRewardBadge}>
            <Text style={tab.staticRewardBadgeText}>{r.badge}</Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

// ── Inner tab: Upload Receipt ────────────────────────────────────────────────

function UploadTab() {
  const [image, setImage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function pickImage() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      showToast({ message: 'Gallery access required', type: 'error' });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
      base64: true,
    });
    if (!result.canceled && result.assets[0]) {
      setImage(result.assets[0].uri);
      setSubmitted(false);
    }
  }

  async function takePhoto() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      showToast({ message: 'Camera access required', type: 'error' });
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      quality: 0.7,
      base64: true,
    });
    if (!result.canceled && result.assets[0]) {
      setImage(result.assets[0].uri);
      setSubmitted(false);
    }
  }

  async function submit() {
    if (!image) return;
    setSubmitting(true);
    try {
      await api.submitReceipt({ imageBase64: 'pending', restaurantName: undefined });
      setSubmitted(true);
      successFeedback();
      showToast({ message: 'Receipt submitted! Points added within 24 hrs', type: 'success' });
    } catch {
      showToast({ message: 'Submission failed. Try again.', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={tab.content}>
      {/* Instructions */}
      <View style={tab.uploadInfoCard}>
        <Ionicons name="receipt-outline" size={28} color={colors.primary} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={tab.uploadInfoTitle}>Upload Any Food Receipt</Text>
          <Text style={tab.uploadInfoSub}>
            Eat anywhere? Upload the receipt and earn bonus points. Our team reviews within 24 hours.
          </Text>
        </View>
      </View>

      {/* How it works */}
      <View style={tab.section}>
        <Text style={tab.sectionTitle}>How it works</Text>
        {[
          { step: '1', text: 'Take a photo of your restaurant receipt' },
          { step: '2', text: 'We verify the purchase and restaurant' },
          { step: '3', text: 'Bonus points land in your account within 24 hrs' },
        ].map(s => (
          <View key={s.step} style={tab.stepRow}>
            <View style={tab.stepBubble}>
              <Text style={tab.stepNum}>{s.step}</Text>
            </View>
            <Text style={tab.stepText}>{s.text}</Text>
          </View>
        ))}
      </View>

      {/* Image picker */}
      {image ? (
        <View style={tab.imagePreviewWrap}>
          <Image source={{ uri: image }} style={tab.imagePreview} resizeMode="cover" />
          <Pressable style={tab.imageClear} onPress={() => { setImage(null); setSubmitted(false); }}>
            <Ionicons name="close-circle" size={26} color={colors.error} />
          </Pressable>
        </View>
      ) : (
        <View style={tab.pickRow}>
          <PressableScale haptic style={tab.pickBtn} onPress={takePhoto}>
            <Ionicons name="camera-outline" size={24} color={colors.primary} />
            <Text style={tab.pickBtnText}>Camera</Text>
          </PressableScale>
          <PressableScale haptic style={tab.pickBtn} onPress={pickImage}>
            <Ionicons name="images-outline" size={24} color={colors.primary} />
            <Text style={tab.pickBtnText}>Gallery</Text>
          </PressableScale>
        </View>
      )}

      {image && !submitted && (
        <Button
          label="Submit for Review"
          size="lg"
          fullWidth
          loading={submitting}
          onPress={submit}
        />
      )}

      {submitted && (
        <View style={tab.submittedBanner}>
          <Ionicons name="checkmark-circle" size={22} color={colors.success} />
          <Text style={tab.submittedText}>Receipt under review — points coming soon!</Text>
        </View>
      )}
    </ScrollView>
  );
}

// ── Main screen ──────────────────────────────────────────────────────────────

type InnerTab = 'redeem' | 'status' | 'rewards' | 'upload';

const INNER_TABS: { key: InnerTab; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'redeem', label: 'Redeem', icon: 'gift-outline' },
  { key: 'status', label: 'My Status', icon: 'trophy-outline' },
  { key: 'rewards', label: 'My Rewards', icon: 'star-outline' },
  { key: 'upload', label: 'Upload', icon: 'cloud-upload-outline' },
];

export default function RewardsScreen() {
  const { userId, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<InnerTab>('redeem');
  const [rewardsData, setRewardsData] = useState<RewardsPoints | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [claimingBirthday, setClaimingBirthday] = useState(false);

  const load = useCallback(async () => {
    const [rRes, oRes] = await Promise.allSettled([
      api.getRewardsPoints(),
      api.marketplaceOffers(),
    ]);
    if (rRes.status === 'fulfilled') setRewardsData(rRes.value);
    if (oRes.status === 'fulfilled') setOffers(oRes.value);
  }, []);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load().finally(() => setRefreshing(false));
  }, [load]);

  const points = rewardsData?.points ?? 0;
  const tier = rewardsData?.tier ?? 'bronze';
  const tierCfg = TIERS[tier];
  const displayName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || 'Member';
  const qrValue = useMemo(() => `AMBER:${userId || 'GUEST'}`, [userId]);
  const referralCode = rewardsData?.referralCode ?? null;
  const birthdayClaimable = rewardsData?.birthdayClaimable ?? false;

  async function claimBirthday() {
    setClaimingBirthday(true);
    try {
      const res = await api.claimBirthdayBonus();
      showToast({ message: res.message, type: 'success' });
      load();
    } catch (e) {
      showToast({ message: e instanceof Error ? e.message : 'Could not claim bonus', type: 'error' });
    } finally {
      setClaimingBirthday(false);
    }
  }

  function shareReferral() {
    if (!referralCode) return;
    Share.share({ message: `Use my referral code ${referralCode} on OG 🔥 and we both get bonus points! 🎉` });
  }

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <ScrollView
        stickyHeaderIndices={[1]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* ── Birthday banner ── */}
        {birthdayClaimable && (
          <Pressable
            style={s.birthdayBanner}
            onPress={claimBirthday}
            disabled={claimingBirthday}
          >
            <Text style={s.birthdayEmoji}>🎂</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.birthdayTitle}>Happy Birthday! Claim your 50 pts</Text>
              <Text style={s.birthdaySub}>Tap to collect your annual birthday bonus</Text>
            </View>
            {claimingBirthday
              ? <ActivityIndicator size="small" color={colors.primary} />
              : <Ionicons name="gift-outline" size={22} color={colors.primary} />}
          </Pressable>
        )}

        {/* ── QR Card ── */}
        <View style={s.qrCardWrap}>
          <View style={s.qrCard}>
            {/* Card header */}
            <View style={s.cardHeader}>
              <View style={s.cardHeaderLeft}>
                <View style={s.logoMark}>
                  <Ionicons name="flame" size={14} color={colors.primary} />
                </View>
                <Text style={s.cardBrand}>AMBER REWARDS</Text>
              </View>
              <View style={[s.tierPill, { backgroundColor: tierCfg.faded, borderColor: tierCfg.color }]}>
                <Text style={s.tierPillText}>{tierCfg.emoji} {tierCfg.label}</Text>
              </View>
            </View>

            {/* QR + info layout */}
            <View style={s.cardBody}>
              <View style={s.qrWrap}>
                <QRCodeView value={qrValue} size={120} />
                <Text style={s.qrHint}>Scan to earn pts</Text>
              </View>

              <View style={s.cardInfo}>
                <Text style={s.cardName} numberOfLines={2}>{displayName}</Text>
                <View style={s.ptsRow}>
                  <Ionicons name="star" size={18} color={colors.primary} />
                  <Text style={s.ptsValue}>
                    {loading ? '—' : points.toLocaleString()}
                  </Text>
                  <Text style={s.ptsLabel}>pts</Text>
                </View>
                {rewardsData?.nextTierThreshold != null && (
                  <Text style={s.ptsToNext}>
                    {rewardsData.pointsToNextTier} to {TIERS[TIER_ORDER[TIER_ORDER.indexOf(tier) + 1]]?.label}
                  </Text>
                )}
                {(rewardsData?.earnEvents ?? 0) > 0 && (
                  <View style={s.ordersChip}>
                    <Ionicons name="bag-check-outline" size={11} color={colors.textMuted} />
                    <Text style={s.ordersChipText}>{rewardsData!.earnEvents} earn events</Text>
                  </View>
                )}
                {referralCode && (
                  <Pressable style={s.referralRow} onPress={shareReferral}>
                    <View style={s.referralCodeBox}>
                      <Text style={s.referralCodeText}>{referralCode}</Text>
                    </View>
                    <Ionicons name="share-social-outline" size={14} color={colors.primary} />
                  </Pressable>
                )}
              </View>
            </View>
          </View>

          {/* Unified rewards strip */}
          <View style={{ marginTop: spacing.md }}>
            <EarnAnywhereStrip />
          </View>
        </View>

        {/* ── Tab bar (sticky) ── */}
        <View style={s.tabBarWrap}>
          <View style={s.tabBar}>
            {INNER_TABS.map(t => {
              const active = t.key === activeTab;
              return (
                <Pressable key={t.key} style={[s.tabItem, active && s.tabItemActive]} onPress={() => setActiveTab(t.key)}>
                  <Ionicons
                    name={t.icon}
                    size={18}
                    color={active ? colors.primary : colors.textMuted}
                  />
                  <Text style={[s.tabLabel, active && s.tabLabelActive]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* ── Tab content ── */}
        <View style={s.tabContent}>
          {activeTab === 'redeem' && <RedeemTab points={points} />}
          {activeTab === 'status' && <StatusTab rewardsData={rewardsData} />}
          {activeTab === 'rewards' && <MyRewardsTab offers={offers} />}
          {activeTab === 'upload' && <UploadTab />}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ── Shared inner-tab styles ───────────────────────────────────────────────────

const tab = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: 60 },

  // Redeem
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center', marginBottom: -spacing.sm },
  balancePts: { fontSize: 14, fontWeight: '800', color: colors.primary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  redeemCardWrap: { width: '48%' },
  redeemCard: {
    width: '100%', backgroundColor: colors.card, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: spacing.sm,
    alignItems: 'flex-start',
  },
  redeemCardDim: { opacity: 0.55 },
  redeemIconWrap: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  redeemLabel: { fontSize: 13, fontWeight: '800', color: colors.text },
  redeemSub: { ...typography.xs, color: colors.textMuted, marginTop: -4 },
  redeemPtsBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3 },
  redeemPtsText: { fontSize: 11, fontWeight: '800' },

  // Status
  tierCard: {
    backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 2,
    padding: spacing.xl, alignItems: 'center', gap: spacing.sm,
  },
  tierEmoji: { fontSize: 48 },
  tierLabel: { fontSize: 22, fontWeight: '900' },
  tierPts: { fontSize: 32, fontWeight: '900', color: colors.text },
  progressBar: {
    height: 8, width: '100%', backgroundColor: colors.surface,
    borderRadius: radius.full, overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: radius.full },
  progressHint: { ...typography.xs, color: colors.textSub },

  section: { gap: spacing.sm },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: colors.textSub, textTransform: 'uppercase', letterSpacing: 0.5 },
  benefitRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  benefitDot: { width: 7, height: 7, borderRadius: 4 },
  benefitText: { fontSize: 14, fontWeight: '500', color: colors.text },

  roadmapRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.card, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, padding: spacing.md,
  },
  roadmapEmoji: { fontSize: 24 },
  roadmapInfo: { flex: 1, gap: 2 },
  roadmapName: { fontSize: 14, fontWeight: '800' },
  roadmapRange: { ...typography.xs, color: colors.textMuted },
  activePip: { width: 8, height: 8, borderRadius: 4 },

  // Rewards banners
  bannerCard: {
    borderRadius: radius.xl, borderWidth: 1.5,
    padding: spacing.lg, flexDirection: 'row',
    alignItems: 'center', gap: spacing.md,
  },
  bannerLeft: { flex: 1, gap: spacing.sm },
  bannerValueBadge: { alignSelf: 'flex-start', borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 3 },
  bannerValueText: { fontSize: 13, fontWeight: '900', color: colors.onDark },
  bannerTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  bannerMin: { ...typography.xs, color: colors.textMuted },
  bannerRight: { alignItems: 'center', gap: spacing.sm },
  bannerCodeBox: {
    borderWidth: 1.5, borderRadius: radius.md, borderStyle: 'dashed',
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm, alignItems: 'center',
  },
  bannerCodeLabel: { fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  bannerCode: { fontSize: 16, fontWeight: '900', letterSpacing: 1 },
  bannerUseBtn: { fontSize: 11, fontWeight: '700' },

  staticRewardRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.card, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, padding: spacing.md,
  },
  staticRewardTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  staticRewardSub: { ...typography.xs, color: colors.textMuted },
  staticRewardBadge: {
    backgroundColor: colors.primaryFaded, borderRadius: radius.full,
    paddingHorizontal: spacing.sm, paddingVertical: 3,
    borderWidth: 1, borderColor: colors.primary,
  },
  staticRewardBadgeText: { fontSize: 10, fontWeight: '900', color: colors.primary },

  // Upload
  uploadInfoCard: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md,
    backgroundColor: colors.primaryFaded, borderRadius: radius.xl,
    borderWidth: 1.5, borderColor: colors.primary, padding: spacing.lg,
  },
  uploadInfoTitle: { fontSize: 15, fontWeight: '800', color: colors.primary },
  uploadInfoSub: { ...typography.sm, color: colors.textSub, lineHeight: 18 },

  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepBubble: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: colors.primaryFaded, borderWidth: 1.5, borderColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  stepNum: { fontSize: 13, fontWeight: '900', color: colors.primary },
  stepText: { flex: 1, fontSize: 13, fontWeight: '500', color: colors.text },

  imagePreviewWrap: { borderRadius: radius.xl, overflow: 'hidden', position: 'relative' },
  imagePreview: { width: '100%', height: 220, borderRadius: radius.xl },
  imageClear: {
    position: 'absolute', top: spacing.sm, right: spacing.sm,
    backgroundColor: colors.bg, borderRadius: 20, padding: 2,
  },

  pickRow: { flexDirection: 'row', gap: spacing.md },
  pickBtn: {
    flex: 1, flexDirection: 'column', alignItems: 'center', gap: spacing.sm,
    backgroundColor: colors.card, borderRadius: radius.xl,
    borderWidth: 1.5, borderColor: colors.primary, borderStyle: 'dashed',
    paddingVertical: spacing.xl,
  },
  pickBtnText: { fontSize: 13, fontWeight: '700', color: colors.primary },

  submitBtn: {
    backgroundColor: colors.primary, borderRadius: radius.lg,
    paddingVertical: spacing.lg, alignItems: 'center',
  },
  submitBtnText: { fontSize: 15, fontWeight: '800', color: colors.onDark },

  submittedBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    backgroundColor: colors.successFaded, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.success, padding: spacing.md,
  },
  submittedText: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.success },

  emptyWrap: { alignItems: 'center', paddingVertical: 60, gap: spacing.md },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  emptySub: { ...typography.sm, color: colors.textSub, textAlign: 'center' },

  // History
  historyRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.card, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, padding: spacing.md,
  },
  historyDot: { width: 8, height: 8, borderRadius: 4 },
  historyLabel: { fontSize: 13, fontWeight: '600', color: colors.text },
  historyDate: { ...typography.xs, color: colors.textMuted },
  historyPts: { fontSize: 14, fontWeight: '900' },
});

// ── Screen styles ────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },

  qrCardWrap: { padding: spacing.lg, paddingBottom: spacing.md },
  qrCard: {
    backgroundColor: colors.surfaceSunken, borderRadius: radius.xl,
    borderWidth: 1.5, borderColor: colors.primary,
    padding: spacing.lg, gap: spacing.md,
    shadowColor: colors.primary, shadowOpacity: 0.3, shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 }, elevation: 12,
  },

  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  logoMark: {
    width: 22, height: 22, borderRadius: 6,
    backgroundColor: colors.primaryFaded, alignItems: 'center', justifyContent: 'center',
  },
  cardBrand: { fontSize: 11, fontWeight: '900', color: colors.primary, letterSpacing: 2 },
  tierPill: {
    flexDirection: 'row', alignItems: 'center',
    borderRadius: radius.full, borderWidth: 1,
    paddingHorizontal: spacing.md, paddingVertical: 3,
  },
  tierPillText: { fontSize: 12, fontWeight: '800', color: colors.text },

  cardBody: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  qrWrap: { alignItems: 'center', gap: 6 },
  qrHint: { fontSize: 9, fontWeight: '600', color: colors.textMuted, letterSpacing: 0.5 },

  cardInfo: { flex: 1, gap: spacing.sm },
  cardName: { fontSize: 18, fontWeight: '900', color: colors.text, lineHeight: 22 },
  ptsRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  ptsValue: { fontSize: 32, fontWeight: '900', color: colors.primary, lineHeight: 34 },
  ptsLabel: { fontSize: 14, fontWeight: '700', color: colors.textSub, marginBottom: 2 },
  ptsToNext: { ...typography.xs, color: colors.textMuted },
  ordersChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
    backgroundColor: colors.surface, borderRadius: radius.full,
    paddingHorizontal: spacing.sm, paddingVertical: 3,
  },
  ordersChipText: { ...typography.xs, color: colors.textMuted },

  referralRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  referralCodeBox: {
    backgroundColor: colors.primaryFaded, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.primary,
    paddingHorizontal: spacing.sm, paddingVertical: 3,
  },
  referralCodeText: { fontSize: 13, fontWeight: '900', color: colors.primary, letterSpacing: 1.5 },

  birthdayBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.primaryFaded,
    borderWidth: 1.5, borderColor: colors.primary,
    marginHorizontal: spacing.lg, marginTop: spacing.lg,
    borderRadius: radius.xl, padding: spacing.md,
  },
  birthdayEmoji: { fontSize: 28 },
  birthdayTitle: { fontSize: 14, fontWeight: '800', color: colors.primary },
  birthdaySub: { ...typography.xs, color: colors.textSub },

  tabBarWrap: { backgroundColor: colors.bg, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  tabBar: {
    flexDirection: 'row', backgroundColor: colors.surface,
    borderRadius: radius.full, borderWidth: 1, borderColor: colors.border,
    padding: 4,
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: spacing.sm, borderRadius: radius.full },
  tabItemActive: { backgroundColor: colors.primaryFaded },
  tabLabel: { fontSize: 10, fontWeight: '600', color: colors.textMuted },
  tabLabelActive: { color: colors.primary, fontWeight: '800' },

  tabContent: { minHeight: 400 },
});
