// Arranque, navegación, búsqueda global y atajos.
import { store, initStore, signIn, isCloudConfigured, isDemo, get } from './store.js';
import { $, $$, esc, money, openSheet, toast, closeAllSheets, relDay, fmtTime, emptyState, ym } from './ui.js';
import { viewResumen, viewMovimientos, viewFijos, movSheet, reviewFlow } from './finanzas.js';
import { viewCuentas, migrarCuentas } from './cuentas.js';
import { viewHoy, viewCalendario, viewTareas, viewNotas, tareaSheet, notaSheet, reunionSheet, reunionEdit, notePreview } from './agenda.js';
import { viewAjustes, applyTheme } from './ajustes.js';
import { initNotify } from './notify.js';
import { migrarGrupos } from './grupos.js';
import { viewDeudas, deudaEdit, deudaSheet, saldo as saldoDeuda } from './deudas.js';

const I = {
  hoy: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  tareas: '<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  notas: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  resumen: '<path d="M21.2 15.9A10 10 0 1 1 8 2.8"/><path d="M22 12A10 10 0 0 0 12 2v10z"/>',
  movs: '<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>',
  fijos: '<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  deudas: '<path d="M16 3h5v5"/><path d="M8 21H3v-5"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/><circle cx="12" cy="12" r="2.5"/>',
  cuentas: '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>'
};
const ROUTES = [
  { path: 'hoy', space: 'org', label: 'Hoy', icon: I.hoy, view: viewHoy, fab: quickMenu },
  { path: 'calendario', space: 'org', label: 'Calendario', icon: I.cal, view: viewCalendario, fab: () => reunionEdit(null) },
  { path: 'tareas', space: 'org', label: 'Tareas', icon: I.tareas, view: viewTareas, fab: () => tareaSheet(null), badge: () => store.data.tareas.filter((t) => !t.hecha && t.vence && t.vence < Date.now()).length },
  { path: 'notas', space: 'org', label: 'Notas', icon: I.notas, view: viewNotas, fab: () => notaSheet(null) },
  { path: 'fin', space: 'fin', label: 'Resumen', icon: I.resumen, view: viewResumen, fab: () => movSheet(null) },
  { path: 'fin/movimientos', space: 'fin', label: 'Movimientos', icon: I.movs, view: viewMovimientos, fab: () => movSheet(null), badge: () => store.data.movimientos.filter((m) => m.revisar).length },
  { path: 'fin/fijos', space: 'fin', label: 'Fijos', icon: I.fijos, view: viewFijos, fab: () => movSheet(null), badge: () => store.data.fijos.filter((f) => f.activo !== false && !f.estados?.[ym()] && new Date().getDate() > f.dia).length },
  { path: 'fin/deudas', space: 'fin', label: 'Deudas', icon: I.deudas, view: viewDeudas, fab: () => deudaEdit(null), badge: () => store.data.deudas.filter((d) => d.vence && d.vence < Date.now() && saldoDeuda(d) > 0).length },
  { path: 'fin/cuentas', space: 'fin', label: 'Cuentas', icon: I.cuentas, view: viewCuentas, fab: () => movSheet(null) },
  { path: 'ajustes', space: null, label: 'Ajustes', view: viewAjustes }
];
let current = null; let space = sessionStorage.getItem('mipanel:space') || 'org';
const main = $('#main');

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '') || 'hoy';
  const [path, qs] = raw.split('?');
  return { route: ROUTES.find((r) => r.path === path) || ROUTES[0], params: new URLSearchParams(qs || '') };
}

function renderNav() {
  const svg = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const badge = (r) => { const n = r.badge?.() || 0; return n; };
  const link = (r, side) => {
    const n = badge(r); const cur = current?.path === r.path;
    return side ? `<a href="#/${r.path}" ${cur ? 'aria-current="page"' : ''}>${svg(r.icon)}<span>${r.label}</span>${n ? `<span class="count">${n}</span>` : ''}</a>`
      : `<a href="#/${r.path}" ${cur ? 'aria-current="page"' : ''}><span class="ic">${svg(r.icon)}</span>${r.label}${n ? `<span class="badge-dot">${n > 9 ? '9+' : n}</span>` : ''}</a>`;
  };
  $('#sideNav').innerHTML = `<div class="grp">🗓️ Agenda</div>${ROUTES.filter((r) => r.space === 'org').map((r) => link(r, true)).join('')}
    <div class="grp">💰 Finanzas</div>${ROUTES.filter((r) => r.space === 'fin').map((r) => link(r, true)).join('')}`;
  $('#bottomNav').innerHTML = ROUTES.filter((r) => r.space === space).map((r) => link(r)).join('');
  $('#spOrg').setAttribute('aria-selected', space === 'org'); $('#spFin').setAttribute('aria-selected', space === 'fin');
  $('#sideFoot').innerHTML = store.mode === 'cloud' ? esc(store.user?.email || '') : 'Modo demo';
}

function renderSync() {
  const el = $('#sync');
  const [st, lbl] = store.mode === 'local' ? ['demo', 'Demo'] : !store.online ? ['offline', 'Sin conexión · se guardará'] : store.pending ? ['pending', 'Guardando…'] : ['ok', 'Sincronizado'];
  el.dataset.state = st; el.innerHTML = `<span class="lbl">${lbl}</span>`; el.title = lbl;
}

function renderBanner() {
  const b = $('#banner');
  if (store.mode === 'local' && !sessionStorage.getItem('mipanel:hideDemo')) {
    b.innerHTML = `<div class="banner"><span aria-hidden="true">🧪</span><span class="grow"><strong>Modo demo</strong> con datos de ejemplo, guardados solo en este navegador. Configura Firebase para sincronizar y leer tus correos.</span><button class="icon-btn" aria-label="Ocultar aviso" id="hideDemo"><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>`;
    $('#hideDemo').onclick = () => { sessionStorage.setItem('mipanel:hideDemo', '1'); b.innerHTML = ''; };
  } else b.innerHTML = '';
}

function render() {
  const { route, params } = parseHash();
  const changed = current !== route; current = route;
  if (route.space) { space = route.space; sessionStorage.setItem('mipanel:space', space); sessionStorage.setItem('mipanel:last-' + space, location.hash); }
  const focusId = !changed && document.activeElement && main.contains(document.activeElement) ? document.activeElement.id : null;
  const sel = focusId ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  route.view(main, changed ? params : null);
  if (focusId) { const f = document.getElementById(focusId); if (f) { f.focus(); try { f.setSelectionRange(...sel); } catch {} } }
  renderNav();
  $('#fab').hidden = !route.fab;
  document.title = `${route.label} · Mi Panel`;
  if (changed) { scrollTo(0, 0); if (params.toString()) history.replaceState(history.state, '', '#/' + route.path); }
}
let raf = 0;
const scheduleRender = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (store.ready && (store.user || store.mode === 'local')) render(); }); };

function setupScreen() {
  $('#bottomNav').innerHTML = ''; $('#fab').hidden = true; $('#sideNav').innerHTML = ''; $('#sync').innerHTML = '';
  main.innerHTML = `<div class="login"><img src="icons/icon.svg" alt=""><h1 style="margin:16px 0 8px">Falta conectar la app</h1>
    <p class="muted">No encontré la configuración de Firebase (<code>js/config.js</code>). Súbela a tu repositorio y recarga. No se muestra ningún dato hasta que la app esté conectada a tu cuenta.</p>
    <button class="btn block" onclick="location.reload()" style="margin-top:18px">Reintentar</button></div>`;
}

function loginScreen() {
  $('#bottomNav').innerHTML = ''; $('#fab').hidden = true; $('#sideNav').innerHTML = '';
  main.innerHTML = `<div class="login">
    <img src="icons/icon.svg" alt="">
    <h1 style="margin:16px 0 8px">Mi Panel</h1>
    <p class="muted">Tus finanzas, reuniones, tareas y notas, sincronizadas entre tu PC y tu celular.</p>
    <button class="btn primary block" id="gin" style="margin:24px 0 12px">
      <svg viewBox="0 0 24 24" style="fill:#fff;stroke:none"><path d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.64 4.1-5.35 4.1a5.98 5.98 0 0 1 0-11.96c1.84 0 3.07.78 3.78 1.46l2.58-2.49A9.4 9.4 0 0 0 12 2.6a9.4 9.4 0 1 0 0 18.8c5.42 0 9.02-3.81 9.02-9.18 0-.62-.07-1.09-.15-1.56z"/></svg>
      Continuar con Google</button>
    <p class="small faint">Usa la misma cuenta en todos tus dispositivos. Tus datos solo son visibles para ti.</p></div>`;
  $('#gin').onclick = async (e) => { e.target.disabled = true; try { await signIn(); } catch (err) { toast('No se pudo iniciar sesión: ' + (err.code || err.message)); e.target.disabled = false; } };
}

function quickMenu() {
  const items = [['➖', 'Gasto', () => movSheet(null, { tipo: 'gasto' })], ['➕', 'Ingreso', () => movSheet(null, { tipo: 'ingreso' })], ['✅', 'Tarea', () => tareaSheet(null)],
    ['📝', 'Nota', () => notaSheet(null)], ['📅', 'Reunión', () => reunionEdit(null)]];
  openSheet({
    title: '¿Qué quieres agregar?',
    body: `<div class="cat-grid" style="grid-template-columns:repeat(auto-fill,minmax(100px,1fr))">${items.map(([e, l], i) => `<button data-q="${i}" style="min-height:84px"><span class="e" style="font-size:1.7rem">${e}</span>${l}</button>`).join('')}</div>`,
    onMount: (el, api) => $$('[data-q]', el).forEach((b) => b.onclick = () => { api.close(); setTimeout(items[+b.dataset.q][2], 50); })
  });
}

function searchSheet() {
  openSheet({
    title: 'Buscar',
    body: `<div class="search-box"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input class="input" id="gq" type="search" placeholder="Movimientos, tareas, notas, reuniones…" autofocus aria-label="Buscar en todo"></div><div id="gr" style="margin-top:12px"></div>`,
    onMount(el, api) {
      const run = () => {
        const q = $('#gq', el).value.trim().toLowerCase(); const box = $('#gr', el);
        if (q.length < 2) { box.innerHTML = '<p class="small muted">Escribe al menos 2 letras.</p>'; return; }
        const has = (...s) => s.join(' ').toLowerCase().includes(q);
        const R = [
          ['Reuniones', store.data.reuniones.filter((r) => has(r.titulo, r.lugar, r.notas, r.descripcion)).slice(0, 5).map((r) => [`reu:${r.id}`, '📅', r.titulo, `${relDay(r.inicio)}, ${fmtTime(r.inicio)}`])],
          ['Tareas', store.data.tareas.filter((t) => has(t.texto, t.notas, t.lista)).slice(0, 6).map((t) => [`tar:${t.id}`, t.hecha ? '☑️' : '⬜', t.texto, t.vence ? relDay(t.vence) : ''])],
          ['Notas', store.data.notas.filter((n) => has(n.titulo, notePreview(n))).slice(0, 6).map((n) => [`not:${n.id}`, '📝', n.titulo || notePreview(n).slice(0, 40), ''])],
          ['Deudas', store.data.deudas.filter((d) => has(d.persona, d.concepto, d.notas)).slice(0, 5).map((d) => [`deu:${d.id}`, '🤝', d.persona + (d.concepto ? ' · ' + d.concepto : ''), `${d.tipo === 'meDeben' ? 'Te debe' : 'Le debes'} ${money(saldoDeuda(d))}`])],
          ['Movimientos', store.data.movimientos.filter((m) => has(m.concepto, m.categoria, String(m.monto))).sort((a, b) => b.fecha - a.fecha).slice(0, 8).map((m) => [`mov:${m.id}`, m.tipo === 'ingreso' ? '🟢' : '🔴', m.concepto || m.categoria, `${money(m.monto)} · ${relDay(m.fecha)}`])]
        ].filter(([, v]) => v.length);
        box.innerHTML = R.length ? R.map(([k, v]) => `<p class="small muted" style="font-weight:700;margin:12px 2px 6px">${k}</p><div class="list">${v.map(([id, e, t, s]) => `<button class="row" data-go="${esc(id)}"><span class="avatar">${e}</span><span class="grow"><span class="title">${esc(t)}</span><span class="sub">${esc(s)}</span></span></button>`).join('')}</div>`).join('')
          : emptyState('🔍', 'Sin resultados', 'Prueba con otra palabra.');
        $$('[data-go]', box).forEach((b) => b.onclick = () => {
          const [k, id] = b.dataset.go.split(/:(.+)/); api.close();
          setTimeout(() => ({ reu: () => reunionSheet(get('reuniones', id)), tar: () => tareaSheet(get('tareas', id)), not: () => notaSheet(get('notas', id)), mov: () => movSheet(get('movimientos', id)), deu: () => deudaSheet(get('deudas', id)) })[k](), 50);
        });
      };
      $('#gq', el).oninput = run; run();
    }
  });
}

function shortcuts() {
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.querySelector('.sheet')) return;
    if (e.key === '/') { e.preventDefault(); searchSheet(); }
    else if (e.key.toLowerCase() === 'n' && current?.fab) { e.preventDefault(); current.fab(); }
    else if (/^[1-8]$/.test(e.key)) location.hash = '#/' + ROUTES[+e.key - 1].path;
  });
}

let started = false;
function startApp() {
  if (started) return; started = true;
  render();
  initNotify();
  migrarGrupos().catch((e) => console.warn('grupos', e));
  try { migrarCuentas(); } catch (e) { console.warn('cuentas', e); }
  // Si llegan movimientos del banco mientras la app está abierta, avisar
  let lastRev = store.data.movimientos.filter((m) => m.revisar).length;
  store.on((c) => { if (c !== 'movimientos') return; const n = store.data.movimientos.filter((m) => m.revisar).length; if (n > lastRev) toast(`✉️ ${n - lastRev} movimiento${n - lastRev > 1 ? 's' : ''} nuevo${n - lastRev > 1 ? 's' : ''} de Bancolombia`, { action: 'Revisar', onAction: reviewFlow, ms: 8000 }); lastRev = n; });
}

async function boot() {
  applyTheme();
  // Teclado del celular: la hoja de edición sube por encima del teclado (iPhone)
  const vv = window.visualViewport;
  if (vv) { const kb = () => document.documentElement.style.setProperty('--kb', Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px'); vv.addEventListener('resize', kb); vv.addEventListener('scroll', kb); }
  $('#spOrg').onclick = () => { location.hash = sessionStorage.getItem('mipanel:last-org') || '#/hoy'; };
  $('#spFin').onclick = () => { location.hash = sessionStorage.getItem('mipanel:last-fin') || '#/fin'; };
  $('#btnSearch').onclick = searchSheet;
  $('#fab').onclick = () => current?.fab?.();
  shortcuts();
  store.on((col) => { if (col === '_sync') renderSync(); else if (col === '*' && store.mode === 'cloud' && !store.user) { renderSync(); loginScreen(); } else scheduleRender(); });
  addEventListener('hashchange', () => { closeAllSheets(); scheduleRender(); });
  // Refresca tiempos relativos ("en 5 min") cada minuto
  setInterval(() => { if (!document.querySelector('.sheet') && !main.contains(document.activeElement) && ['hoy', 'calendario', 'tareas'].includes(current?.path)) scheduleRender(); }, 60000);
  try {
    if (!isCloudConfigured() && !isDemo()) return setupScreen();
    const ok = await initStore();
    renderSync(); renderBanner();
    if (store.mode === 'cloud' && !ok) { loginScreen(); store.on((c) => c === '*' && store.user && startApp()); return; }
    startApp();
  } catch (e) {
    console.error(e);
    $('#bottomNav').innerHTML = ''; $('#fab').hidden = true;
    main.innerHTML = !navigator.onLine
      ? emptyState('📡', 'Sin conexión', 'Conéctate a internet para cargar tus datos. La próxima vez que la abras con internet, quedará lista para usarse también sin conexión.', '<button class="btn primary" onclick="location.reload()">Reintentar</button>')
      : emptyState('⚠️', 'No se pudo iniciar', 'Revisa tu conexión y la configuración de Firebase en js/config.js. (' + (e.message || e) + ')', '<button class="btn" onclick="location.reload()">Reintentar</button>');
  }
}
boot();
