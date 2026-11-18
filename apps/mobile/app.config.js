module.exports = {
  expo: {
    name: 'SaharaCare',
    slug: 'saharacare-android',
    version: '1.0.0',
    orientation: 'default',
    icon: './assets/icon.png',
    android: {
      package: 'app.saharacare.mobile',
      versionCode: 1,
      adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#17615a' },
      // Current native scope does not record audio or access camera/location/files.
      blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.CAMERA', 'android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VIDEO', 'android.permission.ACCESS_FINE_LOCATION', 'android.permission.ACCESS_COARSE_LOCATION', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.VIBRATE'],
      allowBackup: false,
    },
    plugins: ['expo-secure-store', './plugins/android-security.cjs'],
    // No hosted JS updates: production binaries include their own JS/UI assets.
    updates: { enabled: false },
    ...(process.env.EXPO_PROJECT_ID ? { extra: { eas: { projectId: process.env.EXPO_PROJECT_ID } } } : {}),
  },
};
