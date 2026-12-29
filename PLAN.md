# Plan toward a real-user MVP (Evere)

| Phase | Scope | Status |
|---|---|---|
| 0 | PWA skeleton, NL/EN/FR, Docker image, GHCR publish | done |
| 1 | Container smoke test in CI, data tests, translation cleanup, accessibility basics, privacy page | done |
| 2 | **Contribution framework** (design below): accounts, hazard/route submissions with photos, moderation queue, abuse limits, GDPR export/erase | built, see status notes in README |
| 3 | John enters his Evere routes and photos through the framework (replaces manual photo linking and route-line import); GPX import is supported for routes | next, needs John |
| 4 | UX polish: install prompt, "my location", photo zoom, offline indicator, edit-suggestions on existing points | todo |
| 5 | Before going public: native-speaker review of translations, replace the public OSM tile server with a hosted provider, privacy-friendly analytics, legal review of privacy text and contribution licence, Playwright UI tests + axe in CI, pin base image digest | todo |
| 6 | Monetisation, more exam centres, optional email magic-link/password reset | later |

## Parked: point 5
Point 5 (roundabout with 2 lanes, 50.9053, 4.5856) is ~20 km from Evere. It is hidden from the map and list but kept in `public/data/evere.json` with `"hidden": true` and in the database. Future work: check whether the coordinates are wrong or it belongs to another exam route/centre, then fix and unhide.

## Contribution framework design
- **Stack** (John's defaults): one Node 24 container, no framework, no build step, SQLite via `node:sqlite` in a Docker volume (`/data`), vanilla JS front end, Leaflet vendored. Behind Pangolin on its own subdomain.
- **Accounts**: username + password (scrypt), optional email, consent recorded. Session in `HttpOnly; SameSite=Strict` cookie (`Secure` with `COOKIE_SECURE=true`). Roles: user, moderator, admin. First admin from `ADMIN_USERNAME/ADMIN_PASSWORD`.
- **Submissions**: `hazard` (location, text in NL/EN/FR with at least one filled, up to 3 JPEG photos) and `route` (name + polyline drawn on the map or imported from GPX). Everything starts as `pending`.
- **Moderation** (`/mod.html`): moderators see a mini map, edit text/name, approve (publishes) or reject with a note; admins manage roles; every action is written to an audit table. Hidden/unpublish endpoints exist.
- **Photos**: browser resizes to 1600 px JPEG; server accepts JPEG by magic bytes only, strips EXIF/XMP/comments, stores under random names, serves them publicly only once attached to an approved point.
- **Abuse protection**: CSRF header on every write, login throttling per IP and per username (in the DB), registration throttling per IP, 5 submissions/day for new users (20 after 3 approvals), 30 photos/day, pending cap, body size limits, strict CSP, no inline scripts.
- **GDPR basics**: consent checkbox, data export, self-service account erasure (approved content stays anonymous, pending content and unattached photos deleted), hashed IPs kept 2 days, privacy page in 3 languages (draft).
- **Not in this phase**: password reset by email, 2FA, per-contribution edit history, automated spam detection, user-facing edit of approved points.
