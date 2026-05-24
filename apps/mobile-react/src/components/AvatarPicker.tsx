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

type Props = {
  url: string | null | undefined;
  initials: string;
  size?: number;
  accentColor?: string;
  onChangeUrl: (url: string | null) => void;
};

export function AvatarPicker({ url, initials, size = 72, accentColor = "#E23744", onChangeUrl }: Props) {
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
    } catch {
      Alert.alert("Error", "Could not remove photo. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <>
      <Pressable onPress={() => !uploading && setMenuVisible(true)} style={{ position: "relative" }}>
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
        <View style={styles.editBadge}>
          <Text style={styles.editIcon}>+</Text>
        </View>
      </Pressable>

      <Modal visible={menuVisible} transparent animationType="slide" onRequestClose={() => setMenuVisible(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMenuVisible(false)}>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Profile Photo</Text>
            <Pressable style={styles.option} onPress={takePhoto}>
              <Text style={styles.optionText}>Take Photo</Text>
            </Pressable>
            <Pressable style={styles.option} onPress={pickFromLibrary}>
              <Text style={styles.optionText}>Choose from Library</Text>
            </Pressable>
            {url ? (
              <Pressable style={[styles.option, styles.optionDanger]} onPress={removePhoto}>
                <Text style={styles.optionDangerText}>Remove Photo</Text>
              </Pressable>
            ) : null}
            <Pressable style={[styles.option, styles.cancelOption]} onPress={() => setMenuVisible(false)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  editBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#fff",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#0f0f0f",
  },
  editIcon: {
    color: "#000",
    fontSize: 16,
    fontWeight: "700",
    lineHeight: 20,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#1a1a1a",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 34,
    paddingTop: 12,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#444",
    alignSelf: "center",
    marginBottom: 16,
  },
  sheetTitle: {
    color: "#888",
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
    borderTopColor: "#2a2a2a",
  },
  optionText: {
    color: "#fff",
    fontSize: 16,
    textAlign: "center",
  },
  optionDanger: {},
  optionDangerText: {
    color: "#FF3B30",
    fontSize: 16,
    textAlign: "center",
  },
  cancelOption: {
    marginTop: 8,
  },
  cancelText: {
    color: "#888",
    fontSize: 16,
    textAlign: "center",
  },
});
