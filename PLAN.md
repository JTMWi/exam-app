# Plan toward a real-user MVP (Evere)

| Phase | Scope | Status |
|---|---|---|
| 0 | PWA skeleton, NL/EN/FR, Docker image, GHCR publish | done |
| 1 | Container smoke test in CI, data tests, translation cleanup (FR gaps on 12/18), point 5 "outside Evere" handling, accessibility basics, privacy/info page | done |
| 2 | Route line (needs route as KML/GPX from John), link photos to points (needs John's mapping), resize photos to web size | blocked on John |
| 3 | UX polish: install prompt, "my location" on map, photo gallery/zoom, per-point deep links, offline indicator | todo |
| 4 | Before going public: native-speaker review of translations, replace OSM public tile server with a hosted tile provider or own tiles (OSM policy discourages production use), privacy-friendly analytics (e.g. Plausible/Umami), proper legal review of disclaimer/privacy text | todo |
| 5 | Monetisation and user contributions (accounts, moderation), more exam centres | later |
