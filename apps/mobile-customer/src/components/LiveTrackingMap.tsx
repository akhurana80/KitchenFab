import React, { useEffect, useMemo, useRef } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { colors, fontWeights, radius, shadows, spacing } from '../theme';
import { PressableScale } from './ui';
import { useDriverLocation } from '../hooks/useDriverLocation';

export type LatLng = { lat: number; lng: number };

type Props = {
  orderId: string;
  token: string;
  pickup: LatLng;
  dropoff: LatLng;
  initialDriver?: LatLng;
  height?: number;
};

// Client-side map style (no Map ID / Cloud styling — that path bills every load
// as "Mobile Native Dynamic Maps"). A custom style applied here is free.
const MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#f5f3ef' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#6b6b6b' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
  { featureType: 'poi', stylers: [{ visibility: 'simplified' }] },
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#f0e6dc' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#e8d3bf' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#cfe3e8' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
];

// react-native-maps is a native module: it's absent in Expo Go and before a
// dev/EAS rebuild. Require it defensively so the screen degrades to a link
// instead of crashing the bundle.
let Maps: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Maps = require('react-native-maps');
} catch {
  Maps = null;
}

function valid(p?: LatLng | null): p is LatLng {
  return !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && !(p.lat === 0 && p.lng === 0);
}

function toLL(p: LatLng) {
  return { latitude: p.lat, longitude: p.lng };
}

function regionFor(points: LatLng[]) {
  const lats = points.map(p => p.lat);
  const lngs = points.map(p => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(0.012, (maxLat - minLat) * 1.8),
    longitudeDelta: Math.max(0.012, (maxLng - minLng) * 1.8),
  };
}

function openInMaps(driver: LatLng | undefined, dropoff: LatLng) {
  const wp = driver ? `&waypoints=${driver.lat},${driver.lng}` : '';
  Linking.openURL(
    `https://www.google.com/maps/dir/?api=1&destination=${dropoff.lat},${dropoff.lng}${wp}`
  ).catch(() => {});
}

export default function LiveTrackingMap({ orderId, token, pickup, dropoff, initialDriver, height = 220 }: Props) {
  const { location, connected } = useDriverLocation(orderId, token, valid(dropoff));
  const mapRef = useRef<any>(null);
  const fittedRef = useRef(false);

  const driver: LatLng | undefined = location
    ? { lat: location.lat, lng: location.lng }
    : valid(initialDriver) ? initialDriver : undefined;

  const points = useMemo(() => {
    const list: LatLng[] = [];
    if (valid(pickup)) list.push(pickup);
    if (valid(dropoff)) list.push(dropoff);
    if (valid(driver)) list.push(driver);
    return list;
  }, [pickup, dropoff, driver]);

  // Fit the camera to all points once, and again when the driver first appears.
  useEffect(() => {
    if (!mapRef.current || points.length < 2) return;
    const shouldFit = !fittedRef.current || (!!driver && fittedRef.current === true);
    if (!shouldFit) return;
    const t = setTimeout(() => {
      mapRef.current?.fitToCoordinates?.(points.map(toLL), {
        edgePadding: { top: 60, right: 60, bottom: 60, left: 60 },
        animated: fittedRef.current,
      });
      fittedRef.current = true;
    }, 350);
    return () => clearTimeout(t);
  }, [points.length, !!driver]);

  // Fallback: native module unavailable or no usable coordinates.
  if (!Maps?.default || !valid(dropoff)) {
    return (
      <PressableScale haptic style={styles.fallback} onPress={() => openInMaps(driver, dropoff)}>
        <Text style={styles.fallbackText}>📍  Track on Google Maps</Text>
      </PressableScale>
    );
  }

  const MapView = Maps.default;
  const Marker = Maps.Marker;
  const Polyline = Maps.Polyline;
  const PROVIDER_DEFAULT = Maps.PROVIDER_DEFAULT;

  return (
    <View style={styles.wrap}>
      <View style={[styles.mapBox, { height }]}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={PROVIDER_DEFAULT}
          customMapStyle={MAP_STYLE}
          initialRegion={regionFor(points.length >= 2 ? points : [pickup, dropoff])}
          onMapReady={() => {
            if (points.length >= 2) {
              mapRef.current?.fitToCoordinates?.(points.map(toLL), {
                edgePadding: { top: 60, right: 60, bottom: 60, left: 60 },
                animated: false,
              });
              fittedRef.current = true;
            }
          }}
          showsUserLocation={false}
          showsMyLocationButton={false}
          toolbarEnabled={false}
          pitchEnabled={false}
          rotateEnabled={false}
        >
          {valid(driver) && valid(pickup) && (
            <Polyline coordinates={[toLL(pickup), toLL(driver)]} strokeColor={colors.primary} strokeWidth={3} lineDashPattern={[6, 6]} />
          )}
          {valid(driver) && (
            <Polyline coordinates={[toLL(driver), toLL(dropoff)]} strokeColor={colors.primary + '88'} strokeWidth={3} />
          )}

          {valid(pickup) && (
            <Marker coordinate={toLL(pickup)} anchor={{ x: 0.5, y: 0.5 }} title="Restaurant">
              <View style={[styles.pin, { backgroundColor: colors.card, borderColor: colors.primary }]}>
                <Text style={styles.pinEmoji}>🏪</Text>
              </View>
            </Marker>
          )}

          <Marker coordinate={toLL(dropoff)} anchor={{ x: 0.5, y: 0.5 }} title="Your address">
            <View style={[styles.pin, { backgroundColor: colors.card, borderColor: colors.success }]}>
              <Text style={styles.pinEmoji}>🏠</Text>
            </View>
          </Marker>

          {valid(driver) && (
            <Marker coordinate={toLL(driver)} anchor={{ x: 0.5, y: 0.5 }} title="Your delivery partner" flat>
              <View style={styles.driverPin}>
                <Text style={styles.driverEmoji}>🛵</Text>
              </View>
            </Marker>
          )}
        </MapView>

        {/* Live badge */}
        <View style={styles.liveBadge}>
          <View style={[styles.liveDot, { backgroundColor: connected ? colors.success : colors.textMuted }]} />
          <Text style={styles.liveText}>{driver ? (connected ? 'Live' : 'Reconnecting…') : 'Awaiting driver'}</Text>
        </View>

        {/* Recenter */}
        {points.length >= 2 && (
          <PressableScale
            haptic
            style={styles.recenter}
            onPress={() => mapRef.current?.fitToCoordinates?.(points.map(toLL), {
              edgePadding: { top: 60, right: 60, bottom: 60, left: 60 },
              animated: true,
            })}
          >
            <Text style={styles.recenterText}>⤢</Text>
          </PressableScale>
        )}
      </View>

      <PressableScale haptic style={styles.openLink} onPress={() => openInMaps(driver, dropoff)}>
        <Text style={styles.openLinkText}>Open in Google Maps</Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  mapBox: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    ...shadows.sm,
  },
  pin: {
    width: 34, height: 34, borderRadius: 17,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2,
    ...shadows.sm,
  },
  pinEmoji: { fontSize: 16 },
  driverPin: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.primary, borderWidth: 2.5, borderColor: colors.card,
    ...shadows.glow,
  },
  driverEmoji: { fontSize: 19 },
  liveBadge: {
    position: 'absolute', top: spacing.sm, left: spacing.sm,
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: colors.card, borderRadius: radius.full,
    paddingHorizontal: spacing.sm, paddingVertical: 4,
    borderWidth: 1, borderColor: colors.border,
    ...shadows.sm,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  liveText: { fontSize: 11, fontWeight: fontWeights.bold, color: colors.textSub },
  recenter: {
    position: 'absolute', bottom: spacing.sm, right: spacing.sm,
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
    ...shadows.sm,
  },
  recenterText: { fontSize: 18, color: colors.text, marginTop: -2 },
  fallback: {
    borderRadius: radius.md,
    backgroundColor: colors.primaryFaded,
    borderWidth: 1, borderColor: colors.primary,
    paddingVertical: spacing.md, alignItems: 'center',
  },
  fallbackText: { fontSize: 14, fontWeight: fontWeights.bold, color: colors.primary },
  openLink: { alignSelf: 'center', paddingVertical: 4 },
  openLinkText: { fontSize: 12, fontWeight: fontWeights.semibold, color: colors.info },
});
