# Mana Tenali

**A local discovery and community platform for Tenali, Andhra Pradesh.** Find businesses, food, offers, events and local news in one place, in Telugu or English.

**Live app:** [manatenali.vercel.app](https://manatenali.vercel.app)

[![CI](https://github.com/221FA04030/ManTenali/actions/workflows/ci.yml/badge.svg)](https://github.com/221FA04030/ManTenali/actions/workflows/ci.yml)
![Node.js 22+](https://img.shields.io/badge/node-%3E%3D22.9-339933?logo=node.js&logoColor=white)
![React 18](https://img.shields.io/badge/react-18-61DAFB?logo=react&logoColor=black)
![MongoDB Atlas](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)

---

## Contents

- [Why this project](#why-this-project)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [How content flows](#how-content-flows)
- [Project structure](#project-structure)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Testing and CI](#testing-and-ci)
- [Deployment](#deployment)
- [Engineering decisions](#engineering-decisions)
- [Documentation](#documentation)
- [Roadmap](#roadmap)

## Why this project

In a town like Tenali, information about shops, eateries, offers, events and civic notices (power cuts, water supply, weather) lives across word of mouth, social media posts and messaging groups. Mana Tenali puts it in one searchable place. Business owners manage their own listings, residents contribute events and posts, and admins moderate what goes live.

## Features

**For residents and visitors**
- Browse and search businesses, food places, offers, events and news. Search works on partial words, in Telugu or English, and falls back to one-typo matching when nothing matches.
- "Near me" filtering by location or by area, with map views (Leaflet).
- Food listings with menus, cuisines, price range, veg-only filter and "open now" (including hours that run past midnight).
- Live offers with validity in India time; upcoming, all-day and cancelled events; pinned and time-limited notices.
- Save items, write one review per business, share, and report content or send suggestions.
- Community posts with likes and comments.
- Full Telugu and English interface (i18next).

**For business owners**
- Submit a business for review, save drafts, resubmit after rejection.
- Manage details, opening hours, photos, menus and offers for their own listings.

**For admins**
- Review queues for business and event submissions (approve, reject with reason, request changes). Event submissions carry private evidence files that only the submitter and admins can open.
- Content moderation across every content type (archive, restore, permanent delete) with an append-only audit log.
- Reports queue, user management (roles, block/unblock), and anonymous usage metrics.
- News import: pulls public posts from a local news Instagram account through Apify as **drafts** for an admin to review. Nothing is published automatically.

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, Vite, React Router, TanStack Query, React Hook Form, Zod, Tailwind CSS, i18next, Leaflet |
| Backend | Node.js 22+, Express, Mongoose, Zod validation, JWT session cookies, Google sign-in (`google-auth-library`) |
| Database | MongoDB Atlas (production); `mongodb-memory-server` for tests and the local demo |
| Security | Helmet, express-rate-limit, express-mongo-sanitize, bcrypt, CORS and origin checks, CSP and HSTS headers on Vercel |
| Media | Cloudinary signed direct uploads |
| Observability | Pino structured logs, Sentry (optional, server and client), `/api/v1/health` endpoint |
| Testing | Vitest, Supertest, React Testing Library, jsdom |
| CI/CD | GitHub Actions (lint, test, build, `npm audit`); web app on Vercel; API on Render, auto-deployed from `main` via `render.yaml` |

## Architecture

```mermaid
flowchart LR
    U[Browser<br/>React SPA] -->|HTTPS| V[Vercel<br/>static app + /api rewrite]
    V -->|/api/*| R[Render<br/>Express API]
    R --> M[(MongoDB Atlas)]
    R -->|signed uploads| C[Cloudinary]
    U -->|direct upload with<br/>one-time signature| C
    R -.->|errors, optional| S[Sentry]
    A[Apify<br/>scheduled task] -->|webhook + shared secret| R
```

- **Same-site session cookies.** Vercel rewrites `/api/*` to the Render service, so the browser talks to a single origin and the `SameSite=Lax` cookie stays first-party. No third-party cookies are involved.
- **Modular monolith API.** Each feature in `server/src/modules/<feature>/` has its own routes, controller, service, model, validation and tests (19 modules: auth, businesses, offers, events, news, search, home, reviews, favorites, reports, moderation, community, analytics, media, …).
- **Secrets stay on the server.** The browser only ever receives public values (`VITE_*`) and one-time Cloudinary upload signatures.
- **Fails fast in production.** On startup the API validates its environment. It refuses to run with an `http://` origin, a bad cookie domain or a local database, and names the wrong variable without printing its value.

## How content flows

```mermaid
flowchart LR
    S[User submits<br/>business or event] --> P[Pending review]
    P -->|admin approves| L[Published]
    P -->|admin rejects<br/>with reason| X[Rejected] -->|owner edits and resubmits| P
    P -->|admin requests changes| CH[Changes requested] --> P
    L -->|report or admin action| H[Archived<br/>restorable]
    H -->|admin restores| L
```

Public lists, search, the Home feed and saved items only ever show published content. Archived items answer `404` at their own URL.

## Project structure

```
ManTenali/
├── client/                 React + Vite single-page app (deployed to Vercel)
│   ├── src/app/            app shell, routing, providers
│   ├── src/features/       one folder per feature (businesses, food, offers, events, news, admin, …)
│   ├── src/components/ui/  shared UI components
│   ├── src/lib/            API client and utilities
│   ├── src/locales/        en.json, te.json
│   └── vercel.json         build, SPA rewrite, /api proxy, security headers
├── server/                 Express API (deployed to Render)
│   ├── src/modules/        feature modules: routes, controller, service, model, validation, tests
│   ├── src/common/         middleware, errors, auth helpers
│   ├── src/config/         environment loading and validation
│   └── src/scripts/        seed, demo, migrations, launch and media checks
├── documentation/          API reference, development guide, demo data, news import
├── .github/workflows/      CI pipeline
├── render.yaml             Render Blueprint for the API
├── DECISIONS.md            implementation decisions
├── DEPLOY.md               deployment guide
└── LAUNCH.md               launch checklist and audit results
```

## Quick start

**Requirements:** Node.js 22.9+ and npm 10+.

```bash
git clone https://github.com/221FA04030/ManTenali.git
cd ManTenali
npm install
```

**Option A: try it with demo data (no database or accounts needed)**

```bash
npm run demo    # in-memory MongoDB + sample data; web app on http://localhost:5174
```

Demo accounts and what the sample data covers are listed in [documentation/DEMO.md](documentation/DEMO.md). The demo never reads `server/.env` and cannot touch a real database.

**Option B: develop against your own MongoDB Atlas database**

```bash
cp server/.env.example server/.env    # fill in MONGODB_URI, JWT_SECRET, CLIENT_ORIGIN
npm run seed:admin                    # first admin, from ADMIN_SEED_EMAIL / ADMIN_SEED_PASSWORD
npm run seed                          # reference categories
npm run dev                           # API on http://localhost:4000, app on http://localhost:5173
```

More setup detail (Cloudinary, category migration, all commands) is in [documentation/DEVELOPMENT.md](documentation/DEVELOPMENT.md).

## Environment variables

The full annotated lists are in [`server/.env.example`](server/.env.example) and [`client/.env.example`](client/.env.example). `.env` files are git-ignored.

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | yes | MongoDB Atlas connection string |
| `JWT_SECRET` | yes | Signs session tokens (long random value) |
| `CLIENT_ORIGIN` | yes | Allowed browser origins (CORS and origin check) |
| `COOKIE_DOMAIN` | production | Shared parent domain for the session cookie |
| `GOOGLE_CLIENT_ID` | optional | Enables Google sign-in |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | optional | Enables photo uploads |
| `SENTRY_DSN` | optional | Error reporting |
| `APIFY_TOKEN`, `APIFY_WEBHOOK_SECRET` | optional | News import (manual and scheduled) |

Optional services switch off cleanly when their variables are missing. For example, uploads return `503` and the UI says "Photo uploads are not available yet".

## Testing and CI

```bash
npm test        # server and client test suites
npm run lint    # ESLint for both workspaces
npm run build   # production build of the client
```

- **Server:** Vitest + Supertest against an in-memory MongoDB. Tests exercise real HTTP routes, auth and permissions, validation and moderation rules.
- **Client:** Vitest + React Testing Library in jsdom.
- **CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every pull request and push to `main`: `npm ci`, lint, tests, build, and `npm audit --omit=dev --audit-level=high`. It uses read-only permissions, cancels superseded runs and caches the MongoDB test binary.

## Deployment

| Part | Platform | Notes |
|---|---|---|
| Web app | Vercel | Root directory `client`; `vercel.json` sets security headers and proxies `/api/*` to the API |
| API | Render | Defined in [`render.yaml`](render.yaml): Node 22, Singapore region, health check `/api/v1/health`, auto-deploy from `main` |
| Database | MongoDB Atlas | Connection string set only in Render's environment |
| Images | Cloudinary | Signed direct uploads from the browser |

Step-by-step instructions, including first-time production data, are in [DEPLOY.md](DEPLOY.md). The pre-launch checklist is in [LAUNCH.md](LAUNCH.md).

## Engineering decisions

A few of the choices in the code and docs. The step-by-step log is in [DECISIONS.md](DECISIONS.md):

- **Modular monolith.** One deployable Express API, organised into feature modules that each own their routes, service, model, validation and tests.
- **Role checks read from the database on every request.** A role sent by the browser is ignored, and users can't change their own role.
- **Soft archive before delete.** Moderation reuses each content type's `hidden` status, so every public query already excludes archived items. Permanent deletion needs an explicit confirmation and is written to the audit log.
- **Privacy-light analytics.** Usage events store only a random browser id: no account, IP, search words or location. They expire after 180 days.
- **Measured, not assumed.** The local production-build audit recorded 0 axe-core WCAG 2.1 A/AA violations across 26 screens, about 146 KB of compressed JavaScript on first load, and API p95 latency of 8–45 ms against a local database. Details and methodology are in [LAUNCH.md](LAUNCH.md).

## Documentation

| Document | Contents |
|---|---|
| [documentation/API.md](documentation/API.md) | Endpoint reference for every module |
| [documentation/DEVELOPMENT.md](documentation/DEVELOPMENT.md) | Local setup, seeding, migrations, Cloudinary, command reference |
| [documentation/DEMO.md](documentation/DEMO.md) | Demo stack, demo accounts and sample-data coverage |
| [documentation/NEWS_IMPORT.md](documentation/NEWS_IMPORT.md) | Instagram news import through Apify, scheduled webhook setup |
| [DECISIONS.md](DECISIONS.md) | Implementation decisions |
| [DEPLOY.md](DEPLOY.md) | Production deployment |
| [LAUNCH.md](LAUNCH.md) | Launch checklist, accessibility and performance results |

## Roadmap

Known gaps and next steps, taken from the project docs:

- Speech-to-text for imported news Reels (currently marked "not transcribed" for the admin to check by hand).
- A custom domain for the app and API (the app currently runs on the Vercel address with the API proxied).
- Prefetching the Home feed earlier to shorten time to content on slow connections.
