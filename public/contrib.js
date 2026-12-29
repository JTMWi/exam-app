import { h, api } from './dom.js';
import { LANGS } from './i18n.js';

// Account menu, login/register, and the contribution forms (hazard point + route).
export function initContrib({ map, t, getLang, setPanel, rerender }) {
  let user = null;
  let cleanup = null; // removes temporary map layers/handlers
  const acct = document.getElementById('acct');

  async function refreshUser() { try { user = (await api('GET', '/api/me')).user; } catch { user = null; } renderAcct(); }

  function renderAcct() {
    acct.replaceChildren();
    if (!user) { acct.append(h('button', { class: 'btn', onclick: () => authDialog() }, t('signIn'))); return; }
    acct.append(
      h('button', { class: 'btn primary', onclick: contributeMenu }, t('add')),
      h('button', { class: 'btn', onclick: accountDialog, 'aria-label': user.username }, '\u{1F464} ' + user.username),
    );
  }

  function dialog(title, ...content) {
    const d = h('dialog', { class: 'dlg', 'aria-label': title });
    d.append(h('h2', {}, title), ...content, h('p', {}, h('button', { class: 'btn', type: 'button', onclick: () => d.close() }, t('cancel'))));
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
    return d;
  }
  const msg = () => h('p', { class: 'msg', role: 'alert' });
  const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);

  function authDialog(mode = 'login') {
    const m = msg();
    const u = h('input', { name: 'username', autocomplete: 'username', required: true, maxlength: 30 });
    const p = h('input', { name: 'password', type: 'password', autocomplete: mode === 'login' ? 'current-password' : 'new-password', required: true, minlength: mode === 'login' ? 1 : 10 });
    const e = h('input', { name: 'email', type: 'email', autocomplete: 'email' });
    const c = h('input', { type: 'checkbox', required: true });
    const form = h('form', {
      onsubmit: async (ev) => {
        ev.preventDefault(); m.textContent = '';
        try {
          const body = { username: u.value, password: p.value };
          if (mode === 'register') { body.email = e.value; body.consent = c.checked; }
          await api('POST', mode === 'login' ? '/api/login' : '/api/register', body);
          d.close(); await refreshUser();
        } catch (er) { m.textContent = `${t('error')}: ${er.message}`; }
      },
    }, field(t('username'), u), field(t('password'), p),
    mode === 'register' ? [field(t('email'), e), h('label', { class: 'check' }, c, ' ', t('consent'), ' ', h('a', { href: 'privacy.html', target: '_blank' }, t('privacy')))] : null,
    h('p', {}, h('button', { class: 'btn primary', type: 'submit' }, mode === 'login' ? t('signIn') : t('register'))), m);
    const d = dialog(mode === 'login' ? t('signIn') : t('register'), form,
      h('p', {}, h('button', { class: 'link', type: 'button', onclick: () => { d.close(); authDialog(mode === 'login' ? 'register' : 'login'); } }, mode === 'login' ? t('register') : t('signIn'))));
  }

  async function accountDialog() {
    const list = h('ul', { class: 'mine' });
    const m = msg();
    const load = async () => {
      const subs = await api('GET', '/api/submissions/mine');
      list.replaceChildren(...subs.map(s => h('li', {},
        h('b', {}, s.kind === 'route' ? `${t('route')}: ${s.payload.name}` : `${t('hazard')}: ${(s.payload.text[getLang()] || s.payload.text.en || s.payload.text.nl || s.payload.text.fr || '').slice(0, 60)}`),
        h('span', { class: `st ${s.status}` }, t(s.status)), s.note ? h('em', {}, ` \u2014 ${s.note}`) : null,
        s.status === 'pending' ? h('button', { class: 'link', onclick: async () => { await api('DELETE', `/api/submissions/${s.id}`); load(); } }, t('withdraw')) : null)));
    };
    await load();
    const d = dialog(t('mine'), list,
      user.role !== 'user' ? h('p', {}, h('a', { href: 'mod.html' }, t('moderation'))) : null,
      h('p', {}, h('a', { class: 'btn', href: '/api/me/export', download: 'my-data.json' }, t('exportData')),
        h('button', { class: 'btn', onclick: async () => { await api('POST', '/api/logout', {}); d.close(); await refreshUser(); } }, t('signOut'))),
      h('details', {}, h('summary', {}, t('deleteAccount')),
        h('form', { onsubmit: async (ev) => { ev.preventDefault(); try { await api('DELETE', '/api/me', { password: ev.target.pw.value }); d.close(); await refreshUser(); } catch (er) { m.textContent = `${t('error')}: ${er.message}`; } } },
          field(t('confirmDelete'), h('input', { name: 'pw', type: 'password', autocomplete: 'current-password', required: true })), h('button', { class: 'btn danger', type: 'submit' }, t('deleteAccount')))), m);
  }

  function contributeMenu() {
    const d = dialog(t('add'),
      h('p', {}, h('button', { class: 'btn primary', onclick: () => { d.close(); hazardForm(); } }, t('addHazard'))),
      h('p', {}, h('button', { class: 'btn primary', onclick: () => { d.close(); routeForm(); } }, t('addRoute'))));
  }

  function finish() { if (cleanup) cleanup(); cleanup = null; setPanel(null); rerender(); }

  function hazardForm() {
    let marker = null;
    const m = msg();
    const onClick = (e) => { if (!marker) { marker = L.marker(e.latlng, { draggable: true }).addTo(map); } else marker.setLatLng(e.latlng); };
    map.on('click', onClick);
    cleanup = () => { map.off('click', onClick); if (marker) marker.remove(); };
    const texts = Object.fromEntries(LANGS.map(l => [l, h('textarea', { rows: 3, maxlength: 600, lang: l })]));
    const files = h('input', { type: 'file', accept: 'image/*', multiple: true });
    const form = h('form', {
      onsubmit: async (ev) => {
        ev.preventDefault(); m.textContent = '';
        if (!marker) { m.textContent = t('needPlace'); return; }
        if (!LANGS.some(l => texts[l].value.trim())) { m.textContent = t('needText'); return; }
        try {
          const ids = [];
          for (const f of [...files.files].slice(0, 3)) ids.push((await api('POST', '/api/photos', await resizeJpeg(f), true)).id);
          const ll = marker.getLatLng();
          await api('POST', '/api/submissions', { kind: 'hazard', payload: { lat: ll.lat, lon: ll.lng, text: Object.fromEntries(LANGS.map(l => [l, texts[l].value])), photos: ids } });
          finish(); alertDone();
        } catch (er) { m.textContent = `${t('error')}: ${er.message}`; }
      },
    }, h('h2', {}, t('addHazard')), h('p', { class: 'hint' }, t('tapMap')),
    LANGS.map(l => field(`${t('textIn')} ${l.toUpperCase()}`, texts[l])), field(t('photos'), files),
    h('p', {}, h('button', { class: 'btn primary', type: 'submit' }, t('send')), ' ', h('button', { class: 'btn', type: 'button', onclick: finish }, t('cancel'))), m);
    setPanel(form);
  }

  function routeForm() {
    const pts = []; let line = null;
    const m = msg();
    const draw = () => { if (line) line.remove(); line = pts.length ? L.polyline(pts, { color: '#dc2626', weight: 4 }).addTo(map) : null; count.textContent = `${pts.length}`; };
    const onClick = (e) => { pts.push([e.latlng.lat, e.latlng.lng]); draw(); };
    map.on('click', onClick);
    cleanup = () => { map.off('click', onClick); if (line) line.remove(); };
    const name = h('input', { maxlength: 80, required: true });
    const count = h('b', {}, '0');
    const gpx = h('input', { type: 'file', accept: '.gpx,application/gpx+xml' });
    gpx.addEventListener('change', async () => {
      const doc = new DOMParser().parseFromString(await gpx.files[0].text(), 'application/xml');
      const found = [...doc.querySelectorAll('trkpt, rtept')].map(n => [parseFloat(n.getAttribute('lat')), parseFloat(n.getAttribute('lon'))]).filter(c => c.every(Number.isFinite));
      const step = Math.max(1, Math.ceil(found.length / 1500));
      pts.splice(0, pts.length, ...found.filter((_, i) => i % step === 0));
      draw(); if (pts.length) map.fitBounds(L.latLngBounds(pts));
    });
    const form = h('form', {
      onsubmit: async (ev) => {
        ev.preventDefault(); m.textContent = '';
        if (pts.length < 2) { m.textContent = t('tapRoute'); return; }
        try { await api('POST', '/api/submissions', { kind: 'route', payload: { name: name.value, coords: pts } }); finish(); alertDone(); }
        catch (er) { m.textContent = `${t('error')}: ${er.message}`; }
      },
    }, h('h2', {}, t('addRoute')), h('p', { class: 'hint' }, t('tapRoute')), field(t('routeName'), name),
    h('p', {}, count, ' ', '\u2022 ', h('button', { class: 'btn', type: 'button', onclick: () => { pts.pop(); draw(); } }, t('undo')), ' ', h('button', { class: 'btn', type: 'button', onclick: () => { pts.length = 0; draw(); } }, t('clear'))),
    field(t('gpx'), gpx),
    h('p', {}, h('button', { class: 'btn primary', type: 'submit' }, t('send')), ' ', h('button', { class: 'btn', type: 'button', onclick: finish }, t('cancel'))), m);
    setPanel(form);
  }

  const alertDone = () => { const d = dialog(t('add'), h('p', {}, t('sentOk'))); setTimeout(() => d.isConnected && d.close(), 4000); };

  refreshUser();
  return { rerenderAcct: renderAcct };
}

// Shrinks a photo to max 1600px JPEG in the browser; redrawing also drops EXIF/GPS data.
async function resizeJpeg(file) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise((ok, fail) => c.toBlob(b => b ? ok(b) : fail(new Error('image')), 'image/jpeg', 0.85));
}
