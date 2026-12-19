# Cbudget (Walletly) 📱💳

An educational personal baon tracker, savings coach, and risk-free investing simulator designed for students and beginners — built with **Expo (SDK 56)**, **React Native**, **Tamagui**, **SQLite**, and **Supabase**.

> **Educational & Practice Only**: Cbudget tracks personal allowance/baon and simulates investing using **100% virtual practice money**. It never connects to real bank accounts, e-wallets, credit cards, or real brokerages.

---

## 📥 Download & Installation (Android)

Download and install the latest pre-compiled Android APK directly on your device:

| Platform | Package ID | Version | Direct Download |
| :--- | :--- | :--- | :--- |
| **Android (Universal)** | `com.julreyros123.cbudget` | `v1.0.32` (`versionCode` 33) | [⬇️ **Download Cbudget-v1.0.32.apk**](https://github.com/julreyros123/walletly/releases/download/v1.0.32/Cbudget-v1.0.32.apk) |

- **All Releases**: [GitHub Releases Page](https://github.com/julreyros123/walletly/releases/latest)
- **APK SHA-256 (`v1.0.32`)**: `3AF9FEDF2ABF53207E014ADEDAFC8B17007C2CDD98D68F0D2479E8B6486C47F0`

### How to Install on Android
1. **Download**: Tap [Download Cbudget-v1.0.32.apk](https://github.com/julreyros123/walletly/releases/download/v1.0.32/Cbudget-v1.0.32.apk) on your Android device.
2. **Open the File**: Open your **Downloads** folder or tap the completed download notification.
3. **Allow Unknown Apps**: If prompted with *"For your security, your phone is not allowed to install unknown apps from this source"*, tap **Settings** and toggle **Allow from this source** ON.
4. **Install**: Tap **Install**, then launch **Cbudget**.

---

## ✨ Key Features

- **Baon & Pocket Money Budgeting**:
  - Track **Daily**, **Weekly**, or **Monthly** allowance limits with visual category breakdown charts (`Food`, `Transportation`, `Miscellaneous`, `Entertainment`, plus custom categories and per-category spending caps).
  - Log purchases or extra **Pocket Money** — unspent Pocket Money automatically carries forward chronologically across days and cycles.
  - **Recommended Category Split (40/25/20/15)**, **Recurring Schedules**, **Monthly Recap**, **Period-over-Period Insights**, and an explainable **Rule-Based Advisor**.
- **Personal Savings Vault & Goals**:
  - Track unspent allowance with one-tap **Save Unspent Baon** and **Return to Budget** controls across Daily, Weekly, and Monthly history.
  - Create custom **Savings Goals** and plan an **Emergency Fund** with pace guidance.
- **Risk-Free Invest Lab**:
  - Practice investing with separate **virtual cash** (never mixed with your real allowance), demo tickers (`NOVA`, `VOLT`, `BREW`, and more), interactive performance charts, **Trade History**, **Price Replay Simulator**, **Compound Interest Forecast**, and a built-in **Financial Glossary**.
- **Learn Academy & Mini-Games**:
  - Bite-sized financial literacy lessons with Pre/Post assessments, daily streaks, XP/leveling, badges, and arcade mini-games (**Headline Trader**, **Crypto Rocket**, **Dividend Snowball**, **Portfolio Balancer**).
- **Skippable First-Time User Tutorial**:
  - Welcomes new users with a choice to **Start Quick Tour** (5 beginner-friendly steps) or **Skip for Now**, and can be replayed anytime under **Profile → Settings → App Tutorial**.
- **Theme & Color Studio**:
  - Choose from curated **Light & Dark Color Combinations** and **8 accent palettes** applied consistently across Home, Budget, Invest Lab, Profile, modals, and sub-screens.
- **Offline-First & Cloud Sync**:
  - Local **SQLite** database with persistent offline `sync_outbox` queue, optional **Supabase** cloud sync (Google / Email / Facebook OAuth), and full **Guest Mode**.

---

## 🧱 Tech Stack

- **Framework**: Expo SDK 56, React Native, Expo Router (file-based routing), TypeScript
- **UI & Charts**: Tamagui, Phosphor Icons, `react-native-svg`, Reanimated
- **State & Storage**: Zustand, `expo-sqlite`, AsyncStorage / SecureStore
- **Backend (Optional Cloud Sync)**: Supabase Auth & PostgreSQL (Row-Level Security)
- **Testing**: Jest (`37` test suites / `354` unit tests)

---

## 🛠️ Local Development Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your Supabase keys (the app also runs 100% locally in **Guest Mode** without cloud keys):
```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
# Optional: enable Native Android Google One-Tap Sign-In
# EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=your-web-client-id.apps.googleusercontent.com
```

If setting up a fresh Supabase project, run [`supabase/complete_setup.sql`](./supabase/complete_setup.sql) in the Supabase SQL Editor to create all tables, indexes, and RLS policies.

### 3. Start the Dev Server
```bash
npx expo start
```

### 4. Type-Check & Run Tests
```bash
npx tsc --noEmit
npm test -- --watchAll=false
```

### 5. Build an Android Release APK Locally
> Requires **JDK 17** (`JAVA_HOME` pointing to JDK 17) and Android SDK configured.

```powershell
$env:JAVA_HOME = 'C:\Program Files\Microsoft\jdk-17.0.21.21-hotspot'
cd android
.\gradlew.bat assembleRelease --no-daemon
```
The compiled APK is generated at `android/app/build/outputs/apk/release/app-release.apk`.
