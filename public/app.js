import { STRINGS, LANGS, detectLang, textFor } from './i18n.js';
import { initContrib } from './contrib.js';

let lang = detectLang();
let data, map, markers = new Map(), selected = null, evereBounds = null, panelOverride = null, contrib = null;
const t = (k) => STRINGS[lang][k] ?? STRINGS.en[k] ?? k;
const $ = (s) => document.querySelector(s);
const isNear = (p) => Math.abs(p.lat - data.centre.lat) < 0.06 && Math.abs(p.lon - data.centre.lon) < 0.12;
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Live API first; the bundled snapshot keeps the app usable offline or if the API is down.
async function loadData() {
  try {
    const r = await fetch('/api/centres/evere');
    if (r.ok) return await r.json();
  } catch { /* fall through */ }
  const d = await (await fetch('data/evere.json')).json();
  return { centre: d.centre, routes: [], points: d.points.filter(p => !p.hidden).map(p => ({ ...p, source: 'official' })) };
}

async function init() {
  data = await loadData();
  map = L.map('map').setView([data.centre.lat, data.centre.lon], 13);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
  L.marker([data.centre.lat, data.centre.lon], { icon: L.divIcon({ className: 'pin centre', html: '\u2605', iconSize: [30, 30] }), title: data.centre.name }).addTo(map);
  for (const r of data.routes || []) L.polyline(r.coords, { color: '#1d4ed8', weight: 4, opacity: 0.8 }).bindTooltip(r.name).addTo(map);
  for (const p of data.points) {
    const m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: 'pin' + (p.source === 'user' ? ' user' : ''), html: String(p.id), iconSize: [30, 30] }), keyboard: true, title: `${p.id}`, alt: `${p.id}` });
    m.on('click', () => select(p.id));
    m.addTo(map);
    markers.set(p.id, m);
  }
  const near = data.points.filter(isNear);
  evereBounds = L.latLngBounds((near.length ? near : data.points).map(p => [p.lat, p.lon])).pad(0.1);
  map.fitBounds(evereBounds);
  document.querySelectorAll('#langs button').forEach(b => b.addEventListener('click', () => { lang = b.dataset.lang; localStorage.setItem('lang', lang); render(); contrib.rerenderAcct(); }));
  contrib = initContrib({ map, t, getLang: () => lang, setPanel: (node) => { panelOverride = node; renderPanel(); }, rerender: render });
  const hash = parseInt(location.hash.slice(1), 10);
  render();
  if (hash) select(hash, true);
}

function select(id, silent) {
  const p = data.points.find(x => x.id === id);
  if (!p) return;
  selected = id;
  history.replaceState(null, '', `#${id}`);
  if (!silent) map.panTo([p.lat, p.lon]);
  markers.forEach((m, k) => m.getElement()?.classList.toggle('active', k === id));
  renderPanel();
}

function photoHtml(p) {
  if (!p.photos?.length) return `<div class="nophoto">${esc(t('noPhoto'))}</div>`;
  return p.photos.map(src => `<img src="${esc(src)}" alt="" loading="lazy">`).join('');
}

function renderPanel() {
  const panel = $('#panel');
  if (panelOverride) { panel.replaceChildren(panelOverride); return; }
  const p = data.points.find(x => x.id === selected);
  let html = '';
  if (p) {
    html += `<section class="detail"><h2>${esc(t('hazard'))} ${p.id}</h2><p>${esc(textFor(p.text, lang))}</p>${isNear(p) ? '' : `<p class="far">${esc(t('outside'))} <button data-back>${esc(t('backToEvere'))}</button></p>`}<div class="photos">${photoHtml(p)}</div>
      <div class="nav"><button data-go="-1">\u2039 ${esc(t('prev'))}</button><button data-go="1">${esc(t('next'))} \u203a</button></div></section>`;
  } else html += `<p class="hint">${esc(t('pickPoint'))}</p>`;
  html += `<h3>${esc(t('list'))}</h3><ol class="list">` + data.points.map(q => `<li><button data-id="${q.id}" class="${q.id === selected ? 'on' : ''}"><b>${q.id}</b> ${esc(textFor(q.text, lang))}</button></li>`).join('') + '</ol>';
  panel.innerHTML = html;
  panel.querySelectorAll('.photos img').forEach(img => img.addEventListener('error', () => { const d = document.createElement('div'); d.className = 'nophoto'; d.textContent = t('noPhoto'); img.replaceWith(d); }));
  panel.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => select(+b.dataset.id)));
  panel.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => map.fitBounds(evereBounds)));
  panel.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
    const i = data.points.findIndex(x => x.id === selected) + +b.dataset.go;
    select(data.points[(i + data.points.length) % data.points.length].id);
  }));
}

function render() {
  document.documentElement.lang = lang;
  document.title = `Exam Map \u2013 ${t('title')}`;
  $('#title').textContent = t('title');
  $('#privacy').textContent = t('privacy');
  $('#skip').textContent = t('skip');
  document.querySelectorAll('#langs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  if (!panelOverride) renderPanel();
}

init();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
