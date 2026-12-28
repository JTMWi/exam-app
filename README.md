# exam-app

Mobile-first PWA for Belgian driving exam preparation, starting with the Evere exam centre (NL/EN/FR).

- Static site, no build step. Leaflet (vendored) + OpenStreetMap tiles.
- Data: `data/evere.json` (35 hazard points with NL/EN/FR text; `photos` is a list of image paths, empty until photos are linked).
- Run: `python3 -m http.server 8000` then open http://localhost:8000
- Not yet done: exam route line (source KMZ only contains the points), photo linking, deployment.

## Docker
- `docker compose up -d --build` serves on http://127.0.0.1:8080 (non-root nginx, read-only filesystem, health at `/healthz`).
- Pushes to `main` build and publish `ghcr.io/jtmwi/exam-app:latest` via GitHub Actions.
- Going public: put it behind a reverse proxy or Pangolin on its own subdomain with HTTPS; the port is bound to localhost on purpose. Security headers and CSP are in `nginx.conf` / `security_headers.conf`.
