# Deepika Realities — Real Estate CRM

A responsive, PWA-ready real estate CRM connecting **Facebook Lead Ads**, **Instagram Ads & DMs**, and **WhatsApp Business** questionnaires with automatic lead sorting, follow-up reminders, and property matching.

- **Live HTTPS Web App (GitHub Pages)**: https://tealbullshark.github.io/deepika-realities-crm/
- **Download Android APK (`v1.0.0`)**: https://tealbullshark.github.io/deepika-realities-crm/Deepika-Realities.apk *(also attached under GitHub Releases)*

> **Note:** GitHub Pages hosts the full interactive browser CRM with `localStorage` persistence, photo uploads, daily internet quote fetch, WA Simulator, and CSV/ICS exports. For **live incoming Facebook/Instagram/WhatsApp webhooks**, deploy `server.js` (or the included `Dockerfile`) on a Node host (Render, Railway, Fly.io, or Google Cloud Run).

## Features
- **Today Focus Queue**: Overdue/due-today callbacks, KPIs (in INR), sorting funnel, and channel breakdown.
- **Leads Pipeline**: Drag-and-drop Kanban board + filterable table across 8 stages (`New Lead` → `Closed Won` / `Not Interested`).
- **WhatsApp Questionnaire Builder & Simulator**: Configure qualification questions, score weights, and disqualify rules; test live inside the interactive phone mockup.
- **Unified Inbox**: WhatsApp, Instagram, and Facebook conversations with reusable templates and mobile `← Back` navigation.
- **Reminders & Calendar Export**: Grouped by Overdue / Today / Tomorrow / Upcoming, snooze (`+2h` / `+1d`), browser alerts, and `.ics` export.
- **Properties & Smart Matching**: Listings matched against lead budget, locality, and property type.
- **Meta & WhatsApp Webhooks**: Real `GET`/`POST` endpoints at `/api/webhooks/meta` and `/api/webhooks/whatsapp` with optional `X-Hub-Signature-256` verification, plus CSV import/export and JSON backup.

## Run Locally
Requires Node.js `>= 20` (zero runtime dependencies):

```bash
npm start
```

The server starts on `http://localhost:3456` (configurable via `PORT`).

## Deploy to a Live HTTPS URL
1. Push this folder to a GitHub repository.
2. Deploy as a Node web service on **Render**, **Railway**, **Fly.io**, or **Google Cloud Run** (`node server.js`, start command `npm start`), or use the included `Dockerfile`.
3. Open **Meta & WhatsApp** in the CRM to copy your live HTTPS callback URLs and register them in **Meta for Developers**.

## Mobile & Play Store (Android)
See [PLAY_STORE_GUIDE.md](PLAY_STORE_GUIDE.md) for rebuilding the installable `.apk` and signed Google Play Store `.aab` bundle with Capacitor.
