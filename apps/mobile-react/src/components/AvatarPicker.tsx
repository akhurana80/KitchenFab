import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { api } from "../api";
import { useAuth } from "../context/AuthContext";
import { colors, radius, alpha } from "../theme";
import { haptics } from "../utils/haptics";

type Props = {
  url: string | null | undefined;
  initials: string;
  size?: number;
  accentColor?: string;
  onChangeUrl: (url: string | null) => void;
};

export function AvatarPicker({ url, initials, size = 72, accentColor = colors.brand, onChangeUrl }: Props) {
  const { token } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);

  async function takePhoto() {
    setMenuVisible(false);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission required", "Allow camera access to take a profile photo.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
      base64: true,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!result.canceled && result.assets[0]) {
      await upload(result.assets[0].uri);
    }
  }

  async function pickFromLibrary() {
    setMenuVisible(false);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission required", "Allow photo library access to update your photo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
      base64: true,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!result.canceled && result.assets[0]) {
      await upload(result.assets[0].uri);
    }
  }

  async function upload(uri: string) {
    setUploading(true);
    try {
      const asset = await api.createAzureBlobAsset(token, "avatar.jpg", "image/jpeg", 0, uri) as { url?: string };
      if (asset?.url) {
        await api.updateProfile(token, { avatar_url: asset.url });
        onChangeUrl(asset.url);
        haptics.success();
      }
    } catch {
      Alert.alert("Upload failed", "Could not update profile photo. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  async function removePhoto() {
    setMenuVisible(false);
    setUploading(true);
    try {
      await api.updateProfile(token, { avatar_url: null });
      onChangeUrl(null);
      haptics.success();
    } catch {
      Alert.alert("Error", "Could not remove photo. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  // Subtle ring: a translucent accent halo just outside the avatar circle.
  const ringSize = size + 8;

  return (
    <>
      <Pressable onPress={() => { if (!uploading) { haptics.light(); setMenuVisible(true); } }} style={{ position: "relative" }}>
        <View
          style={[
            styles.ring,
            {
              width: ringSize,
              height: ringSize,
              borderRadius: ringSize / 2,
              borderColor: alpha(accentColor, "45"),
            },
          ]}
        >
          <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: accentColor }]}>
            {url ? (
              <Image
                source={{ uri: url }}
                style={{ width: size, height: size, borderRadius: size / 2 }}
                resizeMode="cover"
              />
            ) : (
              <Text style={[styles.initials, { fontSize: size * 0.38 }]}>{initials.toUpperCase()}</Text>
            )}
            {uploading && (
              <View style={[StyleSheet.absoluteFillObject, styles.overlay, { borderRadius: size / 2 }]}>
                <ActivityIndicator color="#fff" />
              </View>
            )}
          </View>
        </View>
        <View style={styles.editBadge}>
          <Text style={styles.editIcon}>+</Text>
        </View>
      </Pressable>

      <Modal visible={menuVisible} transparent animationType="slide" onRequestClose={() => setMenuVisible(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMenuVisible(false)}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Profile Photo</Text>
            <Pressable style={styles.option} onPress={() => { haptics.light(); void takePhoto(); }}>
              <Text style={styles.optionText}>Take Photo</Text>
            </Pressable>
            <Pressable style={styles.option} onPress={() => { haptics.light(); void pickFromLibrary(); }}>
              <Text style={styles.optionText}>Choose from Library</Text>
            </Pressable>
            {url ? (
              <Pressable style={[styles.option, styles.optionDanger]} onPress={() => { haptics.warning(); void removePhoto(); }}>
                <Text style={styles.optionDangerText}>Remove Photo</Text>
              </Pressable>
            ) : null}
            <Pressable style={[styles.option, styles.cancelOption]} onPress={() => { haptics.light(); setMenuVisible(false); }}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  ring: {
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  circle: {
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  initials: {
    color: "#fff",
    fontWeight: "700",
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.backdrop,
    justifyContent: "center",
    alignItems: "center",
  },
  editBadge: {
    position: "absolute",
    bottom: 2,
    right: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#fff",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: colors.inset,
  },
  editIcon: {
    color: "#000",
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 20,
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.backdrop,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.cardAlt,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderWidth: 1,
    borderColor: colors.borderLight,
    paddingBottom: 34,
    paddingTop: 12,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    alignSelf: "center",
    marginBottom: 16,
  },
  sheetTitle: {
    color: colors.sub,
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  option: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  optionText: {
    color: colors.text,
    fontSize: 16,
    textAlign: "center",
  },
  optionDanger: {},
  optionDangerText: {
    color: colors.danger,
    fontSize: 16,
    textAlign: "center",
  },
  cancelOption: {
    marginTop: 8,
  },
  cancelText: {
    color: colors.sub,
    fontSize: 16,
    textAlign: "center",
  },
});
