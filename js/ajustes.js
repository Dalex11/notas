// Ajustes: cuenta, notificaciones, conexión con Gmail, finanzas, datos y apariencia.
import { store, saveAjustes, signOut, getFirebase, update, DEL } from './store.js';
import { esc, money, toast, openSheet, parseMonto, moneyInput, relTime, confirmSheet, $, $$ } from './ui.js';
import { notifState, askNotifications, testPush, iosNeedsInstall, pushEnabledHere, isStandalone } from './notify.js';
import { importSheet, exportar, exportarAgendaIA } from './importar.js';
import { categoriasSheet } from './editar.js';
import { gruposSheet, grupos } from './grupos.js';

let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });

export async function viewAjustes(main) {
  const a = store.ajustes; const ns = notifState(); const cloud = store.mode === 'cloud';
  main.innerHTML = `
  <div class="page-head"><div><h1>Ajustes</h1></div></div>

  <div class="section"><h2>Cuenta y sincronización</h2></div>
  <div class="card">
    ${cloud ? `<div class="row" style="padding:0;cursor:default"><span class="avatar">${store.user?.photoURL ? `<img src="${esc(store.user.photoURL)}" alt="" width="40" height="40" style="border-radius:12px" referrerpolicy="no-referrer">` : '👤'}</span>
      <span class="grow"><span class="title">${esc(store.user?.displayName || '')}</span><span class="sub">${esc(store.user?.email || '')} · ☁️ Sincronizado en tiempo real</span></span>
      <button class="btn sm" id="out">Salir</button></div>
      <details class="more" style="margin-top:8px"><summary>🔑 Tu ID de usuario (para el Apps Script)</summary>
        <code class="copy" id="uidc">${esc(store.uid)}</code><button class="btn sm" id="cpy" style="margin-top:8px">Copiar ID</button></details>`
    : `<p style="margin:0 0 10px"><strong>Modo demo.</strong> Los datos se guardan solo en este navegador.</p>
      <p class="small muted" style="margin:0">Para sincronizar entre PC y celular y leer tus correos, configura Firebase en <code>js/config.js</code> (guía en el README).</p>
      <div class="btn-row" style="margin-top:10px"><button class="btn sm danger" id="resetDemo">Borrar datos de ejemplo</button></div>`}
  </div>

  ${cloud ? `<div class="section"><h2>Lectura de correos</h2></div><div class="card" id="gmailSt"><p class="muted small" style="margin:0">Consultando…</p></div>` : ''}

  <div class="section"><h2>Notificaciones</h2></div>
  <div class="card">
    <div class="row" style="padding:0;cursor:default"><span class="avatar">🔔</span><span class="grow"><span class="title">${{ granted: 'Activadas', denied: 'Bloqueadas', default: 'Sin activar', unsupported: 'No disponibles' }[ns]}${ns === 'granted' && cloud ? (pushEnabledHere() ? ' · push en este dispositivo' : ' · solo con la app abierta') : ''}</span>
      <span class="sub">${ns === 'denied' ? 'Actívalas desde el candado 🔒 de la barra de direcciones.' : iosNeedsInstall() ? 'En iPhone: Compartir → "Agregar a inicio" y abre desde ahí.' : 'Reuniones, tareas por vencer y pagos fijos.'}</span></span>
      ${ns === 'default' || (ns === 'granted' && cloud && !pushEnabledHere()) ? '<button class="btn sm primary" id="nOn">Activar</button>' : ''}
      ${ns === 'granted' ? '<button class="btn sm" id="nTest">Probar</button>' : ''}</div>
    <div class="two" style="margin-top:14px">
      <div class="field"><label for="rr">Avisar reuniones</label><select class="input" id="rr">${[5, 10, 15, 30, 60].map((v) => `<option value="${v}" ${a.recReunion == v ? 'selected' : ''}>${v < 60 ? v + ' min' : '1 hora'} antes</option>`).join('')}</select></div>
      <div class="field"><label for="rt">Avisar tareas</label><select class="input" id="rt">${[[0, 'A la hora'], [15, '15 min antes'], [60, '1 hora antes'], [180, '3 horas antes'], [1440, '1 día antes']].map(([v, l]) => `<option value="${v}" ${a.recTarea == v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    </div>
  </div>

  <div class="section"><h2>Agenda</h2></div>
  <div class="list"><button class="row" id="grps"><span class="avatar">📁</span><span class="grow"><span class="title">Grupos (tareas, notas y reuniones)</span>
    <span class="sub">${grupos().map((g) => `<i class="gdot" style="background:${g.color}"></i>${esc(g.nombre)}`).join(' &nbsp;')}</span></span></button></div>

  <div class="section"><h2>Finanzas</h2></div>
  <div class="list">
    <button class="row" id="ingEsp"><span class="avatar">💼</span><span class="grow"><span class="title">Sueldos e ingresos esperados</span><span class="sub">${(store.ajustes.ingresosFijos || []).length ? (store.ajustes.ingresosFijos || []).map((i) => esc(i.nombre) + ' · día ' + i.dia).join(', ') : 'Para saber si te alcanza antes de que llegue la plata'}</span></span></button>
    <button class="row" id="meta"><span class="avatar">🐷</span><span class="grow"><span class="title">Meta de ahorro mensual</span><span class="sub">Se descuenta de lo disponible para gastar</span></span><span class="amt num">${money(a.metaAhorro)}</span></button>
    <a class="row" href="#/fin/cuentas"><span class="avatar">🏦</span><span class="grow"><span class="title">Cuentas y saldos</span><span class="sub">${esc(a.cuentas.filter((c) => !c.archivada).map((c) => c.nombre).join(', '))}</span></span></a>
    <button class="row" id="cats"><span class="avatar">🏷️</span><span class="grow"><span class="title">Categorías</span><span class="sub">${a.categorias.length} categorías</span></span></button>
  </div>

  <div class="section"><h2>Datos</h2></div>
  <div class="list">
    <button class="row" id="imp"><span class="avatar">📥</span><span class="grow"><span class="title">Importar desde Excel</span><span class="sub">Trae tu historial de Finanzas.xlsx</span></span></button>
    <button class="row" id="csv"><span class="avatar">📄</span><span class="grow"><span class="title">Descargar movimientos (CSV)</span><span class="sub">Se abre en Excel o Google Sheets</span></span></button>
    <button class="row" id="iaMd"><span class="avatar">🤖</span><span class="grow"><span class="title">Agenda para una IA (.md)</span><span class="sub">Notas, tareas y reuniones con todos sus datos, grupos y relaciones</span></span></button>
    <button class="row" id="iaJson"><span class="avatar">🧩</span><span class="grow"><span class="title">Agenda en datos (.json)</span><span class="sub">Lo mismo, en formato estructurado</span></span></button>
    <button class="row" id="json"><span class="avatar">💾</span><span class="grow"><span class="title">Copia de seguridad (JSON)</span><span class="sub">Todo: finanzas, tareas, notas y reuniones</span></span></button>
  </div>

  <div class="section"><h2>Apariencia y app</h2></div>
  <div class="card">
    <div class="seg" role="group" aria-label="Tema">${[['auto', '🌗 Automático'], ['light', '☀️ Claro'], ['dark', '🌙 Oscuro']].map(([v, l]) => `<button data-theme="${v}" aria-pressed="${(localStorage.getItem('mipanel:tema') || 'auto') === v}">${l}</button>`).join('')}</div>
    ${!isStandalone() ? `<p class="small muted" style="margin:12px 0 0">📲 <strong>Instálala</strong> para abrirla como app y recibir avisos: ${installEvt ? '' : 'en Android/PC usa el menú del navegador → "Instalar app"; en iPhone, Compartir → "Agregar a inicio".'}</p>${installEvt ? '<button class="btn sm primary" id="inst" style="margin-top:8px">Instalar Mi Panel</button>' : ''}` : ''}
    <p class="small faint" style="margin:12px 0 0">Atajos en PC: <span class="kbd">N</span> nuevo · <span class="kbd">/</span> buscar · <span class="kbd">1</span>–<span class="kbd">8</span> secciones · <span class="kbd">Esc</span> cerrar</p>
  </div>`;

  $('#out', main)?.addEventListener('click', async () => { if (await confirmSheet('¿Cerrar sesión?', 'Tus datos siguen guardados en la nube.', 'Cerrar sesión')) signOut(); });
  $('#cpy', main)?.addEventListener('click', () => navigator.clipboard.writeText(store.uid).then(() => toast('ID copiado')));
  $('#resetDemo', main)?.addEventListener('click', async () => {
    if (await confirmSheet('¿Borrar datos de ejemplo?', 'Quedará vacío para que pruebes con tus propios datos en este navegador.', 'Borrar')) {
      Object.keys(localStorage).filter((k) => k.startsWith('mipanel:') && k !== 'mipanel:tema').forEach((k) => localStorage.removeItem(k));
      localStorage.setItem('mipanel:seeded', '1'); location.reload();
    }
  });
  $('#nOn', main)?.addEventListener('click', async () => { await askNotifications(); viewAjustes(main); });
  $('#nTest', main)?.addEventListener('click', testPush);
  $('#rr', main).onchange = (e) => {
    const min = +e.target.value; saveAjustes({ recReunion: min });
    store.data.reuniones.filter((r) => r.aviso == null && r.inicio > Date.now() && r.estado !== 'cancelada')
      .forEach((r) => { const at = r.inicio - min * 6e4; update('reuniones', r.id, { remindAt: at > Date.now() ? at : DEL }); });
    toast('Guardado: se aplicó a tus próximas reuniones');
  };
  $('#rt', main).onchange = (e) => {
    const min = +e.target.value; saveAjustes({ recTarea: min });
    store.data.tareas.filter((t) => t.aviso == null && t.vence > Date.now() && !t.hecha)
      .forEach((t) => { const at = t.vence - min * 6e4; update('tareas', t.id, { remindAt: at > Date.now() ? at : DEL }); });
    toast('Guardado: se aplicó a tus tareas pendientes');
  };
  $('#meta', main).onclick = metaSheet;
  $('#ingEsp', main).onclick = () => import('./resumen.js').then((r) => r.ingresosSheet());
  $('#cats', main).onclick = catsSheet;
  $('#grps', main).onclick = () => gruposSheet();
  $('#imp', main).onclick = importSheet;
  $('#csv', main).onclick = () => exportar('csv');
  $('#json', main).onclick = () => exportar('json');
  $('#iaMd', main).onclick = () => exportarAgendaIA('md').then(() => toast('Archivo descargado'));
  $('#iaJson', main).onclick = () => exportarAgendaIA('json').then(() => toast('Archivo descargado'));
  $('#inst', main)?.addEventListener('click', async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; viewAjustes(main); });
  $$('[data-theme]', main).forEach((b) => b.onclick = () => { localStorage.setItem('mipanel:tema', b.dataset.theme); applyTheme(); viewAjustes(main); });

  if (cloud) gmailStatus($('#gmailSt', main));
}

export function applyTheme() {
  const t = localStorage.getItem('mipanel:tema') || 'auto';
  if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.dataset.theme = t;
}

async function gmailStatus(box) {
  try {
    const fb = getFirebase(); const { collection, getDocs } = fb.fsM;
    const snap = await getDocs(collection(fb.db, 'users', store.uid, 'config'));
    const st = snap.docs.filter((d) => d.id.startsWith('gmail_')).map((d) => d.data());
    if (!document.body.contains(box)) return;
    box.innerHTML = st.length ? st.map((s) => {
      const ok = Date.now() - s.ultimo < 10 * 6e4;
      return `<div class="row" style="padding:0;cursor:default"><span class="avatar">${ok ? '✉️' : '⚠️'}</span><span class="grow"><span class="title">${esc(s.email)}</span>
        <span class="sub">${esc((s.modulos || []).join(' + '))} · revisado ${relTime(s.ultimo)}${s.error ? ' · ' + esc(s.error) : ''}</span></span><span class="tag ${ok ? 'ok' : 'warn'}">${ok ? 'Activo' : 'Detenido'}</span></div>`;
    }).join('<div style="height:10px"></div>')
      : `<p style="margin:0" class="small">Aún no hay cuentas de Gmail conectadas. Sigue el paso <strong>4 del README</strong> para instalar el lector en cada cuenta (una para el banco y otra para las reuniones).</p>`;
  } catch (e) { box.innerHTML = `<p class="small neg" style="margin:0">No pude consultar el estado: ${esc(e.message)}</p>`; }
}

function metaSheet() {
  openSheet({
    title: 'Meta de ahorro mensual',
    body: `<p class="muted" style="margin-top:0">Cuánto quieres apartar cada mes antes de gastar.</p><input class="input big num" id="m" inputmode="decimal" value="${Number(store.ajustes.metaAhorro || 0).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}" autofocus>`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>Guardar</button>`,
    onMount(el, api) { moneyInput($('#m', el)); $('[data-ok]', el).onclick = () => { saveAjustes({ metaAhorro: parseMonto($('#m', el).value) }); api.close(); toast('Meta actualizada'); }; }
  });
}
const catsSheet = () => categoriasSheet();
