// google-services.json comes from Firebase (Project settings → Your apps → Android app
// with package com.emmyade.portfolioinbox). EAS can also supply it as a file env var.
export default {
  expo: {
    name: "Portfolio Inbox",
    slug: "portfolio-inbox",
    owner: "adejorion",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "automatic",
    backgroundColor: "#111514",
    android: {
      package: "com.emmyade.portfolioinbox",
      googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json",
      adaptiveIcon: {
        backgroundColor: "#056b60",
        foregroundImage: "./assets/android-icon-foreground.png",
        monochromeImage: "./assets/android-icon-monochrome.png",
      },
      permissions: [
        "android.permission.RECORD_AUDIO",
        "android.permission.MODIFY_AUDIO_SETTINGS",
        "android.permission.POST_NOTIFICATIONS",
        "android.permission.WAKE_LOCK",
        "android.permission.VIBRATE",
        // Lets a call ring full screen over the lock screen (modules/incoming-call).
        "android.permission.USE_FULL_SCREEN_INTENT",
      ],
      // Pulled in by react-native-webrtc and Expo defaults; voice calls need none of them.
      blockedPermissions: [
        "android.permission.CAMERA",
        "android.permission.SYSTEM_ALERT_WINDOW",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
      ],
    },
    extra: {
      eas: { projectId: "06b0ecd1-bb2b-44ae-b50d-b0a73cdf95ef" },
    },
    plugins: [
      ["expo-notifications", { icon: "./assets/notification-icon.png", color: "#056b60" }],
      "@config-plugins/react-native-webrtc",
      ["expo-build-properties", {
        android: {
          // 64-bit ARM covers every Android phone from the last several years and keeps the APK small.
          buildArchs: ["arm64-v8a"],
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
          // react-native-webrtc ships its own keep rules; the in-call manager does not.
          extraProguardRules: "-keep class com.zxcpoiu.incallmanager.** { *; }",
        },
      }],
    ],
  },
};
