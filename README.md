# exam-app

Mobile-first PWA for Belgian driving exam preparation, starting with the Evere exam centre (NL/EN/FR).

- Static site, no build step. Leaflet (vendored) + OpenStreetMap tiles.
- Data: `data/evere.json` (35 hazard points with NL/EN/FR text; `photos` is a list of image paths, empty until photos are linked).
- Run: `python3 -m http.server 8000` then open http://localhost:8000
- Not yet done: exam route line (source KMZ only contains the points), photo linking, deployment.
