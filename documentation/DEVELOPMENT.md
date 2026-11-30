# Development guide

Setup, data seeding, images and everyday commands. Start with the quick start in the [README](../README.md).

## Getting started

Requirements: Node.js 22.9+ (the scripts use `node --env-file-if-exists`; developed on Node 24) and npm 10+.

```bash
npm install                       # installs server + client (npm workspaces)
cp server/.env.example server/.env  # then fill in real values locally (never commit .env)
npm run dev                       # API on http://localhost:4000, app on http://localhost:5173
```

The client proxies `/api` to the API in development, so the session cookie is same-origin.

## MongoDB Atlas

`MONGODB_URI` is read **only** from `server/.env` (git-ignored). It is validated at startup,
never logged and never sent to the client. Tests do not need it - they use an in-memory MongoDB.

## First-time data

```bash
npm run seed:admin   # creates the first admin from ADMIN_SEED_EMAIL / ADMIN_SEED_PASSWORD in server/.env
npm run seed         # reference categories (safe to re-run; never overwrites admin edits)
npm run seed -- --samples   # also adds demo businesses, offers, events and news labelled "Sample data" (local dev/test only; always refused in production)
```

## Upgrading an existing database to two-level categories

If you ran `npm run seed` before business submissions were added:

```bash
npm run seed                                # adds main categories, attaches existing ones (non-destructive)
npm run migrate:categories                  # dry run: shows what would change
npm run migrate:categories -- --apply       # moves business category references, backfills keys
```

## Images (Cloudinary)

Photo uploads use **Cloudinary** (signed direct uploads). Add these three variables to `server/.env`
(values from Cloudinary Console -> Settings -> API Keys; no quotes or spaces):

```
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
```

Then restart the server (`npm run dev` reads `server/.env` only when it starts) and verify:

```bash
npm run check:media   # reports missing variable names, then checks the credentials with Cloudinary
```

Until all three are set, everything else works but `POST /api/v1/media/sign` returns
`503 SERVICE_UNAVAILABLE`, the upload button shows "Photo uploads are not available yet", and the server
logs `image uploads disabled` with the missing names at startup. The secret never leaves the server.

## Common commands

| Command | What it does |
|---------|--------------|
| `npm run dev` | Run API and web app together |
| `npm test` | Server (Vitest + Supertest + mongodb-memory-server) and client (Vitest + Testing Library) tests |
| `npm run lint` | ESLint for server and client |
| `npm run build` | Production build of the web app (`client/dist`) |
| `npm run check:media` | Check the Cloudinary (image upload) configuration |
| `npm run demo` | Local demo stack with in-memory data and demo accounts (development only) |
| `npm run cleanup:evidence` | Evidence retention: dry run; add `-- --apply` to delete files 180 days after the final decision |
| `npm run check:launch` | Read-only launch readiness report (see `LAUNCH.md`) |

The first server test run downloads a MongoDB binary for `mongodb-memory-server` (cached afterwards).
