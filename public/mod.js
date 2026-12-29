import { h, api } from './dom.js';
const state = document.getElementById('state'), list = document.getElementById('list');
const LANGS = ['nl', 'en', 'fr'];

async function load() {
  const { user } = await api('GET', '/api/me');
  if (!user || user.role === 'user') { state.textContent = 'Moderators only. Sign in on the main page with a moderator account.'; return; }
  const items = await api('GET', '/api/mod/submissions?status=pending');
  state.textContent = items.length ? `${items.length} pending` : 'Nothing to review.';
  list.replaceChildren(...items.map(card));
}

function card(s) {
  const note = h('input', { placeholder: 'Note to contributor (optional)', maxlength: 500, style: 'width:100%' });
  const msg = h('p', { class: 'msg', role: 'alert' });
  const mini = h('div', { class: 'mini' });
  const el = h('section', { class: 'card' }, h('h3', {}, `#${s.id} ${s.kind} by ${s.author ?? '(deleted user)'}`), mini);
  const edits = {};
  if (s.kind === 'hazard') {
    for (const l of LANGS) {
      const ta = h('textarea', { rows: 2, style: 'width:100%', lang: l }); ta.value = s.payload.text[l] || '';
      ta.addEventListener('input', () => { edits.text = Object.fromEntries(LANGS.map(k => [k, el.querySelector(`textarea[lang=${k}]`).value])); });
      el.append(h('label', {}, l.toUpperCase(), ta));
    }
    if (s.payload.photos.length) el.append(h('div', { class: 'thumbs' }, s.payload.photos.map(id => h('a', { href: `/photos/${id}.jpg`, target: '_blank' }, h('img', { src: `/photos/${id}.jpg`, alt: '' })))));
  } else {
    const nm = h('input', { value: s.payload.name, style: 'width:100%' });
    nm.addEventListener('input', () => { edits.name = nm.value; });
    el.append(h('label', {}, 'Name', nm), h('p', {}, `${s.payload.coords.length} points`));
  }
  const act = async (action) => {
    try { await api('POST', `/api/mod/submissions/${s.id}`, { action, note: note.value, payload: action === 'approve' && Object.keys(edits).length ? edits : undefined }); el.remove(); }
    catch (e) { msg.textContent = e.message; }
  };
  el.append(note, h('p', {}, h('button', { class: 'btn primary', onclick: () => act('approve') }, 'Approve'), ' ', h('button', { class: 'btn danger', onclick: () => act('reject') }, 'Reject')), msg);
  queueMicrotask(() => {
    const m = L.map(mini, { scrollWheelZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(m);
    if (s.kind === 'hazard') { L.marker([s.payload.lat, s.payload.lon]).addTo(m); m.setView([s.payload.lat, s.payload.lon], 17); }
    else { const pl = L.polyline(s.payload.coords).addTo(m); m.fitBounds(pl.getBounds()); }
  });
  return el;
}
load().catch(e => { state.textContent = e.message; });
