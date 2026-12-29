const LANGS = ['nl', 'en', 'fr'];
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const BBOX = { latMin: 49.4, latMax: 51.6, lonMin: 2.5, lonMax: 6.5 }; // Belgium
const coordOk = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && lat >= BBOX.latMin && lat <= BBOX.latMax && lon >= BBOX.lonMin && lon <= BBOX.lonMax;
const r6 = (n) => Math.round(n * 1e6) / 1e6;

export function validateHazard(p) {
  if (!p || typeof p !== 'object') throw bad('payload');
  const lat = Number(p.lat), lon = Number(p.lon);
  if (!coordOk(lat, lon)) throw bad('coordinates');
  const text = {};
  for (const l of LANGS) text[l] = str(p.text?.[l], 600);
  if (!LANGS.some(l => text[l])) throw bad('text');
  const photos = Array.isArray(p.photos) ? p.photos.map(String) : [];
  if (photos.length > 3 || photos.some(x => !/^[a-f0-9]{32}$/.test(x))) throw bad('photos');
  return { lat: r6(lat), lon: r6(lon), text, photos };
}

export function validateRoute(p) {
  if (!p || typeof p !== 'object') throw bad('payload');
  const name = str(p.name, 80);
  if (!name) throw bad('name');
  if (!Array.isArray(p.coords) || p.coords.length < 2 || p.coords.length > 2000) throw bad('coords');
  const coords = p.coords.map(c => {
    const lat = Number(c?.[0]), lon = Number(c?.[1]);
    if (!coordOk(lat, lon)) throw bad('coordinates');
    return [r6(lat), r6(lon)];
  });
  return { name, coords };
}

export function validateCredentials({ username, password }) {
  const u = str(username, 30);
  if (!/^[A-Za-z0-9_.-]{3,30}$/.test(u)) throw bad('username');
  if (typeof password !== 'string' || password.length < 10 || password.length > 200) throw bad('password');
  return { username: u, password };
}
export function validateEmail(e) {
  const v = str(e, 200);
  if (!v) return null;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw bad('email');
  return v;
}
