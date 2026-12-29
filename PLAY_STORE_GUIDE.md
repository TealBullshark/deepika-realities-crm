# Deepika Realities — Android & Google Play Store Release Guide

Your project includes:
- **Installable PWA** (`public/manifest.json`, `public/sw.js`, `public/icons/*`)
- **Native Capacitor Android project** (`android/`) targeting **Android API 36** (`minSdkVersion 24`, `applicationId: com.deepikarealities.crm`)
- **Repeatable mobile bundler** (`scripts/build-mobile.py`)

## 1. Quick Phone Test (Debug APK)
Install `android/app/build/outputs/apk/debug/app-debug.apk` directly on an Android phone (enable *Install unknown apps* or run `adb install android/app/build/outputs/apk/debug/app-debug.apk`).

## 2. Rebuild After Any Web UI Change
```bash
npm run mobile:build     # Rebuilds mobile-www/index.html & runs npx cap sync android
npm run mobile:apk       # Rebuilds debug APK
npm run mobile:aab       # Rebuilds Play Store AAB bundle
```

## 3. Connect the Play Store App to Your Live Backend (For Real Meta & WhatsApp Webhooks)
By default, `mobile-www/index.html` bundles an offline-ready local data engine so the app works immediately with zero backend setup.
When you deploy `server.js` (or a cloud backend) to a public **HTTPS** domain:
1. Update `capacitor.config.json` to add your live HTTPS server URL (or switch `api()` base URL to your API domain).
2. Run `npx cap sync android` and rebuild the signed `.aab`.

## 4. Sign the Release `.aab` for Google Play Console
Google Play **requires** your own private upload keystore (keep it safe and backed up — never commit it to Git):

```bash
keytool -genkey -v -keystore deepika-realities-upload.jks \
  -keyalg RSA -keysize 2048 -validity 10000 -alias deepika
```

Then sign the generated bundle (or configure `signingConfigs.release` in `android/app/build.gradle`):
```bash
jarsigner -verbose -sigalg SHA256withRSA -digestalg SHA-256 \
  -keystore deepika-realities-upload.jks \
  android/app/build/outputs/bundle/release/app-release.aab deepika
```

## 5. Upload to Google Play Console
1. Sign up for a **Google Play Console** developer account (\$25 one-time fee).
2. Create a new app named **Deepika Realities** (`com.deepikarealities.crm`).
3. Upload the signed **`app-release.aab`** under **Testing → Internal testing** (or **Production**).
4. Complete required Play Store disclosures:
   - **Privacy Policy URL** (required — explain what lead contact data you store).
   - **Data Safety Form** (declare contact info / messages if synced to a backend).
   - **Store Listing Assets**: App icon (`public/icons/icon-512.png`), feature graphic (`1024×500`), and 2+ phone screenshots.
   - **Content Rating** & **Target Audience**.
5. For future updates, increment `versionCode` and `versionName` inside `android/app/build.gradle` before rebuilding `.aab`.
