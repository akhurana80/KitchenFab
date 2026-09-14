import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { AvatarPicker } from "../../components/AvatarPicker";
import { formatCurrency, titleCase, useOperation } from "../../utils";
import { colors, radius, alpha, type as t } from "../../theme";
import { Badge, Button, Card, FadeSlideIn, PressableScale, SectionLabel, StatCard, StatRow } from "../../components/ui";
import { LegalModal, LegalSection } from "../../components/LegalModal";
import { Ionicons } from "@expo/vector-icons";
import { haptics } from "../../utils/haptics";

const RED = colors.danger;
const GREEN = colors.success;
const TEXT2 = colors.sub;

type Restaurant = {
  id: string; name: string; address?: string | null; contact_phone?: string | null;
  contact_name?: string | null; cuisine_type?: string | null;
  fssai_license?: string | null; gst_number?: string | null;
  bank_name?: string | null; ifsc_code?: string | null;
  bank_account_number?: string | null; bank_account_last4?: string | null;
  approval_status: string; onboarding_status: string; is_active?: boolean;
  supports_delivery?: boolean; supports_pickup?: boolean; supports_dine_in?: boolean; supports_quick_dine_in?: boolean;
};
type Earnings = { orders: string; gross_paise: string; estimated_payout_paise: string };

type OrderTypeKey = "supports_delivery" | "supports_pickup" | "supports_dine_in" | "supports_quick_dine_in";
const ORDER_TYPE_PARAM: Record<OrderTypeKey, "supportsDelivery" | "supportsPickup" | "supportsDineIn" | "supportsQuickDineIn"> = {
  supports_delivery: "supportsDelivery",
  supports_pickup: "supportsPickup",
  supports_dine_in: "supportsDineIn",
  supports_quick_dine_in: "supportsQuickDineIn",
};

function digitsOnly(v: string) { return v.replace(/\D/g, ""); }
function alphaNum(v: string) { return v.replace(/[^a-zA-Z0-9]/g, "").toUpperCase(); }

type FieldErrors = {
  name?: string; address?: string; phone?: string;
  fssai?: string; gst?: string; bank?: string; ifsc?: string;
};

function validate(fields: {
  restaurantName: string; restaurantAddress: string; contactPhone: string;
  fssaiLicense: string; gstNumber: string; bankAccountNumber: string; ifscCode: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  if (!fields.restaurantName.trim()) errors.name = "Restaurant name is required";
  if (!fields.restaurantAddress.trim()) errors.address = "Address is required";
  const digits = digitsOnly(fields.contactPhone);
  if (!digits) errors.phone = "Phone number is required";
  else if (digits.length !== 10) errors.phone = "Enter a valid 10-digit number";
  if (fields.fssaiLicense.trim() && fields.fssaiLicense.trim().length !== 14)
    errors.fssai = "FSSAI license must be 14 digits";
  if (fields.gstNumber.trim() && fields.gstNumber.trim().length !== 15)
    errors.gst = "GST number must be 15 characters";
  if (fields.bankAccountNumber.trim() && !/^\d{9,18}$/.test(fields.bankAccountNumber.trim()))
    errors.bank = "Account number must be 9-18 digits";
  if (fields.ifscCode.trim() && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(fields.ifscCode.trim()))
    errors.ifsc = "Enter a valid IFSC (e.g. HDFC0001234)";
  return errors;
}

function FieldError({ msg }: { msg?: string }) {
  if (!msg) return null;
  return <Text style={styles.fieldError}>{msg}</Text>;
}

export function RestaurantProfileScreen() {
  const insets = useSafeAreaInsets();
  const { token, logout } = useAuth();
  const { loading, run } = useOperation();

  const [restaurant, setRestaurant] = useState<Restaurant | null | undefined>(undefined);
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [legal, setLegal] = useState<LegalSection | null>(null);
  const [isOpen, setIsOpen] = useState(true);
  const [orderTypes, setOrderTypes] = useState<Record<OrderTypeKey, boolean>>({
    supports_delivery: true,
    supports_pickup: true,
    supports_dine_in: true,
    supports_quick_dine_in: true,
  });
  const [savingOrderType, setSavingOrderType] = useState(false);

  const [restaurantName, setRestaurantName] = useState("");
  const [restaurantAddress, setRestaurantAddress] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [cuisineType, setCuisineType] = useState("");
  const [fssaiLicense, setFssaiLicense] = useState("");
  const [gstNumber, setGstNumber] = useState("");
  const [bankName, setBankName] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    const [profile, restaurants] = await Promise.all([
      api.getProfile(token).catch(() => null),
      run("Loading restaurant", () => api.myRestaurants(token)),
    ]);
    if (profile) setAvatarUrl(profile.avatar_url);
    if (!restaurants || restaurants.length === 0) { setRestaurant(null); return; }
    const r = restaurants[0];
    setRestaurant(r);
    setIsOpen(r.is_active ?? true);
    setOrderTypes({
      supports_delivery: r.supports_delivery ?? true,
      supports_pickup: r.supports_pickup ?? true,
      supports_dine_in: r.supports_dine_in ?? true,
      supports_quick_dine_in: r.supports_quick_dine_in ?? true,
    });
    const earningsResult = await run("Loading earnings", () => api.restaurantEarnings(token, r.id));
    if (earningsResult) setEarnings(earningsResult);
  }, [token, run]);

  useEffect(() => { void load(); }, [load]);

  function revalidate(overrides: Partial<typeof errors> = {}) {
    if (!submitted) return;
    setErrors(validate({ restaurantName, restaurantAddress, contactPhone, fssaiLicense, gstNumber, bankAccountNumber, ifscCode, ...overrides }));
  }

  function currentFields() {
    return { restaurantName, restaurantAddress, contactPhone, fssaiLicense, gstNumber, bankAccountNumber, ifscCode };
  }

  async function handleOnboard() {
    setSubmitted(true);
    const errs = validate(currentFields());
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    await run("Submitting onboarding", async () => {
      await api.onboardRestaurant(token, {
        name: restaurantName.trim(),
        address: restaurantAddress.trim(),
        contactName: restaurantName.trim(),
        contactPhone: digitsOnly(contactPhone),
        cuisineType: cuisineType.trim() || "Multi-cuisine",
        fssaiLicense: fssaiLicense.trim() || undefined,
        gstNumber: gstNumber.trim() || undefined,
        bankName: bankName.trim() || undefined,
        ifscCode: ifscCode.trim() || undefined,
        bankAccountNumber: bankAccountNumber.trim() || undefined,
      });
      haptics.success();
      await load();
    });
  }

  /** Pre-fill the form with the saved profile and switch to edit mode. */
  function openEdit() {
    if (!restaurant) return;
    setRestaurantName(restaurant.name ?? "");
    setRestaurantAddress(restaurant.address ?? "");
    setContactPhone(digitsOnly(restaurant.contact_phone ?? ""));
    setCuisineType(restaurant.cuisine_type ?? "");
    setFssaiLicense(restaurant.fssai_license ?? "");
    setGstNumber(restaurant.gst_number ?? "");
    setBankName(restaurant.bank_name ?? "");
    setIfscCode(restaurant.ifsc_code ?? "");
    setBankAccountNumber(restaurant.bank_account_number ?? "");
    setErrors({});
    setSubmitted(false);
    setEditing(true);
  }

  async function handleSaveProfile() {
    setSubmitted(true);
    const errs = validate(currentFields());
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    await run("Saving profile", async () => {
      await api.updateRestaurantProfile(token, {
        name: restaurantName.trim(),
        address: restaurantAddress.trim(),
        contactPhone: digitsOnly(contactPhone),
        cuisineType: cuisineType.trim() || "Multi-cuisine",
        fssaiLicense: fssaiLicense.trim() || null,
        gstNumber: gstNumber.trim() || null,
        bankName: bankName.trim() || null,
        ifscCode: ifscCode.trim() || null,
        bankAccountNumber: bankAccountNumber.trim() || null,
      });
      haptics.success();
      setEditing(false);
      await load();
    });
  }

  async function handleToggleOrderType(key: OrderTypeKey, value: boolean) {
    const proposed = { ...orderTypes, [key]: value };
    if (!Object.values(proposed).some(Boolean)) {
      Alert.alert("At least one required", "Your restaurant must offer at least one order type.");
      return;
    }
    haptics.selection();
    const prev = orderTypes;
    setOrderTypes(proposed);
    setSavingOrderType(true);
    try {
      await api.updateRestaurantOrderTypes(token, { [ORDER_TYPE_PARAM[key]]: value });
    } catch {
      setOrderTypes(prev);
      Alert.alert("Error", "Could not update order types. Please try again.");
    } finally {
      setSavingOrderType(false);
    }
  }

  if (restaurant === undefined || loading) {
    return <View style={styles.centered}><ActivityIndicator color={RED} size="large" /></View>;
  }

  if (restaurant === null || editing) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]} keyboardShouldPersistTaps="handled">
        <Text style={styles.heading}>{editing ? "Edit Restaurant Profile" : "Register Restaurant"}</Text>
        <Text style={styles.subheading}>{editing ? "Update your business and bank details" : "Fill in your details to start receiving orders"}</Text>

        <Field
          label="Restaurant Name *"
          value={restaurantName}
          onChangeText={v => { setRestaurantName(v); revalidate(); }}
          placeholder="e.g. Spice Garden"
          maxLength={80}
          error={errors.name}
        />
        <Field
          label="Address *"
          value={restaurantAddress}
          onChangeText={v => { setRestaurantAddress(v); revalidate(); }}
          placeholder="Full street address with city"
          maxLength={200}
          error={errors.address}
        />

        <Text style={styles.label}>Contact Phone *</Text>
        <View style={[styles.phoneRow, errors.phone && styles.phoneRowError]}>
          <Text style={styles.countryCode}>+91</Text>
          <TextInput
            style={styles.phoneInput}
            value={contactPhone}
            onChangeText={v => {
              const d = digitsOnly(v);
              setContactPhone(d);
              if (submitted) setErrors(e => ({ ...e, phone: validate({ ...currentFields(), contactPhone: d }).phone }));
            }}
            placeholder="9999000002"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            maxLength={10}
          />
          {contactPhone.length > 0 && <Text style={styles.phoneCount}>{contactPhone.length}/10</Text>}
        </View>
        <FieldError msg={errors.phone} />

        <Field
          label="Cuisine Type"
          value={cuisineType}
          onChangeText={setCuisineType}
          placeholder="e.g. North Indian, South Indian"
          maxLength={60}
        />
        <Field
          label="FSSAI License (optional — 14 digits)"
          value={fssaiLicense}
          onChangeText={v => {
            const d = digitsOnly(v);
            setFssaiLicense(d);
            if (submitted) setErrors(e => ({ ...e, fssai: validate({ ...currentFields(), fssaiLicense: d }).fssai }));
          }}
          placeholder="12345678901234"
          keyboardType="number-pad"
          maxLength={14}
          error={errors.fssai}
          hint={fssaiLicense.length > 0 ? `${fssaiLicense.length}/14` : undefined}
        />
        <Field
          label="GST Number (optional — 15 chars)"
          value={gstNumber}
          onChangeText={v => {
            const an = alphaNum(v);
            setGstNumber(an);
            if (submitted) setErrors(e => ({ ...e, gst: validate({ ...currentFields(), gstNumber: an }).gst }));
          }}
          placeholder="22AAAAA0000A1Z5"
          autoCapitalize="characters"
          maxLength={15}
          error={errors.gst}
          hint={gstNumber.length > 0 ? `${gstNumber.length}/15` : undefined}
        />
        <Field
          label="Bank Name (optional)"
          value={bankName}
          onChangeText={setBankName}
          placeholder="e.g. HDFC Bank"
          maxLength={80}
        />
        <Field
          label="IFSC Code (optional)"
          value={ifscCode}
          onChangeText={v => {
            const an = alphaNum(v);
            setIfscCode(an);
            if (submitted) setErrors(e => ({ ...e, ifsc: validate({ ...currentFields(), ifscCode: an }).ifsc }));
          }}
          placeholder="HDFC0001234"
          autoCapitalize="characters"
          maxLength={11}
          error={errors.ifsc}
          hint={ifscCode.length > 0 ? `${ifscCode.length}/11` : undefined}
        />
        <Field
          label="Bank Account Number (optional)"
          value={bankAccountNumber}
          onChangeText={v => {
            const d = digitsOnly(v);
            setBankAccountNumber(d);
            if (submitted) setErrors(e => ({ ...e, bank: validate({ ...currentFields(), bankAccountNumber: d }).bank }));
          }}
          placeholder="9-18 digit account number"
          keyboardType="number-pad"
          maxLength={18}
          error={errors.bank}
        />

        <Button
          title={editing ? "Save Changes" : "Submit for Approval"}
          accent={RED}
          haptic="medium"
          onPress={editing ? handleSaveProfile : handleOnboard}
          style={{ marginTop: 8 }}
          containerStyle={{ marginBottom: 12 }}
        />

        {editing ? (
          <Button title="Cancel" variant="secondary" onPress={() => { setEditing(false); setErrors({}); }} />
        ) : (
          <Button title="Log Out" variant="danger" haptic="warning" onPress={logout} />
        )}
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}>
      <FadeSlideIn index={0}>
        <Card style={styles.profileCard}>
          <View style={styles.profileCardTop}>
            <AvatarPicker
              url={avatarUrl}
              initials={(restaurant.name[0] ?? "R").toUpperCase()}
              size={56}
              accentColor={RED}
              onChangeUrl={setAvatarUrl}
            />
            <View style={styles.profileNameCol}>
              <Text style={styles.restaurantName} numberOfLines={2}>{restaurant.name}</Text>
              {restaurant.address ? (
                <Text style={styles.restaurantAddr} numberOfLines={3}>📍 {restaurant.address}</Text>
              ) : null}
            </View>
          </View>
          <View style={styles.badgeRow}>
            <Badge status={restaurant.approval_status} dot size="md" />
            <Badge label={titleCase(restaurant.onboarding_status)} color={TEXT2} size="md" />
          </View>
          <View style={styles.openToggleRow}>
            <Text style={styles.openToggleLabel}>{isOpen ? "🟢  Open" : "🔴  Closed"}</Text>
            <Switch
              value={isOpen}
              onValueChange={async value => {
                haptics.selection();
                setIsOpen(value);
                try {
                  await api.toggleRestaurantActive(token, value);
                } catch {
                  setIsOpen(!value);
                  Alert.alert("Error", "Could not update restaurant status. Please try again.");
                }
              }}
              trackColor={{ false: colors.borderStrong, true: alpha(GREEN, "40") }}
              thumbColor={isOpen ? GREEN : TEXT2}
            />
          </View>
        </Card>
      </FadeSlideIn>

      <FadeSlideIn index={1}>
        <SectionLabel line>Order Types</SectionLabel>
        <Card unpadded style={styles.orderTypesCard}>
          <Text style={styles.orderTypesHint}>
            Choose which order types your restaurant offers. Customers only see and can place the types you enable.
          </Text>
          <OrderTypeRow icon="🛵" label="Delivery"      value={orderTypes.supports_delivery}       disabled={savingOrderType} onValueChange={v => handleToggleOrderType("supports_delivery", v)} />
          <OrderTypeRow icon="🥡" label="Pickup"        value={orderTypes.supports_pickup}         disabled={savingOrderType} onValueChange={v => handleToggleOrderType("supports_pickup", v)} />
          <OrderTypeRow icon="🍽️" label="Dine-In"       value={orderTypes.supports_dine_in}        disabled={savingOrderType} onValueChange={v => handleToggleOrderType("supports_dine_in", v)} />
          <OrderTypeRow icon="⚡" label="Instant Table" value={orderTypes.supports_quick_dine_in} disabled={savingOrderType} onValueChange={v => handleToggleOrderType("supports_quick_dine_in", v)} last />
        </Card>
      </FadeSlideIn>

      <FadeSlideIn index={2}>
        <SectionLabel line>Business Details</SectionLabel>
        <Card unpadded style={styles.detailsCard}>
          <DetailRow label="Contact" value={restaurant.contact_phone ? `+91 ${restaurant.contact_phone}` : null} />
          <DetailRow label="Cuisine" value={restaurant.cuisine_type} />
          <DetailRow label="FSSAI License" value={restaurant.fssai_license} />
          <DetailRow label="GST Number" value={restaurant.gst_number} />
          <DetailRow label="Bank Name" value={restaurant.bank_name} />
          <DetailRow label="IFSC Code" value={restaurant.ifsc_code} />
          <DetailRow
            label="Account Number"
            value={restaurant.bank_account_last4 ? `•••• ${restaurant.bank_account_last4}` : null}
            last
          />
          <View style={styles.detailsEditWrap}>
            <Button title="✏️  Edit Details" variant="secondary" size="sm" onPress={openEdit} />
          </View>
        </Card>
      </FadeSlideIn>

      {earnings && (
        <FadeSlideIn index={3}>
          <SectionLabel line>Earnings</SectionLabel>
          <StatRow style={{ marginBottom: 10 }}>
            <StatCard
              value={earnings.orders}
              label="Total Orders"
              tint={colors.info}
              icon="receipt-outline"
            />
            <StatCard
              value={formatCurrency(Number(earnings.gross_paise))}
              label="Gross Revenue"
              tint={colors.warning}
              icon="trending-up-outline"
            />
          </StatRow>
          <StatCard
            value={formatCurrency(Number(earnings.estimated_payout_paise))}
            label="Estimated Payout"
            tint={GREEN}
            icon="cash-outline"
            glow
            style={styles.payoutCard}
          />
        </FadeSlideIn>
      )}

      <FadeSlideIn index={4}>
        <SectionLabel line>Legal</SectionLabel>
        <Card style={{ paddingVertical: 4 }}>
          <LegalRow label="Privacy Policy" onPress={() => setLegal("privacy")} />
          <LegalRow label="Terms of Service" onPress={() => setLegal("terms")} />
          <LegalRow label="Grievance & Support" onPress={() => setLegal("grievance")} last />
        </Card>
      </FadeSlideIn>

      <FadeSlideIn index={5}>
        <Button title="Log Out" variant="danger" haptic="warning" onPress={logout} />
      </FadeSlideIn>

      <LegalModal
        visible={legal !== null}
        section={legal ?? "privacy"}
        role="restaurant"
        onClose={() => setLegal(null)}
      />
    </ScrollView>
  );
}

function LegalRow({ label, onPress, last }: { label: string; onPress: () => void; last?: boolean }) {
  return (
    <PressableScale haptic="light" scaleTo={0.98} style={[styles.legalRow, last && { borderBottomWidth: 0 }]} onPress={onPress}>
      <Text style={styles.legalRowLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </PressableScale>
  );
}

function Field({ label, error, hint, ...props }: {
  label: string; error?: string; hint?: string;
} & React.ComponentProps<typeof TextInput>) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, error && styles.inputError]}
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        {...props}
      />
      {hint && !error && <Text style={styles.hint}>{hint}</Text>}
      {error && <Text style={styles.fieldError}>{error}</Text>}
    </>
  );
}

function DetailRow({ label, value, last }: { label: string; value?: string | null; last?: boolean }) {
  return (
    <View style={[styles.detailRow, !last && styles.detailRowBorder]}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={[styles.detailValue, !value && styles.detailValueEmpty]} numberOfLines={1}>
        {value || "Not set"}
      </Text>
    </View>
  );
}

function OrderTypeRow({ icon, label, value, onValueChange, disabled, last }: {
  icon: string; label: string; value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean; last?: boolean;
}) {
  return (
    <View style={[styles.orderTypeRow, !last && styles.orderTypeRowBorder]}>
      <Text style={styles.orderTypeIcon}>{icon}</Text>
      <Text style={styles.orderTypeLabel}>{label}</Text>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: colors.borderStrong, true: alpha(GREEN, "40") }}
        thumbColor={value ? GREEN : TEXT2}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 40 },
  legalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderLight,
  },
  legalRowLabel: { fontSize: 14, color: colors.text, fontWeight: "600" },
  centered: { flex: 1, backgroundColor: colors.bg, justifyContent: "center", alignItems: "center" },
  heading: { ...t.title, marginBottom: 4 },
  subheading: { color: TEXT2, fontSize: 13, marginBottom: 24 },
  label: { ...t.label, fontSize: 11, letterSpacing: 0.8, marginBottom: 6 },
  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    borderWidth: 1,
    borderColor: colors.borderLight,
    marginBottom: 4,
  },
  inputError: { borderColor: RED },
  phoneRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    paddingHorizontal: 14,
    marginBottom: 4,
  },
  phoneRowError: { borderColor: RED },
  countryCode: { color: TEXT2, fontSize: 15, fontWeight: "600", marginRight: 8 },
  phoneInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 12 },
  phoneCount: { color: colors.faint, fontSize: 11 },
  fieldError: { color: RED, fontSize: 12, marginBottom: 10, marginTop: 2 },
  hint: { color: colors.faint, fontSize: 11, marginBottom: 10, marginTop: 2 },
  profileCard: { padding: 20, marginBottom: 20 },
  profileCardTop: { flexDirection: "row", alignItems: "center" },
  profileNameCol: { flex: 1, marginLeft: 14 },
  restaurantName: { ...t.title },
  restaurantAddr: { color: TEXT2, fontSize: 12.5, lineHeight: 17, marginTop: 4 },
  badgeRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  openToggleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 16, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  openToggleLabel: { color: colors.text, fontSize: 15, fontWeight: "600" },
  orderTypesCard: { marginBottom: 20, paddingHorizontal: 16, paddingTop: 14 },
  detailsCard: { marginBottom: 20, paddingHorizontal: 16, paddingVertical: 4 },
  detailRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 12, gap: 12 },
  detailRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  detailLabel: { color: TEXT2, fontSize: 13 },
  detailValue: { color: colors.text, fontSize: 13.5, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  detailValueEmpty: { color: colors.muted, fontStyle: "italic", fontWeight: "400" },
  detailsEditWrap: { paddingVertical: 12 },
  orderTypesHint: { color: TEXT2, fontSize: 12, lineHeight: 17, marginBottom: 6 },
  orderTypeRow: { flexDirection: "row", alignItems: "center", paddingVertical: 14 },
  orderTypeRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  orderTypeIcon: { fontSize: 18, width: 30 },
  orderTypeLabel: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "600" },
  payoutCard: { marginBottom: 20 },
});
