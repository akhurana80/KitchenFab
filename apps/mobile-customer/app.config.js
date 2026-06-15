// Dynamic Expo config — extends app.json and injects environment-driven native
// settings so no secrets are committed to the repo.
//
// Android renders Google Maps and needs a (free) Google Maps SDK key. We read
// it from EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY and write it into the Android
// manifest at build time. Get the key from Google Cloud Console: enable
// "Maps SDK for Android", create an API key, restrict it to package
// com.amberkitchen.customer. This is the SDK *key* (free), NOT a Map ID — we
// deliberately avoid Map IDs so map loads stay in the free tier.
//
// iOS uses Apple Maps and needs no key.

const { expo } = require('./app.json');

module.exports = () => {
  const androidGoogleMapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY;

  return {
    ...expo,
    android: {
      ...expo.android,
      ...(androidGoogleMapsKey
        ? {
            config: {
              ...(expo.android?.config ?? {}),
              googleMaps: { apiKey: androidGoogleMapsKey },
            },
          }
        : {}),
    },
  };
};
