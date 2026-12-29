# Deepika Realities — Real Estate CRM

A responsive, PWA-ready real estate CRM connecting **Facebook Lead Ads**, **Instagram Ads & DMs**, and **WhatsApp Business** questionnaires with automatic lead sorting, follow-up reminders, and property matching.

- **Live HTTPS Web App (Cloud Run + Firebase Auth + Firestore)**: https://deepika-realities-crm-zjhntyfsmq-as.a.run.app *(also https://deepika-realities-crm-615842200490.asia-southeast1.run.app)*
- **Offline Demo (GitHub Pages)**: https://tealbullshark.github.io/deepika-realities-crm/ *(`localStorage` only)*
- **Download Android APK (`v1.1`, Cloud-connected)**: https://tealbullshark.github.io/deepika-realities-crm/Deepika-Realities.apk *(opens live Cloud Run CRM as a full-screen Trusted Web Activity with Google Sign-In & Firestore sync)*

> **Note:** The Cloud Run link uses **Google Sign-In (Firebase Auth)** and **Cloud Firestore Enterprise** (`deepika-realities-db` in `asia-southeast1`) so all leads, reminders, questionnaires, and property photos persist across devices and browsers. It also supports **live incoming Facebook/Instagram/WhatsApp webhooks**. Sign in once on the live Cloud Run URL to initialize webhook routing before registering your callback URLs in Meta for Developers.

## Features
- **Google Sign-In & Cloud Database**: Real-time persistent workspace backed by Firebase Auth + Cloud Firestore.
- **Today Focus Queue**: Overdue/due-today callbacks, daily sales/progress motivational quote, KPIs (in INR), sorting funnel, and campaign/channel breakdown.
- **Leads Pipeline**: Drag-and-drop Kanban board + filterable table across 8 stages (`New Lead` → `Closed Won` / `Not Interested`).
- **WhatsApp Questionnaire Builder & Simulator**: Configure qualification questions, score weights, and disqualify rules; test live inside the interactive phone mockup.
- **Unified Inbox**: WhatsApp, Instagram, and Facebook conversations with reusable templates and mobile `← Back` navigation.
- **Reminders & Calendar Export**: Grouped by Overdue / Today / Tomorrow / Upcoming, snooze (`+2h` / `+1d`), browser alerts, and `.ics` export.
- **Properties & Smart Matching**: Multi-photo uploads (compressed for cloud storage), gallery view, and smart buyer matching by budget, locality, and property type.
- **Meta & WhatsApp Webhooks**: Real `GET`/`POST` endpoints at `/api/webhooks/meta` and `/api/webhooks/whatsapp` with optional `X-Hub-Signature-256` verification, plus CSV import/export and JSON backup.

## Run Locally
Requires Node.js `>= 22`:

```bash
npm install
USE_FIRESTORE=0 npm start   # Local JSON mode (data/store.json)
```

The server starts on `http://localhost:3456` (configurable via `PORT`). Omit `USE_FIRESTORE=0` when running with Application Default Credentials against your Firebase project configured in `firebase-applet-config.json`.

## Live Deployment (Google Cloud Run)
Deployed via Google Cloud Run (`asia-southeast1`, `--no-build --base-image=nodejs22`) connected to Firebase project `tactical-embassy-761wv`:
- Security rules: `firestore.rules` (deployed to named database `deepika-realities-db`)
- Data blueprint: `firebase-blueprint.json`
- Client config: `firebase-applet-config.json`
- Access control: Set the `ALLOWED_EMAILS` env var (comma-separated Google emails) on Cloud Run to restrict sign-in to approved accounts.
- Shared team workspace: Set `SHARED_WORKSPACE_ID` (together with `ALLOWED_EMAILS`) so all approved accounts view and edit the exact same leads, reminders, properties, and webhook inbox.

## Mobile & Play Store (Android)
See [PLAY_STORE_GUIDE.md](PLAY_STORE_GUIDE.md) for rebuilding the installable `.apk` and signed Google Play Store `.aab` bundle with Capacitor.
