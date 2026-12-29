# exam-app

Mobile-first PWA for Belgian driving exam preparation, starting with the Evere exam centre (NL/EN/FR).

- Node 24 server (no framework, no build step) with SQLite (`node:sqlite`) serving the PWA in `public/` and the API in `server/`. Leaflet is vendored in `public/vendor/`.
- Seed data: `public/data/evere.json` (imported into the database on first start; point 5 is parked as hidden, see PLAN.md).
- Run locally: `ADMIN_USERNAME=admin ADMIN_PASSWORD=some-long-password node server/index.js` then open http://localhost:8080 (data in `./data-store`).
- Tests: `npm test` (data checks and API integration tests, Node 22.13+ or 24).
- Not yet done: Playwright UI tests, password reset, deployment. See PLAN.md.

## Docker
- Copy `.env.example` to `.env` and set a real admin password, then `docker compose up -d --build`. Served on http://127.0.0.1:8080; data lives in the `exam-data` volume (back it up).
- Pushes to `main` build and publish `ghcr.io/jtmwi/exam-app:latest` via GitHub Actions after tests and a hardened-container smoke test.
- Going public: put it behind Pangolin on its own subdomain with HTTPS, set `COOKIE_SECURE=true`, and set `PROXY_HOPS=1` only after confirming Pangolin overwrites `X-Forwarded-For` with the real client IP.
