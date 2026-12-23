# Deployment, Build, Backup & Recovery Guide

## 1. Supabase Backend Deployment
Project Ref: `raaqmxxokvhqqcjecrhm` (`ap-south-1`)

Apply migrations & deploy Edge Functions (using Supabase CLI once linked):
```bash
supabase login
supabase link --project-ref raaqmxxokvhqqcjecrhm
supabase db push
supabase functions deploy thf-health-check --no-verify-jwt
supabase functions deploy locum-login --no-verify-jwt
supabase functions deploy admin-provision-user
supabase functions deploy admin-reset-password
```

## 2. Web Dashboard Deployment (`web_dashboard/`)
```bash
cd web_dashboard
npm ci
npm run typecheck
npm run test
npm run build
```
Deploy `web_dashboard/dist/` to Netlify, Vercel, or Nginx with SPA fallback (`/* -> /index.html`).
Set environment variables:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

## 3. Android APK / AAB Build (`mobile_app/`)
Requires Flutter SDK + Android Studio / Android SDK:
```bash
cd mobile_app
flutter pub get
flutter test
flutter build apk --release \
  --dart-define=SUPABASE_URL=https://raaqmxxokvhqqcjecrhm.supabase.co \
  --dart-define=SUPABASE_PUBLISHABLE_KEY=<YOUR_PUBLISHABLE_KEY>
# For Play Store:
flutter build appbundle --release \
  --dart-define=SUPABASE_URL=https://raaqmxxokvhqqcjecrhm.supabase.co \
  --dart-define=SUPABASE_PUBLISHABLE_KEY=<YOUR_PUBLISHABLE_KEY>
```

## 4. iOS Build (Requires macOS + Xcode + Apple Developer Account)
```bash
cd mobile_app
flutter pub get
cd ios && pod install && cd ..
flutter build ipa --release \
  --dart-define=SUPABASE_URL=https://raaqmxxokvhqqcjecrhm.supabase.co \
  --dart-define=SUPABASE_PUBLISHABLE_KEY=<YOUR_PUBLISHABLE_KEY>
```
Configure `NSCameraUsageDescription` and `NSLocationWhenInUseUsageDescription` in `ios/Runner/Info.plist`, and enable Push Notifications capability for APNs.

## 5. Push Notifications (Firebase FCM / APNs)
- Create a Firebase project, download `google-services.json` (Android) and `GoogleService-Info.plist` (iOS) — keep both out of git.
- Upload APNs `.p8` key to Firebase Console and store device tokens in a dedicated table when enabling push delivery.

## 6. Backup & Recovery
- Enable **Daily Backups / Point-in-Time Recovery (PITR)** in Supabase Dashboard → Settings → Database.
- Periodically export schema + data backups using `supabase db dump` to encrypted offline storage.
- `attendance-selfies` objects should be replicated/archived monthly with restricted IAM access.
- Recovery test: restore backup to a staging project, verify `supabase/tests/rls_and_workflow_tests.sql`, verify storage signed URLs, and update DNS/env pointers only after verification.
