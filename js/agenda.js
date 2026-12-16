// Módulo Organizador: Hoy, Calendario, Tareas (checklist) y Notas.
import { store, add, set, update, remove, DEL, get } from './store.js';
import { esc, money, moneyHTML, keepCaretVisible, openSheet, confirmSheet, toast, emptyState, startOfDay, startOfMonth, addMonths, DAY, sameDay, fmtTime, fmtDate, fmtDayLong,
  relDay, relTime, monthName, toDateInput, toTimeInput, fromInputs, debounce, $, $$ } from './ui.js';
import { plan, fijoEstado, anualEstado, movSheet } from './finanzas.js';
import { comoVoy } from './resumen.js';
import { notifState, askNotifications } from './notify.js';
import { grupos, grupoDe, gtag, autoGrupo, hashGrupo, grupoChips, bindGrupoChips, pickGrupo, gruposSheet, grupoNota, grupoReunion } from './grupos.js';

// ====================== Lógica ======================
const activas = () => store.data.reuniones.filter((r) => r.estado !== 'cancelada' && !r.oculta);
const overlap = (a, b) => a.id !== b.id && a.inicio < (b.fin || b.inicio + 36e5) && b.inicio < (a.fin || a.inicio + 36e5);
export const conflictos = (r) => activas().filter((x) => overlap(r, x));
export function remindAtTarea(t) {
  if (!t.vence || t.hecha || t.aviso === -1) return DEL;
  const at = t.vence - (t.aviso ?? store.ajustes.recTarea ?? 60) * 6e4;
  return at > Date.now() ? at : DEL;
}
export function remindAtReunion(r) {
  if (r.estado === 'cancelada' || r.aviso === -1) return DEL;
  const at = r.inicio - (r.aviso ?? store.ajustes.recReunion ?? 15) * 6e4;
  return at > Date.now() ? at : DEL;
}
const respIcon = { ACCEPTED: '✅', DECLINED: '❌', TENTATIVE: '❔', 'NEEDS-ACTION': '⏳', ORGANIZER: '👑' };
const esExterna = (r) => r.fuente === 'gmail' || r.fuente === 'calendario';
const respTxt = { ACCEPTED: 'Aceptó', DECLINED: 'Rechazó', TENTATIVE: 'Tal vez', 'NEEDS-ACTION': 'Sin responder', ORGANIZER: 'Tú la organizas' };
const titleCaseName = (s) => (s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : s || '');

/** Interpreta texto natural: "Pagar Tigo mañana 8am", "Reunión viernes 3:30pm", "Llamar 15/12" */
export function parseQuick(text) {
  let s = ' ' + text + ' '; let date = null, time = null;
  const now = new Date(); const base = (d) => { const x = new Date(now); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + d); return x; };
  const rm = (re) => { s = s.replace(re, ' '); };
  let m;
  if ((m = s.match(/\s(pasado\s+mañana)\s/i))) { date = base(2); rm(m[0]); }
  else if ((m = s.match(/\s(mañana)\s/i))) { date = base(1); rm(m[0]); }
  else if ((m = s.match(/\s(hoy|esta\s+noche)\s/i))) { date = base(0); if (/noche/i.test(m[1])) time = [20, 0]; rm(m[0]); }
  else if ((m = s.match(/\s(?:el\s+)?(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s/i))) {
    const names = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
    const t = names.indexOf(m[1].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
    let diff = (t - now.getDay() + 7) % 7 || 7; date = base(diff); rm(m[0]);
  } else if ((m = s.match(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s/))) {
    let y = m[3] ? +m[3] : now.getFullYear(); if (y < 100) y += 2000;
    date = new Date(y, +m[2] - 1, +m[1]); if (!m[3] && date < base(0)) date.setFullYear(y + 1); rm(m[0]);
  }
  if ((m = s.match(/\s(?:a\s+las\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)\s/i)) || (m = s.match(/\s(?:a\s+las\s+)?(\d{1,2}):(\d{2})()\s/i))) {
    let h = +m[1]; const mi = +(m[2] || 0); const ap = (m[3] || '').toLowerCase();
    if (ap.startsWith('p') && h < 12) h += 12; if (ap.startsWith('a') && h === 12) h = 0;
    if (h < 24 && mi < 60) { time = [h, mi]; rm(m[0]); if (!date) date = base(0); }
  }
  let vence = null;
  if (date) { const d = new Date(date); if (time) d.setHours(time[0], time[1]); else d.setHours(9, 0); vence = d.getTime(); if (time && vence < Date.now() && sameDay(vence, Date.now()) && !/hoy/i.test(text)) vence += DAY; }
  return { texto: s.replace(/\s+/g, ' ').trim(), vence, conHora: !!time };
}

// ====================== Componentes ======================
function meetRow(r, { showDay = false } = {}) {
  const conf = conflictos(r);
  return `<button class="row meet ${r.estado === 'cancelada' ? 'cancel' : ''}" data-reu="${esc(r.id)}">
    <span class="time-col">${fmtTime(r.inicio)}<small>${r.fin ? fmtTime(r.fin) : ''}</small></span>
    <span class="grow"><span class="title">${esc(r.titulo)}</span>
      <span class="sub">${grupoReunion(r) ? gtag(grupoReunion(r)) + ' ' : ''}${r.estado === 'cancelada' ? '<span class="tag">Cancelada</span> ' : ''}${conf.length ? '<span class="tag bad">⚠ Cruce</span> ' : ''}${[showDay ? relDay(r.inicio) : '', r.miEstado === 'ORGANIZER' ? '👑 Tú organizas' : '', r.meet ? '🎥 Meet' : '', esc(r.lugar || '')].filter(Boolean).join(' · ')}</span></span>
    ${r.meet && r.estado !== 'cancelada' && r.fin > Date.now() && r.inicio - Date.now() < 36e5 ? `<a class="btn sm primary" href="${esc(r.meet)}" target="_blank" rel="noopener" data-stop>Unirse</a>` : ''}</button>`;
}
function taskRow(t) {
  const over = t.vence && !t.hecha && t.vence < Date.now();
  const reu = t.reunionId && get('reuniones', t.reunionId);
  return `<div class="row ${t.hecha ? 'done' : ''}" style="padding-left:2px">
    <input type="checkbox" class="tick" data-tick="${esc(t.id)}" ${t.hecha ? 'checked' : ''} aria-label="Completar: ${esc(t.texto)}">
    <button class="grow" data-task="${esc(t.id)}" style="all:unset;cursor:pointer;flex:1;min-width:0;padding:8px 0">
      <span class="title" style="display:block">${t.prioridad === 'alta' ? '🔴 ' : ''}${esc(t.texto)}</span>
      <span class="sub" style="display:block">${t.lista && grupoDe(t.lista) && !taskRow.hideGroup ? gtag(t.lista) + ' ' : ''}${[
        t.vence ? `<span class="${over ? 'neg' : ''}">${over ? 'Venció ' : ''}${relDay(t.vence)}${t.vence % DAY !== 0 ? ', ' + fmtTime(t.vence) : ''}</span>` : '',
        reu ? `🗓 ${esc(reu.titulo)}` : '',
        t.notaId && get('notas', t.notaId) ? `📝 ${esc(get('notas', t.notaId).titulo || 'Nota')}` : t.notas ? '📝' : ''].filter(Boolean).join(' · ')}</span>
    </button></div>`;
}
function bindRows(root) {
  $$('[data-reu]', root).forEach((b) => b.onclick = (e) => { if (e.target.closest('[data-stop]')) return; reunionSheet(get('reuniones', b.dataset.reu)); });
  $$('[data-task]', root).forEach((b) => b.onclick = () => tareaSheet(get('tareas', b.dataset.task)));
  $$('[data-tick]', root).forEach((c) => c.onchange = () => toggleTask(get('tareas', c.dataset.tick), c.checked));
}
export function toggleTask(t, hecha) {
  const patch = { hecha, hechaEn: hecha ? Date.now() : DEL };
  patch.remindAt = remindAtTarea({ ...t, hecha });
  update('tareas', t.id, patch);
  if (hecha) toast(`✓ ${t.texto}`, { action: 'Deshacer', onAction: () => update('tareas', t.id, { hecha: false, hechaEn: DEL, remindAt: remindAtTarea({ ...t, hecha: false }) }) });
}
function quickAdd(placeholder = 'Agregar tarea… ej: "Pagar Tigo mañana 8am #sedoc"', extra = {}) {
  const g = extra.lista || '';
  return `<form class="search-box qadd" data-quick data-grp="${esc(g)}" style="margin-bottom:12px">
    <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>
    <input class="input" name="q" placeholder="${esc(placeholder)}" aria-label="Nueva tarea rápida" autocomplete="off" enterkeyhint="done" data-extra='${esc(JSON.stringify(extra))}'>
    <span class="qa-row"><button type="button" class="chip qa-g" data-qg aria-label="Elegir grupo">${g ? gtag(g) : '📁 Grupo: automático'}</button>
    <span class="hint" data-prev></span></span></form>`;
}
function bindQuick(root) {
  $$('[data-quick]', root).forEach((f) => {
    const i = f.q; const prev = $('[data-prev]', f);
    const extra = () => JSON.parse(i.dataset.extra || '{}');
    const grupoFinal = (texto) => {
      const h = hashGrupo(texto);
      const ex = extra(); const reu = ex.reunionId && get('reuniones', ex.reunionId);
      return { texto: h.texto, grupo: h.grupo || f.dataset.grp || autoGrupo(h.texto) || (reu ? grupoReunion(reu) : '') };
    };
    i.oninput = () => {
      const g = grupoFinal(i.value); const p = parseQuick(g.texto);
      prev.innerHTML = i.value ? `${g.grupo && !f.dataset.grp ? gtag(g.grupo) + ' ' : ''}${p.vence ? `📅 ${relDay(p.vence)}${p.conHora ? ', ' + fmtTime(p.vence) : ''} · ` : ''}Enter para guardar` : '';
    };
    $('[data-qg]', f).onclick = async () => {
      const g = await pickGrupo(f.dataset.grp); if (g === null) return;
      f.dataset.grp = g; $('[data-qg]', f).innerHTML = g ? gtag(g) : '📁 Grupo: automático'; i.focus(); i.oninput();
    };
    f.onsubmit = (e) => {
      e.preventDefault(); const g = grupoFinal(i.value); const p = parseQuick(g.texto); if (!p.texto) return;
      const t = { texto: p.texto, hecha: false, ...extra() };
      if (g.grupo) t.lista = g.grupo; else delete t.lista;
      if (p.vence) { t.vence = p.vence; const ra = remindAtTarea(t); if (ra !== DEL) t.remindAt = ra; }
      add('tareas', t); i.value = ''; prev.textContent = ''; toast(g.grupo ? `Tarea agregada a ${g.grupo}` : 'Tarea agregada');
    };
  });
}

// ====================== Vista: Hoy ======================
export function viewHoy(main) {
  const now = Date.now(); const h = new Date().getHours();
  const name = (store.user?.displayName || '').split(' ')[0];
  const saludo = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  const reus = activas().sort((a, b) => a.inicio - b.inicio);
  const hoy = reus.filter((r) => sameDay(r.inicio, now));
  const next = reus.find((r) => (r.fin || r.inicio) > now);
  const tareas = store.data.tareas.filter((t) => !t.hecha);
  const vencidas = tareas.filter((t) => t.vence && t.vence < startOfDay()).sort((a, b) => a.vence - b.vence);
  const deHoy = tareas.filter((t) => t.vence && sameDay(t.vence, now)).sort((a, b) => a.vence - b.vence);
  const proximas = tareas.filter((t) => t.vence && t.vence >= startOfDay() + DAY && t.vence < startOfDay() + 7 * DAY).sort((a, b) => a.vence - b.vence);
  const pagos = [
    ...store.data.fijos.filter((f) => f.activo !== false).map((f) => ({ n: f.nombre, v: f.valor, e: fijoEstado(f) })),
    ...store.data.anuales.map((a) => ({ n: a.nombre, v: a.valor, e: anualEstado(a) }))
  ].filter((x) => x.e.st === 'vencido' || x.e.st === 'pronto');
  store.data.deudas.filter((dd) => dd.vence && dd.tipo === 'debo' && dd.vence < startOfDay() + 4 * DAY).forEach((dd) => {
    const sal = (+dd.monto || 0) - (dd.abonos || []).reduce((a, x) => a + (+x.monto || 0), 0); if (sal <= 0) return;
    const days = Math.round((startOfDay(dd.vence) - startOfDay()) / DAY);
    pagos.push({ n: `Deuda con ${dd.persona}`, v: sal, e: { st: days < 0 ? 'vencido' : 'pronto', label: days < 0 ? `venció hace ${-days} d` : days === 0 ? 'vence hoy' : `vence en ${days} d` } });
  });
  const cv = comoVoy();
  const ns = notifState();
  const conf = next ? conflictos(next) : [];
  const live = next && next.inicio <= now;

  main.innerHTML = `
  <div class="page-head"><div><h1>${saludo}${name && store.mode === 'cloud' ? ', ' + esc(name) : ''} 👋</h1><p>${fmtDayLong(now)}</p></div></div>
  ${ns === 'default' ? `<div class="banner warn" style="margin:0 0 12px"><span aria-hidden="true">🔔</span><span class="grow">Activa las notificaciones para que te avise antes de reuniones y tareas.</span><button class="btn sm primary" id="enableN">Activar</button></div>` : ''}
  <div class="grid cols-2">
    ${next ? `<section class="card hero next-meet" aria-label="Próxima reunión">
      <span class="when">${live ? '🔴 En curso · termina ' + relTime(next.fin) : '⏰ ' + relTime(next.inicio) + ' · ' + relDay(next.inicio) + ', ' + fmtTime(next.inicio)}</span>
      <h3>${esc(next.titulo)}</h3>
      <span class="small muted">${esc(next.lugar || '')}${next.lugar && next.meet ? ' · ' : ''}${next.meet ? '🎥 Google Meet' : ''}${conf.length ? `<br>⚠ Se cruza con «${esc(conf[0].titulo)}»` : ''}</span>
      <div class="btn-row">${next.meet ? `<a class="btn" href="${esc(next.meet)}" target="_blank" rel="noopener">🎥 Unirse</a>` : ''}<button class="btn ghost" data-reu="${esc(next.id)}">Ver detalles</button></div>
    </section>` : `<section class="card" style="display:grid;place-items:center;text-align:center"><div><div style="font-size:2rem">🌤️</div><strong>Sin reuniones próximas</strong><p class="small muted" style="margin:4px 0 0">Las invitaciones de tu correo aparecerán aquí solas.</p></div></section>`}
    <a class="card kpi" href="#/fin" style="text-decoration:none;color:inherit">
      <div class="lbl">💰 Tienes en tus cuentas</div><div class="val num">${moneyHTML(cv.tot.total)}</div>
      ${cv.est.chip ? `<span class="tag ${cv.est.k === 'ok' ? 'ok' : cv.est.k === 'bad' ? 'bad' : 'amber'}" style="margin-top:6px">${cv.est.k === 'ok' ? '✓ ' : '⚠ '}${cv.est.chip}</span>` : ''}
      ${pagos.length ? `<p class="small" style="margin:10px 0 0">${pagos.slice(0, 3).map((x) => `<span class="tag ${x.e.st === 'vencido' ? 'bad' : 'warn'}">${esc(x.n)} · ${x.e.label}</span>`).join(' ')}</p>` : '<p class="small muted" style="margin:10px 0 0">✓ Sin pagos por vencer</p>'}
    </a>
  </div>

  <div class="section"><h2>Agenda de hoy</h2><a class="btn sm ghost" href="#/calendario">Calendario</a></div>
  ${hoy.length ? `<div class="list">${hoy.map((r) => meetRow(r)).join('')}</div>` : '<div class="card flat muted" style="text-align:center">No tienes reuniones hoy.</div>'}

  <div class="section"><h2>Tareas</h2><a class="btn sm ghost" href="#/tareas">Ver todas</a></div>
  ${quickAdd()}
  ${vencidas.length ? `<p class="small neg" style="margin:4px 2px 6px;font-weight:700">Vencidas (${vencidas.length})</p><div class="list" style="margin-bottom:10px">${vencidas.map(taskRow).join('')}</div>` : ''}
  ${deHoy.length ? `<p class="small" style="margin:4px 2px 6px;font-weight:700">Para hoy</p><div class="list" style="margin-bottom:10px">${deHoy.map(taskRow).join('')}</div>` : ''}
  ${proximas.length ? `<p class="small muted" style="margin:4px 2px 6px;font-weight:700">Próximos 7 días</p><div class="list">${proximas.map(taskRow).join('')}</div>` : ''}
  ${!vencidas.length && !deHoy.length && !proximas.length ? '<div class="card flat muted" style="text-align:center">🎯 Nada pendiente con fecha. Escribe arriba para agregar.</div>' : ''}`;
  bindRows(main); bindQuick(main);
  $('#enableN', main)?.addEventListener('click', askNotifications);
}

// ====================== Vista: Calendario ======================
const cal = { month: startOfMonth(), sel: startOfDay(), grupo: '' };
const enGrupoCal = (k, g) => !cal.grupo || (cal.grupo === '__none' ? !g : g === cal.grupo);
export function viewCalendario(main) {
  const first = new Date(cal.month); const startDow = (first.getDay() + 6) % 7; // lunes primero
  const gridStart = new Date(first.getFullYear(), first.getMonth(), 1 - startDow).getTime();
  const days = Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), 1 - startDow + i).getTime());
  const reus = activas().filter((r) => enGrupoCal('r', grupoReunion(r))); const tareas = store.data.tareas.filter((t) => t.vence && !t.hecha && enGrupoCal('t', grupoDe(t.lista)?.nombre || ''));
  const fijosDue = (d) => store.data.fijos.filter((f) => f.activo !== false && fijoEstado(f, startOfMonth(d)).due === d && !['pagado', 'omitido'].includes(fijoEstado(f, startOfMonth(d)).st));
  const selR = store.data.reuniones.filter((r) => sameDay(r.inicio, cal.sel) && !r.oculta && enGrupoCal('r', grupoReunion(r))).sort((a, b) => a.inicio - b.inicio);
  const selT = store.data.tareas.filter((t) => t.vence && sameDay(t.vence, cal.sel) && enGrupoCal('t', grupoDe(t.lista)?.nombre || ''));
  const selF = fijosDue(cal.sel);
  const upcoming = reus.filter((r) => r.inicio > Date.now()).sort((a, b) => a.inicio - b.inicio).slice(0, 5);
  main.innerHTML = `
  <div class="page-head"><div><h1>Calendario</h1><p>Reuniones de tu correo, tareas y pagos.</p></div></div>
  <div class="chips" style="margin-bottom:10px"><button class="chip" data-cg="" aria-pressed="${!cal.grupo}">Todos</button>
    ${grupos().map((g) => `<button class="chip" data-cg="${esc(g.nombre)}" aria-pressed="${cal.grupo === g.nombre}"><i class="gdot" style="background:${g.color}"></i>${esc(g.nombre)}</button>`).join('')}
    <button class="chip" data-cg="__none" aria-pressed="${cal.grupo === '__none'}">Sin grupo</button></div>
  <div class="grid cols-2" style="align-items:start">
    <section class="cal" aria-label="Calendario mensual">
      <div class="cal-head"><button class="icon-btn" data-cm="-1" aria-label="Mes anterior"><svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg></button>
        <h2>${monthName(cal.month)}</h2>
        <button class="icon-btn" data-cm="1" aria-label="Mes siguiente"><svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></button></div>
      <div class="cal-grid">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => `<span class="dow" aria-hidden="true">${d}</span>`).join('')}
        ${days.map((d) => {
          const nR = reus.filter((r) => sameDay(r.inicio, d)).length, nT = tareas.filter((t) => sameDay(t.vence, d)).length, nF = fijosDue(d).length;
          return `<button data-day="${d}" class="${new Date(d).getMonth() !== first.getMonth() ? 'out' : ''} ${sameDay(d, Date.now()) ? 'today' : ''}" aria-pressed="${d === cal.sel}"
            aria-label="${fmtDayLong(d)}${nR ? `, ${nR} reuniones` : ''}${nT ? `, ${nT} tareas` : ''}"><span>${new Date(d).getDate()}</span>
            <span class="dots">${nR ? '<i></i>' : ''}${nT ? '<i class="t"></i>' : ''}${nF ? '<i class="f"></i>' : ''}</span></button>`; }).join('')}
      </div>
      <div class="legend" style="padding:8px 6px 2px"><span><i style="background:var(--brand)"></i>Reunión</span><span><i style="background:var(--info)"></i>Tarea</span><span><i style="background:#7048E8"></i>Pago</span>
        ${cal.month !== startOfMonth() || cal.sel !== startOfDay() ? '<button class="btn sm ghost" data-today style="margin-left:auto">Hoy</button>' : ''}</div>
    </section>
    <section>
      <h2 style="margin:4px 2px 10px">${relDay(cal.sel) === 'Hoy' ? 'Hoy, ' : ''}${fmtDayLong(cal.sel)}</h2>
      ${selR.length || selT.length || selF.length ? `<div class="list">${selR.map((r) => meetRow(r)).join('')}${selT.map(taskRow).join('')}
        ${selF.map((f) => `<a class="row" href="#/fin/fijos"><span class="avatar">💸</span><span class="grow"><span class="title">Pagar ${esc(f.nombre)}</span><span class="sub">Gasto fijo</span></span><span class="amt num">${money(f.valor)}</span></a>`).join('')}</div>`
        : `<div class="card flat muted" style="text-align:center">Día libre ✨</div>`}
      <div class="btn-row" style="margin-top:10px"><button class="btn sm" data-newmeet>+ Reunión</button><button class="btn sm" data-newtask>+ Tarea este día</button></div>
      ${upcoming.length ? `<div class="section"><h2>Próximas reuniones</h2></div><div class="list">${upcoming.map((r) => meetRow(r, { showDay: true })).join('')}</div>` : ''}
    </section>
  </div>`;
  $$('[data-cm]', main).forEach((b) => b.onclick = () => { cal.month = addMonths(cal.month, +b.dataset.cm); viewCalendario(main); });
  $$('[data-cg]', main).forEach((b) => b.onclick = () => { cal.grupo = b.dataset.cg; viewCalendario(main); });
  $$('[data-day]', main).forEach((b) => b.onclick = () => { cal.sel = +b.dataset.day; if (startOfMonth(cal.sel) !== cal.month) cal.month = startOfMonth(cal.sel); viewCalendario(main); });
  $('[data-today]', main)?.addEventListener('click', () => { cal.month = startOfMonth(); cal.sel = startOfDay(); viewCalendario(main); });
  $('[data-newmeet]', main).onclick = () => reunionEdit(null, cal.sel);
  $('[data-newtask]', main).onclick = () => tareaSheet(null, { vence: cal.sel + 9 * 36e5 });
  bindRows(main);
}

// ====================== Detalle de reunión ======================
export function reunionSheet(r) {
  if (!r) return;
  const conf = conflictos(r);
  let off;
  openSheet({
    title: esc(r.titulo), label: r.titulo,
    body: `<div id="rd"></div>`,
    onMount(el, api) {
      const render = () => {
        r = get('reuniones', r.id) || r;
        const inv = r.invitados || [];
        $('#rd', el).innerHTML = `
          <p style="margin:0 0 4px;font-weight:700">${fmtDayLong(r.inicio)}</p>
          <p class="muted" style="margin:0 0 10px">${fmtTime(r.inicio)}${r.fin ? ' – ' + fmtTime(r.fin) : ''} · ${relTime(r.inicio)}</p>
          ${r.estado === 'cancelada' ? '<div class="banner warn" style="margin:0 0 10px">Esta reunión fue cancelada por el organizador.</div>' : ''}
          ${conf.length ? `<div class="banner warn" style="margin:0 0 10px">⚠ Se cruza con ${conf.map((c) => `«${esc(c.titulo)}» (${fmtTime(c.inicio)}–${fmtTime(c.fin)})`).join(', ')}</div>` : ''}
          <div class="btn-row" style="margin-bottom:12px">
            ${r.meet ? `<a class="btn primary" href="${esc(r.meet)}" target="_blank" rel="noopener">🎥 Unirse a Meet</a>` : ''}
            ${r.lugar ? `<a class="btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.lugar)}" target="_blank" rel="noopener">📍 ${esc(r.lugar)}</a>` : ''}
          </div>
          <p style="margin:0 0 10px"><button type="button" class="chip qa-g" data-rgrp>${grupoReunion(r) ? gtag(grupoReunion(r)) + (r.grupo === undefined ? ' <span class="faint small">auto</span>' : '') : '📁 Sin grupo'} ▾</button></p>
          ${r.organizador ? `<p class="small" style="margin:0 0 6px"><span class="muted">Organiza:</span> ${esc(titleCaseName(r.organizador))}</p>` : ''}
          ${r.miEstado && r.miEstado !== 'ORGANIZER' ? `<p class="small" style="margin:0 0 6px"><span class="muted">Tu respuesta:</span> ${respIcon[r.miEstado] || ''} ${respTxt[r.miEstado] || r.miEstado}</p>` : ''}
          ${r.descripcion ? `<p style="white-space:pre-wrap;background:var(--surface-2);padding:12px;border-radius:12px;margin:10px 0">${esc(r.descripcion)}</p>` : ''}
          ${inv.length ? `<details class="more"><summary>👥 ${inv.length} invitados · ${inv.filter((i) => i.estado === 'ACCEPTED').length} aceptaron</summary>
            <ul style="list-style:none;padding:0;margin:0 0 8px">${inv.map((i) => `<li class="small" style="padding:4px 0">${respIcon[i.estado] || '•'} ${esc(titleCaseName(i.nombre || i.email))} <span class="faint">${respTxt[i.estado] || ''}</span></li>`).join('')}</ul></details>` : ''}
          <div class="section" style="margin-top:14px"><h2>✅ Pendientes de la reunión</h2><span class="small muted" id="rclN"></span></div>
          <div id="rcl"></div>
          ${quickAdd('Agregar pendiente…', { reunionId: r.id })}
          <div class="field"><label for="rNotas">📝 Notas de la reunión</label>
            <textarea class="input" id="rNotas" placeholder="Acuerdos, compromisos, ideas…">${esc(r.notas || '')}</textarea><span class="hint" id="rSaved"></span></div>
          <div class="two"><div class="field"><label for="rAviso">Avisarme</label><select class="input" id="rAviso">
            ${[[-1, 'Sin aviso'], [5, '5 min antes'], [10, '10 min antes'], [15, '15 min antes'], [30, '30 min antes'], [60, '1 hora antes'], [1440, '1 día antes']]
              .map(([v, l]) => `<option value="${v}" ${(r.aviso ?? store.ajustes.recReunion) == v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
            <div class="field"><span class="lbl-t">Origen</span><span class="small muted" style="padding-top:12px">${r.fuente === 'gmail' ? '✉️ ' + esc(r.cuentaCorreo || 'Correo') : r.fuente === 'calendario' ? '📆 Google Calendar · ' + esc(r.cuentaCorreo || '') : '✍️ Creada a mano'}</span></div></div>
          <div class="btn-row">${r.notaId && get('notas', r.notaId) ? '<button class="btn sm" data-gonote>📝 Ver nota</button>' : ''}<button class="btn sm" data-edit>✏️ Editar</button><button class="btn sm danger" data-del>Eliminar</button></div>
          ${r.editadoManual && esExterna(r) ? '<p class="hint" style="margin:8px 0 0">✏️ La editaste tú: si el organizador cambia la invitación, se conservan tus cambios (solo se actualiza si la cancelan o quién asiste).</p>' : ''}`;
        bindRows(el); bindQuick(el); renderCl();
        const save = debounce((v) => { update('reuniones', r.id, { notas: v }); $('#rSaved', el) && ($('#rSaved', el).textContent = '✓ Guardado'); }, 600);
        $('#rNotas', el).oninput = (e) => { $('#rSaved', el).textContent = 'Guardando…'; save(e.target.value); };
        $('#rAviso', el).onchange = (e) => { const aviso = +e.target.value; update('reuniones', r.id, { aviso, remindAt: remindAtReunion({ ...r, aviso }) }); toast('Aviso actualizado'); };
        $('[data-edit]', el)?.addEventListener('click', () => { api.close(); reunionEdit(r); });
        $('[data-rgrp]', el)?.addEventListener('click', async () => { const g = await pickGrupo(grupoReunion(r)); if (g !== null) { update('reuniones', r.id, { grupo: g }); toast(g ? `Reunión en ${g}` : 'Reunión sin grupo'); } });
        $('[data-gonote]', el)?.addEventListener('click', () => { api.close(); setTimeout(() => notaSheet(get('notas', r.notaId), { foco: { k: 'r', id: r.id } }), 50); });
        $('[data-del]', el).onclick = () => {
          api.close();
          if (esExterna(r)) { update('reuniones', r.id, { oculta: true, remindAt: DEL }); toast('Reunión eliminada', { action: 'Deshacer', onAction: () => update('reuniones', r.id, { oculta: DEL, remindAt: remindAtReunion(r) }) }); }
          else { const { id, ...data } = r; remove('reuniones', id); toast('Reunión eliminada', { action: 'Deshacer', onAction: () => set('reuniones', id, data, false) }); }
        };
      };
      const renderCl = () => {
        const checklist = store.data.tareas.filter((t) => t.reunionId === r.id).sort((a, b) => a.hecha - b.hecha || (a.creado || 0) - (b.creado || 0));
        $('#rclN', el).textContent = checklist.length ? `${checklist.filter((t) => t.hecha).length}/${checklist.length}` : '';
        $('#rcl', el).innerHTML = checklist.length ? `<div class="list" style="margin-bottom:8px">${checklist.map(taskRow).join('')}</div>` : '';
        bindRows($('#rcl', el));
      };
      render();
      off = store.on((c) => { if (c === 'tareas') renderCl(); if (c === 'reuniones' && !el.contains(document.activeElement)) render(); });
    },
    onClose() { off?.(); }
  });
}
export function reunionEdit(r, day, opts = {}) {
  const isNew = !r; const start = r?.inicio || (day ? day + 9 * 36e5 : Date.now() + 36e5);
  r = r || { titulo: '', inicio: start, fin: start + 36e5, lugar: '', meet: '' };
  openSheet({
    title: isNew ? 'Nueva reunión' : 'Editar reunión',
    body: `<div class="field"><label for="t">Título</label><input class="input" id="t" value="${esc(r.titulo)}" ${isNew ? 'autofocus' : ''}></div>
      <div class="field"><span class="lbl-t">Grupo</span>${grupoChips(isNew ? (opts.grupo || '') : grupoReunion(r), { name: 'rg' })}</div>
      <div class="field"><label for="d">Fecha</label><input class="input" type="date" id="d" value="${toDateInput(r.inicio)}"></div>
      <div class="two"><div class="field"><label for="hi">Inicio</label><input class="input" type="time" id="hi" value="${toTimeInput(r.inicio)}"></div>
        <div class="field"><label for="hf">Fin</label><input class="input" type="time" id="hf" value="${toTimeInput(r.fin)}"></div></div>
      <div class="field"><label for="l">Lugar</label><input class="input" id="l" value="${esc(r.lugar || '')}"></div>
      <div class="field"><label for="m">Enlace de videollamada</label><input class="input" id="m" type="url" inputmode="url" placeholder="https://meet.google.com/…" value="${esc(r.meet || '')}"></div>
      <div class="field"><label for="ds">Descripción / agenda</label><textarea class="input" id="ds" style="min-height:90px">${esc(r.descripcion || '')}</textarea></div>
      ${isNew ? '' : `<label class="check"><input type="checkbox" class="switch" id="cx" ${r.estado === 'cancelada' ? 'checked' : ''}> Marcar como cancelada</label>`}
      ${!isNew && esExterna(r) ? '<p class="hint">Esta reunión vino de tu correo o tu Google Calendar. Tus cambios se conservan aunque el organizador actualice la invitación.</p>' : ''}`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-save>Guardar</button>`,
    onMount(el, api) {
      let grupoSel = isNew ? (opts.grupo || '') : grupoReunion(r);
      bindGrupoChips(el, 'rg', (g) => (grupoSel = g));
      if (isNew) $('#t', el).addEventListener('blur', () => { const g = autoGrupo($('#t', el).value); if (g && !grupoSel) { grupoSel = g; $$('[data-rg]', el).forEach((x) => x.setAttribute('aria-pressed', x.dataset.rg === g)); } });
      // La hora de fin siempre queda 1 hora después del inicio cuando cambias el inicio, y nunca antes del inicio
      const hi = $('#hi', el), hf = $('#hf', el);
      const toMin = (v) => { const [h, m] = (v || '0:0').split(':').map(Number); return h * 60 + m; };
      const fromMin = (n) => { n = Math.max(0, Math.min(23 * 60 + 59, n)); return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); };
      const syncFin = () => { hf.min = hi.value; };
      hi.addEventListener('change', () => { hf.value = fromMin(toMin(hi.value) + 60); syncFin(); });
      hi.addEventListener('input', () => { if (hi.value) { hf.value = fromMin(toMin(hi.value) + 60); syncFin(); } });
      hf.addEventListener('change', () => { if (toMin(hf.value) <= toMin(hi.value)) { hf.value = fromMin(toMin(hi.value) + 60); toast('La hora de fin debe ser después del inicio'); } });
      syncFin();
      $('[data-save]', el).onclick = () => {
        const d = $('#d', el).value; const rec = { titulo: $('#t', el).value.trim(), inicio: fromInputs(d, $('#hi', el).value), fin: fromInputs(d, $('#hf', el).value), lugar: $('#l', el).value.trim(), meet: $('#m', el).value.trim(), descripcion: $('#ds', el).value.trim() };
        rec.grupo = grupoSel || '';
        if (!isNew) { rec.estado = $('#cx', el).checked ? 'cancelada' : 'confirmada'; if (esExterna(r)) rec.editadoManual = true; }
        if (!rec.inicio) return toast('Elige la fecha');
        if (!rec.titulo) return toast('Escribe un título');
        if (rec.fin <= rec.inicio) rec.fin = rec.inicio + 36e5;
        rec.remindAt = remindAtReunion({ ...r, ...rec });
        if (isNew) { if (rec.remindAt === DEL) delete rec.remindAt; const nid = add('reuniones', { ...rec, fuente: 'manual', estado: 'confirmada', invitados: [], ...(opts.notaId ? { notaId: opts.notaId } : {}) }); opts.onSaved?.(nid); } else update('reuniones', r.id, rec);
        api.close(); toast('Reunión guardada');
      };
    }
  });
}

// ====================== Vista: Tareas ======================
const tv = { filtro: 'pendientes', lista: '', modo: localStorage.getItem('mipanel:tareasModo') || 'grupo' };
const plegados = new Set(JSON.parse(localStorage.getItem('mipanel:gruposPlegados') || '[]'));
export function viewTareas(main, params) {
  const all = store.data.tareas;
  let ts = all.filter((t) => (tv.filtro === 'hechas' ? t.hecha : !t.hecha));
  if (tv.lista === '__none') ts = ts.filter((t) => !grupoDe(t.lista)); else if (tv.lista) ts = ts.filter((t) => grupoDe(t.lista)?.nombre === tv.lista);
  const sod = startOfDay();
  const ord = (a, b) => (a.vence || 9e15) - (b.vence || 9e15) || (a.prioridad === 'alta' ? -1 : b.prioridad === 'alta' ? 1 : 0) || (a.creado || 0) - (b.creado || 0);
  const nPend = all.filter((t) => !t.hecha).length;
  const cuenta = (n) => all.filter((t) => !t.hecha && (n === '__none' ? !grupoDe(t.lista) : grupoDe(t.lista)?.nombre === n)).length;
  const sinGrupo = cuenta('__none');
  let body;
  if (!ts.length) body = emptyState(tv.filtro === 'hechas' ? '📭' : '🎉', tv.filtro === 'hechas' ? 'Aún no completas tareas' : '¡Todo listo!', tv.filtro === 'hechas' ? 'Las tareas que marques aparecerán aquí.' : 'Escribe arriba, por ejemplo: "Llamar a Cristian viernes 3pm #sedoc".');
  else if (tv.filtro === 'hechas') body = `<div class="list">${ts.sort((a, b) => (b.hechaEn || 0) - (a.hechaEn || 0)).map(taskRow).join('')}</div>`;
  else if (tv.modo === 'grupo' && !tv.lista) {
    const secs = [...grupos().map((g) => ({ k: g.nombre, g, items: ts.filter((t) => grupoDe(t.lista)?.nombre === g.nombre) })), { k: '__none', g: null, items: ts.filter((t) => !grupoDe(t.lista)) }].filter((x) => x.items.length);
    taskRow.hideGroup = true;
    body = secs.map(({ k, g, items }) => {
      const venc = items.filter((t) => t.vence && t.vence < sod).length; const hoy = items.filter((t) => t.vence && sameDay(t.vence, sod)).length;
      const open = !plegados.has(k);
      return `<section class="gsec" style="--gc:${g?.color || 'var(--line)'}">
        <button class="gsec-h" data-fold="${esc(k)}" aria-expanded="${open}"><i class="gdot big" style="background:${g?.color || 'transparent'};${g ? '' : 'border:2px dashed var(--text-3)'}"></i>
          <strong>${g ? esc(g.nombre) : 'Sin grupo'}</strong><span class="gcount">${items.length}</span>
          ${venc ? `<span class="tag bad">${venc} vencida${venc > 1 ? 's' : ''}</span>` : ''}${hoy ? `<span class="tag warn">${hoy} hoy</span>` : ''}
          <span class="grow"></span><svg viewBox="0 0 24 24" class="chev"><path d="m6 9 6 6 6-6"/></svg></button>
        ${open ? `<div class="list">${items.sort(ord).map(taskRow).join('')}</div>${g ? `<button class="btn sm ghost gadd" data-gadd="${esc(g.nombre)}">+ Tarea en ${esc(g.nombre)}</button>` : '<p class="small muted" style="margin:6px 4px 0">Toca una tarea y elige su grupo, o escribe <strong>#sedoc</strong>, <strong>#sra</strong>… al crearla.</p>'}` : ''}
      </section>`;
    }).join('');
    taskRow.hideGroup = false;
  } else {
    const buckets = [
      ['Vencidas', ts.filter((t) => t.vence && t.vence < sod)], ['Hoy', ts.filter((t) => t.vence && sameDay(t.vence, sod))],
      ['Mañana', ts.filter((t) => t.vence && sameDay(t.vence, sod + DAY))], ['Próximos 7 días', ts.filter((t) => t.vence >= sod + 2 * DAY && t.vence < sod + 7 * DAY)],
      ['Más adelante', ts.filter((t) => t.vence >= sod + 7 * DAY)], ['Sin fecha', ts.filter((t) => !t.vence)]
    ];
    if (tv.lista) taskRow.hideGroup = true;
    body = buckets.filter(([, v]) => v.length).map(([k, v]) => `<p class="small ${k === 'Vencidas' ? 'neg' : 'muted'}" style="margin:14px 2px 6px;font-weight:700">${k} (${v.length})</p><div class="list">${v.sort(ord).map(taskRow).join('')}</div>`).join('');
    taskRow.hideGroup = false;
  }
  main.innerHTML = `
  <div class="page-head"><div><h1>Tareas</h1><p>${nPend} pendiente${nPend === 1 ? '' : 's'}</p></div>
    ${tv.filtro === 'pendientes' && !tv.lista ? `<div class="seg" role="group" aria-label="Agrupar" style="min-width:210px"><button data-modo="grupo" aria-pressed="${tv.modo === 'grupo'}">Por grupo</button><button data-modo="fecha" aria-pressed="${tv.modo === 'fecha'}">Por fecha</button></div>` : ''}</div>
  ${quickAdd(undefined, tv.lista && tv.lista !== '__none' ? { lista: tv.lista } : {})}
  <div class="chips"><button class="chip" data-tf="pendientes" aria-pressed="${tv.filtro === 'pendientes'}">Pendientes</button><button class="chip" data-tf="hechas" aria-pressed="${tv.filtro === 'hechas'}">Completadas</button>
    <span style="width:1px;background:var(--line);flex:none"></span><button class="chip" data-tl="" aria-pressed="${!tv.lista}">Todos</button>
    ${grupos().map((g) => `<button class="chip" data-tl="${esc(g.nombre)}" aria-pressed="${tv.lista === g.nombre}"><i class="gdot" style="background:${g.color}"></i>${esc(g.nombre)}${cuenta(g.nombre) ? ` <span class="faint">${cuenta(g.nombre)}</span>` : ''}</button>`).join('')}
    ${sinGrupo ? `<button class="chip" data-tl="__none" aria-pressed="${tv.lista === '__none'}">Sin grupo <span class="faint">${sinGrupo}</span></button>` : ''}
    <button class="chip" data-editg aria-label="Editar grupos">✏️</button></div>
  ${tv.lista ? `<h2 style="margin:14px 2px 0;display:flex;align-items:center;gap:8px">${tv.lista === '__none' ? 'Sin grupo' : gtag(tv.lista)}</h2>` : ''}
  ${body}
  ${tv.filtro === 'hechas' && ts.length ? '<div style="text-align:center;margin-top:14px"><button class="btn sm danger" id="clearDone">Borrar completadas</button></div>' : ''}`;
  bindRows(main); bindQuick(main);
  $$('[data-tf]', main).forEach((b) => b.onclick = () => { tv.filtro = b.dataset.tf; viewTareas(main); });
  $$('[data-tl]', main).forEach((b) => b.onclick = () => { tv.lista = b.dataset.tl; viewTareas(main); });
  $$('[data-modo]', main).forEach((b) => b.onclick = () => { tv.modo = b.dataset.modo; localStorage.setItem('mipanel:tareasModo', tv.modo); viewTareas(main); });
  $$('[data-fold]', main).forEach((b) => b.onclick = () => { const k = b.dataset.fold; plegados.has(k) ? plegados.delete(k) : plegados.add(k); localStorage.setItem('mipanel:gruposPlegados', JSON.stringify([...plegados])); viewTareas(main); });
  $$('[data-gadd]', main).forEach((b) => b.onclick = () => { const f = $('[data-quick]', main); f.dataset.grp = b.dataset.gadd; $('[data-qg]', f).innerHTML = gtag(b.dataset.gadd); f.q.focus(); f.scrollIntoView({ block: 'center' }); });
  $('[data-editg]', main).onclick = () => gruposSheet();
  $('#clearDone', main)?.addEventListener('click', async () => {
    const done = all.filter((t) => t.hecha);
    if (await confirmSheet('¿Borrar completadas?', `Se eliminarán ${done.length} tareas completadas.`)) { done.forEach((t) => remove('tareas', t.id)); toast(`${done.length} tareas eliminadas`); }
  });
  if (params?.get('nuevo')) $('[data-quick] input', main)?.focus();
}

export function tareaSheet(t, preset = {}) {
  const isNew = !t; t = t || { texto: '', hecha: false, ...preset };
  const reus = store.data.reuniones.filter((r) => r.inicio > Date.now() - 7 * DAY && !r.oculta).sort((a, b) => a.inicio - b.inicio);
  openSheet({
    title: isNew ? 'Nueva tarea' : 'Editar tarea',
    body: `<div class="field"><label for="tt">Tarea</label><input class="input" id="tt" value="${esc(t.texto)}" ${isNew ? 'autofocus' : ''}></div>
      <div class="two"><div class="field"><label for="td">Fecha límite</label><input class="input" type="date" id="td" value="${t.vence ? toDateInput(t.vence) : ''}"></div>
        <div class="field"><label for="th">Hora</label><input class="input" type="time" id="th" value="${t.vence ? toTimeInput(t.vence) : ''}"></div></div>
      <div class="two"><div class="field"><label for="ta">Avisarme</label><select class="input" id="ta">
        ${[[-1, 'Sin aviso'], [0, 'A la hora'], [15, '15 min antes'], [60, '1 hora antes'], [180, '3 horas antes'], [1440, '1 día antes'], [2880, '2 días antes']]
          .map(([v, l]) => `<option value="${v}" ${(t.aviso ?? store.ajustes.recTarea) == v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label for="tp">Prioridad</label><select class="input" id="tp"><option value="">Normal</option><option value="alta" ${t.prioridad === 'alta' ? 'selected' : ''}>🔴 Alta</option></select></div></div>
      <div class="field"><span class="lbl-t">Grupo</span>${grupoChips(grupoDe(t.lista)?.nombre || '', { name: 'tg' })}</div>
      <div class="two"><div class="field" style="grid-column:1/-1"><label for="tr">Reunión</label><select class="input" id="tr"><option value="">Ninguna</option>${reus.map((r) => `<option value="${esc(r.id)}" ${t.reunionId === r.id ? 'selected' : ''}>${esc(r.titulo)} · ${fmtDate(r.inicio)}</option>`).join('')}</select></div></div>
      <div class="field"><label for="tn">Notas</label><textarea class="input" id="tn" style="min-height:80px">${esc(t.notas || '')}</textarea></div>
      ${t.notaId && get('notas', t.notaId) ? `<button type="button" class="btn sm" data-gonote>📝 Ver en la nota «${esc(get('notas', t.notaId).titulo || 'Sin título')}»</button>` : ''}`,
    foot: `${isNew ? '' : `<button class="btn danger" data-del aria-label="Eliminar">🗑</button><button class="btn" data-done>${t.hecha ? '↩ Pendiente' : '✓ Hecha'}</button>`}<button class="btn primary" data-save>Guardar</button>`,
    onMount(el, api) {
      $('[data-done]', el)?.addEventListener('click', () => { api.close(); toggleTask(get('tareas', t.id) || t, !t.hecha); });
      $('[data-gonote]', el)?.addEventListener('click', () => { api.close(); setTimeout(() => notaSheet(get('notas', t.notaId), { foco: { k: 't', id: t.id } }), 50); });
      let grupoSel = grupoDe(t.lista)?.nombre || '';
      bindGrupoChips(el, 'tg', (g) => (grupoSel = g));
      if (isNew && !grupoSel) $('#tt', el).addEventListener('blur', () => { const g = autoGrupo($('#tt', el).value); if (g && !grupoSel) { grupoSel = g; $$('[data-tg]', el).forEach((x) => x.setAttribute('aria-pressed', x.dataset.tg === g)); } });
      $('#td', el).onchange = () => { if (!$('#th', el).value) $('#th', el).value = '09:00'; };
      $('[data-save]', el).onclick = () => {
        const texto = $('#tt', el).value.trim(); if (!texto) return toast('Escribe la tarea');
        const vence = fromInputs($('#td', el).value, $('#th', el).value || '09:00');
        const rec = { texto, vence: vence || DEL, aviso: +$('#ta', el).value, prioridad: $('#tp', el).value || DEL, lista: grupoSel || DEL, reunionId: $('#tr', el).value || DEL, notas: $('#tn', el).value.trim() || DEL };
        rec.remindAt = remindAtTarea({ ...t, ...rec, vence });
        if (isNew) add('tareas', { ...Object.fromEntries(Object.entries(rec).filter(([, v]) => v !== DEL)), hecha: false }); else update('tareas', t.id, rec);
        api.close(); toast('Tarea guardada');
      };
      $('[data-del]', el)?.addEventListener('click', () => { api.close(); const { id, ...data } = t; remove('tareas', id); toast('Tarea eliminada', { action: 'Deshacer', onAction: () => set('tareas', id, data, false) }); });
    }
  });
}

// ====================== Vista: Notas ======================
const nv = { q: '', grupo: '', modo: localStorage.getItem('mipanel:notasModo') || 'grupo' };
const creadaN = (n) => n.creado || n.editado || 0;
export function viewNotas(main) {
  const q = nv.q.toLowerCase();
  let notas = store.data.notas.filter((n) => !q || `${n.titulo} ${notePreview(n)}`.toLowerCase().includes(q)).sort((a, b) => creadaN(b) - creadaN(a));
  if (nv.grupo === '__none') notas = notas.filter((n) => !grupoNota(n)); else if (nv.grupo) notas = notas.filter((n) => grupoNota(n) === nv.grupo);
  const card = (n, conGrupo = true) => { const g = grupoNota(n); return `<button class="note" data-c="${esc(n.color || '')}" data-note="${esc(n.id)}">${n.titulo ? `<h3>${n.fijada ? '📌 ' : ''}${esc(n.titulo)}</h3>` : ''}<p>${esc(notePreview(n))}</p>
    <span class="small faint note-meta">${conGrupo && g ? gtag(g) + ' ' : ''}Creada ${relDay(creadaN(n) || Date.now()).toLowerCase()}${n.editado && n.creado && n.editado - n.creado > 6e4 ? ' · editada ' + relDay(n.editado).toLowerCase() : ''}</span></button>`; };
  const cuenta = (k) => store.data.notas.filter((n) => (k === '__none' ? !grupoNota(n) : grupoNota(n) === k)).length;
  let body;
  if (!notas.length) body = emptyState('📝', q || nv.grupo ? 'Sin resultados' : 'Sin notas todavía', q ? 'Prueba otra palabra.' : nv.grupo ? 'No hay notas en este grupo.' : 'Toca + para escribir tu primera nota. Se guarda sola mientras escribes.');
  else if (nv.modo === 'grupo' && !nv.grupo && !q) {
    const fij = notas.filter((n) => n.fijada);
    const secs = [...grupos().map((g) => ({ k: g.nombre, g })), { k: '__none', g: null }].map((x) => ({ ...x, items: notas.filter((n) => !n.fijada && (x.k === '__none' ? !grupoNota(n) : grupoNota(n) === x.k)) })).filter((x) => x.items.length);
    body = `${fij.length ? `<p class="small muted" style="font-weight:700;margin:0 2px 8px">📌 Fijadas</p><div class="notes-grid">${fij.map((n) => card(n)).join('')}</div>` : ''}
      ${secs.map(({ k, g, items }) => `<section class="gsec" style="--gc:${g?.color || 'var(--line)'}"><h2 class="gsec-t"><i class="gdot big" style="background:${g?.color || 'transparent'};${g ? '' : 'border:2px dashed var(--text-3)'}"></i>${g ? esc(g.nombre) : 'Sin grupo'} <span class="gcount">${items.length}</span></h2>
        <div class="notes-grid">${items.map((n) => card(n, false)).join('')}</div></section>`).join('')}`;
  } else {
    const fij = notas.filter((n) => n.fijada), rest = notas.filter((n) => !n.fijada);
    body = `${fij.length ? `<p class="small muted" style="font-weight:700;margin:0 2px 8px">📌 Fijadas</p><div class="notes-grid">${fij.map((n) => card(n)).join('')}</div>` : ''}
      ${rest.length ? `${fij.length ? '<p class="small muted" style="font-weight:700;margin:8px 2px">Otras</p>' : ''}<div class="notes-grid">${rest.map((n) => card(n)).join('')}</div>` : ''}`;
  }
  main.innerHTML = `
  <div class="page-head"><div><h1>Notas</h1><p>Ordenadas por fecha de creación</p></div>
    ${!nv.grupo ? `<div class="seg" role="group" aria-label="Agrupar" style="min-width:210px"><button data-nmodo="grupo" aria-pressed="${nv.modo === 'grupo'}">Por grupo</button><button data-nmodo="fecha" aria-pressed="${nv.modo === 'fecha'}">Por fecha</button></div>` : ''}</div>
  <div class="search-box" style="margin-bottom:10px"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <input class="input" id="noteQ" type="search" placeholder="Buscar en notas…" value="${esc(nv.q)}" aria-label="Buscar notas"></div>
  <div class="chips" style="margin-bottom:8px"><button class="chip" data-ng="" aria-pressed="${!nv.grupo}">Todas</button>
    ${grupos().map((g) => `<button class="chip" data-ng="${esc(g.nombre)}" aria-pressed="${nv.grupo === g.nombre}"><i class="gdot" style="background:${g.color}"></i>${esc(g.nombre)}${cuenta(g.nombre) ? ` <span class="faint">${cuenta(g.nombre)}</span>` : ''}</button>`).join('')}
    ${cuenta('__none') ? `<button class="chip" data-ng="__none" aria-pressed="${nv.grupo === '__none'}">Sin grupo <span class="faint">${cuenta('__none')}</span></button>` : ''}
    <button class="chip" data-editg aria-label="Editar grupos">✏️</button></div>
  ${body}`;
  const qi = $('#noteQ', main);
  qi.oninput = () => { nv.q = qi.value; clearTimeout(qi._t); qi._t = setTimeout(() => viewNotas(main), 200); };
  $$('[data-note]', main).forEach((b) => b.onclick = () => notaSheet(get('notas', b.dataset.note)));
  $$('[data-ng]', main).forEach((b) => b.onclick = () => { nv.grupo = b.dataset.ng; viewNotas(main); });
  $$('[data-nmodo]', main).forEach((b) => b.onclick = () => { nv.modo = b.dataset.nmodo; localStorage.setItem('mipanel:notasModo', nv.modo); viewNotas(main); });
  $('[data-editg]', main).onclick = () => gruposSheet();
}

// ====================== Notas con formato + elementos incrustados ======================
// El contenido se guarda por bloques separados por saltos de línea:
//  - bloques de texto con formato (HTML limpio: títulos, negrilla, resaltado, listas, tablas)
//  - líneas marcador ⟦t:ID⟧ (tarea) y ⟦r:ID⟧ (reunión), que viven en su colección con notaId.
const EMB = /^⟦(t|r|m):([^⟧]+)⟧$/;
const ALLOWED = new Set(['A', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'MARK', 'H2', 'H3', 'P', 'DIV', 'BR', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD']);
/** Solo enlaces web, correo o teléfono (nunca javascript:) */
export function safeUrl(u) {
  u = String(u || '').trim(); if (!u) return '';
  if (/^www\./i.test(u)) u = 'https://' + u;
  if (!/^(https?:|mailto:|tel:)/i.test(u) && /^[\w-]+(\.[\w-]+)+(\/|$)/.test(u)) u = 'https://' + u;
  return /^(https?:\/\/[^\s]+|mailto:[^\s]+|tel:[+\d\s-]+)$/i.test(u) ? u : '';
}
const escH = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const plainToHtml = (t) => (t === '' ? '' : t.split('\n').map((l) => (l ? `<div>${escH(l)}</div>` : '<div><br></div>')).join(''));

/** Deja solo las etiquetas de formato permitidas (protege contra contenido pegado o raro) */
export function sanitize(html) {
  const t = document.createElement('template'); t.innerHTML = String(html || '');
  const walk = (node) => {
    for (const c of [...node.childNodes]) {
      if (c.nodeType === 8) { c.remove(); continue; }
      if (c.nodeType !== 1) continue;
      let el = c;
      if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|META|LINK|TITLE|HEAD|SVG|IMG|VIDEO|AUDIO|INPUT|BUTTON|SELECT|TEXTAREA)$/.test(el.tagName)) { el.remove(); continue; }
      const bg = el.style?.backgroundColor; const fw = el.style?.fontWeight;
      let tag = el.tagName;
      if (tag === 'SPAN' && bg && !/transparent|rgba\(0, 0, 0, 0\)|^(white|#fff|rgb\(255, 255, 255\))$/.test(bg)) tag = 'MARK';
      else if (tag === 'SPAN' && (fw === 'bold' || +fw >= 600)) tag = 'B';
      else if (tag === 'H1') tag = 'H2'; else if (/^H[4-6]$/.test(tag)) tag = 'H3';
      if (tag !== el.tagName) { const n = document.createElement(tag); while (el.firstChild) n.appendChild(el.firstChild); el.replaceWith(n); el = n; }
      if (!ALLOWED.has(el.tagName)) { walk(el); el.replaceWith(...el.childNodes); continue; }
      const href = el.tagName === 'A' ? safeUrl(el.getAttribute('href')) : '';
      for (const a of [...el.attributes]) el.removeAttribute(a.name);
      if (el.tagName === 'A') { if (!href) { walk(el); el.replaceWith(...el.childNodes); continue; } el.setAttribute('href', href); el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); }
      walk(el);
    }
  };
  walk(t.content);
  return t.innerHTML.replace(/\n/g, '').replace(/\u200b/g, '');
}
export function htmlToText(html) {
  const t = document.createElement('template'); t.innerHTML = String(html || ''); let out = '';
  const w = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { out += c.textContent; continue; }
      if (c.nodeType !== 1) continue;
      const tg = c.tagName;
      if (tg === 'BR') { out += '\n'; continue; }
      if (tg === 'LI') out += '• ';
      w(c);
      if (tg === 'TD' || tg === 'TH') out += ' | ';
      else if (/^(DIV|P|H2|H3|LI|TR|TABLE|UL|OL)$/.test(tg)) out += '\n';
    }
  };
  w(t.content);
  return out.replace(/ \| \n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const isEmptyHtml = (h) => !htmlToText(h).trim() && !/<table/i.test(h || '');

export function parseBlocks(content, html = true) {
  const out = []; let buf = null;
  for (const line of String(content || '').split('\n')) {
    const m = line.match(EMB);
    if (m) { if (buf !== null) out.push({ k: 'x', text: buf }); buf = null; out.push({ k: m[1], id: m[2] }); }
    else buf = buf === null ? line : buf + (html ? '' : '\n') + line;
  }
  if (buf !== null) out.push({ k: 'x', text: buf });
  if (!html) out.forEach((b) => { if (b.k === 'x') b.text = plainToHtml(b.text); });
  return out;
}
const serialize = (blocks) => blocks.filter((b) => (b.k === 'x' ? !isEmptyHtml(b.text) : b.id)).map((b) => (b.k === 'x' ? sanitize(b.text) : `⟦${b.k}:${b.id}⟧`)).join('\n');
export function notePreview(n) {
  return parseBlocks(n.contenido, n.formato === 'html').map((b) => {
    if (b.k === 'x') return htmlToText(b.text);
    if (b.k === 't') { const t = get('tareas', b.id); return t ? `${t.hecha ? '☑' : '☐'} ${t.texto}` : ''; }
    if (b.k === 'r') { const r = get('reuniones', b.id); return r ? `📅 ${r.titulo} · ${relDay(r.inicio)} ${fmtTime(r.inicio)}` : ''; }
    if (b.k === 'm') { const m = get('movimientos', b.id); return m ? `💸 ${m.concepto} ${money(m.monto)}` : ''; }
  }).filter((x) => x !== '').join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function linkSheet({ texto = '', url = '' }) {
  return new Promise((resolve) => {
    let out = null;
    openSheet({
      title: url ? 'Editar enlace' : 'Agregar enlace',
      body: `<div class="field"><label for="lkU">Dirección (URL)</label><input class="input" id="lkU" type="url" inputmode="url" placeholder="https://…" value="${esc(url)}" autofocus autocomplete="off"></div>
        <div class="field"><label for="lkT">Texto que se muestra</label><input class="input" id="lkT" placeholder="Ej: Documento del proyecto" value="${esc(texto)}"></div>`,
      foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>Guardar enlace</button>`,
      onMount(el, api) {
        const ok = () => { const u = safeUrl($('#lkU', el).value); if (!u) { toast('Escribe una dirección válida (ej: https://drive.google.com/…)'); $('#lkU', el).focus(); return; } out = { url: u, texto: $('#lkT', el).value.trim() }; api.close(); };
        $('[data-ok]', el).onclick = ok;
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); ok(); } });
      },
      onClose: () => resolve(out)
    });
  });
}

export function notaSheet(n, opts = {}) {
  let flush, deleted = false, off, offSel;
  let id = n?.id;
  const d = n ? { ...n } : { titulo: '', contenido: '', color: '', fijada: false };
  const colors = [['', 'var(--surface)'], ['amarillo', '#FFE066'], ['verde', '#8CE99A'], ['azul', '#74C0FC'], ['rosa', '#F783AC']];
  let blocks = parseBlocks(d.contenido, d.formato === 'html');
  if (!blocks.length || blocks.at(-1).k !== 'x') blocks.push({ k: 'x', text: '' });
  let last = { i: blocks.length - 1, range: null }; // dónde está el cursor
  const fmtBtn = (cmd, label, title) => `<button type="button" data-fmt="${cmd}" title="${title}" aria-label="${title}" aria-pressed="false">${label}</button>`;

  openSheet({
    title: n ? 'Nota' : 'Nueva nota', label: 'Editor de nota',
    body: `<input class="input" id="nt" placeholder="Título" value="${esc(d.titulo)}" style="font-weight:800;font-size:1.25rem;border:0;padding-left:0;box-shadow:none" aria-label="Título">
      <button type="button" class="chip qa-g" id="ngrp" style="margin:0 0 6px"></button>
      <div class="ned" id="ned" aria-label="Contenido de la nota"></div>
      <p class="small faint" id="nsum" style="margin:6px 0 0"></p>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:12px">
        <div class="colors" role="group" aria-label="Color">${colors.map(([c, bg]) => `<button type="button" data-col="${c}" style="background:${bg}" aria-pressed="${d.color === c}" aria-label="${c || 'Sin color'}"></button>`).join('')}</div>
        <div class="btn-row"><button class="btn sm" data-pin>${d.fijada ? '📌 Fijada' : '📌 Fijar'}</button>${n ? '<button class="btn sm danger" data-del>Eliminar</button>' : ''}</div>
      </div><p class="hint" id="ns" style="margin:8px 0 0">${n ? 'Editado ' + relTime(n.editado || n.creado || Date.now()) : 'Se guarda automáticamente · atajos: "# " título, "## " subtítulo, "- " lista, "[] " tarea'}</p>`,
    foot: `<div class="ntools-wrap">
      <div class="ntools" role="toolbar" aria-label="Enlace" id="lnkTools" hidden>
        <span class="small tl lnk-url" id="lnkUrl"></span>
        <button type="button" data-lnk="open">↗ Abrir</button><button type="button" data-lnk="edit">✏️ Editar</button><button type="button" data-lnk="del">✕ Quitar</button>
      </div>
      <div class="ntools" role="toolbar" aria-label="Tabla" id="tblTools" hidden>
        <span class="faint small tl">Tabla:</span>
        <button type="button" data-tbl="row">+ Fila</button><button type="button" data-tbl="col">+ Columna</button>
        <button type="button" data-tbl="delrow">− Fila</button><button type="button" data-tbl="delcol">− Columna</button><button type="button" data-tbl="del">🗑 Tabla</button>
      </div>
      <div class="ntools" role="toolbar" aria-label="Formato e insertar">
        ${fmtBtn('h2', 'Título', 'Título')}${fmtBtn('h3', 'Subtítulo', 'Subtítulo')}${fmtBtn('bold', '<b>B</b>', 'Negrilla (Ctrl+B)')}${fmtBtn('mark', '<mark>Resaltar</mark>', 'Resaltar')}${fmtBtn('ul', '• Lista', 'Lista')}${fmtBtn('link', '🔗 Enlace', 'Enlace (Ctrl+K)')}${fmtBtn('table', '▦ Tabla', 'Insertar tabla')}
        <span class="sep" aria-hidden="true"></span>
        <button type="button" data-ins="t">☐ Tarea</button><button type="button" data-ins="r">📅 Reunión</button>
      </div></div>`,
    onMount(el, api) {
      const ned = $('#ned', el);
      const status = (t) => { const s = $('#ns', el); if (s) s.textContent = t; };
      const ensureId = () => { if (!id) { d.titulo = $('#nt', el).value; id = add('notas', { titulo: d.titulo, contenido: '', formato: 'html', color: d.color, fijada: d.fijada, editado: Date.now(), ...(d.grupo !== undefined ? { grupo: d.grupo } : {}) }); } return id; };
      const grpLbl = () => { const g = grupoNota({ ...d, titulo: $('#nt', el).value }); $('#ngrp', el).innerHTML = g ? gtag(g) + (d.grupo === undefined ? ' <span class="faint small">auto</span>' : '') + ' ▾' : '📁 Sin grupo ▾'; };
      grpLbl(); $('#nt', el).addEventListener('change', grpLbl);
      $('#ngrp', el).onclick = async () => { const g = await pickGrupo(grupoNota({ ...d, titulo: $('#nt', el).value })); if (g === null) return; d.grupo = g; grpLbl(); save(); };
      const syncTexts = () => $$('.nt-rich', ned).forEach((r) => { const b = blocks[+r.dataset.i]; if (b) b.text = r.innerHTML; });
      const save = () => {
        if (deleted) return;
        syncTexts();
        d.titulo = $('#nt', el).value;
        const contenido = serialize(blocks);
        if (!id && !d.titulo.trim() && !contenido.trim()) return;
        const rec = { titulo: d.titulo, contenido, formato: 'html', color: d.color, fijada: d.fijada, editado: Date.now(), ...(d.grupo !== undefined ? { grupo: d.grupo } : {}) };
        if (!id) id = add('notas', rec); else update('notas', id, rec);
        status('✓ Guardado');
      };
      const ds = debounce(save, 600);
      const dirty = () => { status('Guardando…'); ds(); };
      const summary = () => {
        const ts = blocks.filter((b) => b.k === 't' && b.id).map((b) => get('tareas', b.id)).filter(Boolean);
        $('#nsum', el).textContent = ts.length ? `✅ ${ts.filter((t) => t.hecha).length} de ${ts.length} tareas hechas · también están en Tareas` : '';
      };
      const follow = () => requestAnimationFrame(() => keepCaretVisible(el));

      // ---- Render
      const embedHTML = (b) => {
        if (b.k === 't') {
          const t = b.id ? get('tareas', b.id) : null;
          if (b.id && !t) return `<div class="nt-gone">Tarea eliminada <button type="button" data-unlink aria-label="Quitar de la nota">✕</button></div>`;
          const due = t?.vence ? `<span class="tag ${!t.hecha && t.vence < Date.now() ? 'bad' : 'info'}">📅 ${relDay(t.vence)}${t.vence % DAY ? ' ' + fmtTime(t.vence) : ''}</span>` : '';
          return `<input type="checkbox" class="tick" data-tk ${t?.hecha ? 'checked' : ''} aria-label="Marcar como hecha">
            <span class="nt-col"><input class="nt-tin" value="${esc(t?.texto || b.draft || '')}" placeholder="Escribe la tarea… (ej: enviar acta mañana 3pm #sedoc)" aria-label="Tarea" enterkeyhint="next">${t?.lista || due ? `<span class="nt-meta">${t?.lista ? gtag(t.lista, 'data-open') : ''}${due}</span>` : ''}</span>
            ${t ? '<button type="button" class="nt-more" data-open aria-label="Detalles de la tarea">⋯</button>' : ''}`;
        }
        if (b.k === 'r') {
          const r = get('reuniones', b.id);
          if (!r) return `<div class="nt-gone">Reunión eliminada <button type="button" data-unlink aria-label="Quitar de la nota">✕</button></div>`;
          const conf = conflictos(r).length;
          return `<button type="button" class="nt-card" data-open><span aria-hidden="true">📅</span><span class="grow"><strong>${esc(r.titulo)}</strong>
            <span class="small muted" style="display:block">${relDay(r.inicio)}, ${fmtTime(r.inicio)}${r.lugar ? ' · ' + esc(r.lugar) : ''}${conf ? ' · ⚠ Cruce' : ''}</span></span></button>
            <button type="button" class="nt-x" data-unlink aria-label="Quitar de la nota (la reunión se conserva)">✕</button>`;
        }
        if (b.k === 'm') {
          const m = get('movimientos', b.id);
          if (!m) return `<div class="nt-gone">Movimiento eliminado <button type="button" data-unlink aria-label="Quitar de la nota">✕</button></div>`;
          return `<button type="button" class="nt-card m" data-open><span aria-hidden="true">💸</span><span class="grow"><strong>${esc(m.concepto || m.categoria)}</strong>
            <span class="small muted" style="display:block">${money(m.monto)} · ${relDay(m.fecha)}</span></span></button>
            <button type="button" class="nt-x" data-unlink aria-label="Quitar de la nota">✕</button>`;
        }
      };
      const caretIn = (node, atStart) => {
        node.focus();
        const r = document.createRange(); r.selectNodeContents(node); r.collapse(!!atStart);
        const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      };
      const renderAll = (focus) => {
        ned.innerHTML = blocks.map((b, i) => b.k === 'x'
          ? `<div class="nt-rich" contenteditable="true" data-i="${i}" role="textbox" aria-multiline="true" aria-label="Texto de la nota" spellcheck="true" data-ph="${i === 0 && blocks.length === 1 ? 'Escribe aquí…' : ''}">${sanitize(b.text)}</div>`
          : `<div class="nt-emb nt-${b.k} ${b.k === 't' && get('tareas', b.id)?.hecha ? 'done' : ''}" data-i="${i}">${embedHTML(b)}</div>`).join('');
        summary();
        if (focus) {
          const elx = ned.querySelector(`[data-i="${focus.i}"]`);
          if (elx?.classList.contains('nt-rich')) caretIn(elx, focus.start);
          else { const inp = elx?.querySelector('.nt-tin'); if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } }
          follow();
        }
      };
      const refreshEmbeds = () => {
        $$('.nt-emb', ned).forEach((e) => {
          if (e.contains(document.activeElement)) return;
          const b = blocks[+e.dataset.i]; e.innerHTML = embedHTML(b);
          e.classList.toggle('done', b.k === 't' && !!get('tareas', b.id)?.hecha);
        });
        summary();
      };
      const mergeTexts = () => {
        for (let j = 0; j < blocks.length - 1;) {
          if (blocks[j].k === 'x' && blocks[j + 1].k === 'x') { blocks[j].text += blocks[j + 1].text; blocks.splice(j + 1, 1); }
          else j++;
        }
        if (!blocks.length || blocks.at(-1).k !== 'x') blocks.push({ k: 'x', text: '' });
      };

      // ---- Dónde está el cursor
      const curRich = () => { const s = getSelection(); if (!s.rangeCount) return null; const n = s.anchorNode; const e = n?.nodeType === 1 ? n : n?.parentElement; return e?.closest?.('.nt-rich') && ned.contains(e) ? e.closest('.nt-rich') : null; };
      const onSel = () => {
        const r = curRich();
        if (r) { last = { i: +r.dataset.i, range: getSelection().getRangeAt(0).cloneRange() }; updateTools(); }
      };
      document.addEventListener('selectionchange', onSel);
      offSel = () => document.removeEventListener('selectionchange', onSel);
      const restore = () => {
        const ed = ned.querySelector(`.nt-rich[data-i="${last.i}"]`) || $$('.nt-rich', ned).at(-1);
        if (!ed) return null;
        ed.focus();
        if (last.range && ed.contains(last.range.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(last.range); }
        else caretIn(ed, false);
        return ed;
      };
      const blockOf = (ed) => { const s = getSelection(); let n = s.anchorNode; if (!n) return null; if (n.nodeType === 3) n = n.parentElement; while (n && n.parentElement !== ed && n !== ed) n = n.parentElement; return n === ed ? null : n; };
      const inTag = (tag) => { const s = getSelection(); const n = s.anchorNode; const e = n?.nodeType === 1 ? n : n?.parentElement; return e?.closest?.(tag); };
      const updateTools = () => {
        const r = curRich();
        const st = { bold: r && document.queryCommandState('bold'), mark: !!(r && inTag('mark')), h2: !!(r && inTag('h2')), h3: !!(r && inTag('h3')), ul: !!(r && inTag('ul')) };
        $$('[data-fmt]', el).forEach((b) => b.setAttribute('aria-pressed', !!st[b.dataset.fmt]));
        $('#tblTools', el).hidden = !(r && inTag('td,th'));
        const a = r && inTag('a');
        $('#lnkTools', el).hidden = !a;
        if (a) $('#lnkUrl', el).textContent = '🔗 ' + a.getAttribute('href').replace(/^https?:\/\/(www\.)?/, '').slice(0, 34);
        $('[data-fmt="link"]', el).setAttribute('aria-pressed', !!a);
      };
      const changed = (ed) => { if (ed) { if (ed.querySelector('span')) normalizeMarks(ed); blocks[+ed.dataset.i].text = ed.innerHTML; } dirty(); updateTools(); follow(); };

      // ---- Formato
      const normalizeMarks = (ed) => { if (!ed) return; $$('span', ed).forEach((sp) => { const bg = sp.style.backgroundColor; if (bg && bg !== 'transparent') { const mk = document.createElement('mark'); while (sp.firstChild) mk.appendChild(sp.firstChild); sp.replaceWith(mk); } else if (!sp.getAttribute('style') || sp.style.backgroundColor === 'transparent') { sp.replaceWith(...sp.childNodes); } }); };
      const toggleMark = () => {
        const s = getSelection(); const m = inTag('mark'); const ed = curRich();
        if (m) {
          if (s.isCollapsed) { // salir del resaltado y seguir escribiendo normal
            const r = s.getRangeAt(0); const end = document.createRange(); end.selectNodeContents(m); end.setStart(r.endContainer, r.endOffset);
            if (!end.toString().replace(/​/g, '')) { const t = document.createTextNode('​'); m.after(t); const nr = document.createRange(); nr.setStart(t, 1); nr.collapse(true); s.removeAllRanges(); s.addRange(nr); return; }
          }
          m.replaceWith(...m.childNodes); return;
        }
        if (s.isCollapsed) { // empezar a escribir resaltado desde aquí
          const mk = document.createElement('mark'); mk.textContent = '\u200b';
          const r = s.getRangeAt(0); r.insertNode(mk);
          const nr = document.createRange(); nr.setStart(mk.firstChild, 1); nr.collapse(true); s.removeAllRanges(); s.addRange(nr);
          return;
        }
        document.execCommand('styleWithCSS', false, true);
        document.execCommand('hiliteColor', false, '#ffe066');
        document.execCommand('styleWithCSS', false, false);
        normalizeMarks(ed);
      };
      const tableHTML = (cols = 3, rows = 3) => `<table><tbody>${Array.from({ length: rows }, (_, r) => `<tr>${Array.from({ length: cols }, () => (r ? '<td><br></td>' : '<th><br></th>')).join('')}</tr>`).join('')}</tbody></table><div><br></div>`;
      const linkFlow = async (ed) => {
        const a = inTag('a'); const s0 = getSelection();
        const selText = a ? a.textContent : s0.rangeCount ? s0.toString() : '';
        const saved = last.range ? last.range.cloneRange() : null;
        const res = await linkSheet({ texto: selText, url: a ? a.getAttribute('href') : '' });
        if (!res) { restore(); return; }
        ed.focus();
        if (a) { a.href = res.url; if (res.texto && res.texto !== a.textContent) a.textContent = res.texto; }
        else {
          const sel = getSelection(); sel.removeAllRanges(); if (saved && ed.contains(saved.startContainer)) sel.addRange(saved); else { caretIn(ed, false); }
          const html = `<a href="${esc(res.url)}" target="_blank" rel="noopener noreferrer">${escH(res.texto || selText || res.url)}</a>`;
          if (!sel.isCollapsed) sel.deleteFromDocument();
          document.execCommand('insertHTML', false, html + '\u200b');
        }
        changed(ed); toast('Enlace guardado');
      };
      const linkOp = (op) => {
        const ed = restore(); const a = inTag('a'); if (!a) return;
        if (op === 'open') window.open(a.href, '_blank', 'noopener');
        if (op === 'edit') return linkFlow(ed);
        if (op === 'del') { a.replaceWith(...a.childNodes); changed(ed); }
      };
      $$('[data-lnk]', el).forEach((b) => { b.addEventListener('mousedown', (e) => e.preventDefault()); b.onclick = () => linkOp(b.dataset.lnk); });
      const autoLink = (blk) => { // convierte en enlace la dirección que acabas de escribir
        const sel = getSelection(); if (!sel.rangeCount) return;
        const r = sel.getRangeAt(0); const node = r.startContainer;
        if (node.nodeType !== 3 || node.parentElement.closest('a')) return;
        const before = node.textContent.slice(0, r.startOffset);
        const m = before.match(/(?:^|[\s(])((?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)])[\s\u00a0]$/);
        if (!m) return;
        const url = safeUrl(m[1]); if (!url) return;
        const start = r.startOffset - 1 - m[1].length;
        const rr = document.createRange(); rr.setStart(node, start); rr.setEnd(node, start + m[1].length);
        const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        rr.surroundContents(a);
        const after = a.nextSibling; if (after && after.nodeType === 3) { const nr = document.createRange(); nr.setStart(after, Math.min(1, after.length)); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr); }
      };
      const fmt = (cmd) => {
        const ed = restore(); if (!ed) return;
        if (cmd === 'bold') document.execCommand('bold');
        else if (cmd === 'mark') toggleMark();
        else if (cmd === 'h2' || cmd === 'h3') document.execCommand('formatBlock', false, inTag(cmd) ? '<div>' : `<${cmd}>`);
        else if (cmd === 'ul') document.execCommand('insertUnorderedList');
        else if (cmd === 'link') { linkFlow(ed); return; }
        else if (cmd === 'table') {
          const top = blockOf(ed);
          if (top && top.tagName === 'TABLE') { const r = document.createRange(); r.setStartAfter(top); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
          document.execCommand('insertHTML', false, tableHTML());
          const tbls = $$('table', ed); const tb = tbls.find((t) => t.querySelector('th') && !htmlToText(t.outerHTML).trim()) || tbls.at(-1);
          if (tb) caretIn(tb.querySelector('th,td'), true);
        }
        changed(ed);
      };
      const tableOp = (op) => {
        const ed = restore(); const cell = inTag('td,th'); if (!cell) return;
        const tr = cell.parentElement, table = cell.closest('table'); const ci = [...tr.children].indexOf(cell);
        const rows = [...table.querySelectorAll('tr')];
        if (op === 'row') { const nr = document.createElement('tr'); for (let k = 0; k < tr.children.length; k++) nr.insertAdjacentHTML('beforeend', '<td><br></td>'); tr.after(nr); caretIn(nr.children[ci] || nr.firstChild, true); }
        if (op === 'col') { rows.forEach((r, ri) => { const c = document.createElement(r.querySelector('th') && ri === 0 ? 'th' : 'td'); c.innerHTML = '<br>'; (r.children[ci] || r.lastElementChild).after(c); }); caretIn(tr.children[ci + 1], true); }
        if (op === 'delrow') { if (rows.length <= 1) table.remove(); else { const nx = tr.nextElementSibling || tr.previousElementSibling; tr.remove(); caretIn(nx.children[Math.min(ci, nx.children.length - 1)], true); } }
        if (op === 'delcol') { if (tr.children.length <= 1) table.remove(); else { rows.forEach((r) => r.children[ci]?.remove()); caretIn(tr.children[Math.max(0, ci - 1)], true); } }
        if (op === 'del') { const after = table.nextElementSibling; table.remove(); if (after) caretIn(after, true); }
        changed(ed);
      };
      $$('[data-fmt]', el).forEach((b) => { b.addEventListener('mousedown', (e) => e.preventDefault()); b.onclick = () => fmt(b.dataset.fmt); });
      $$('[data-tbl]', el).forEach((b) => { b.addEventListener('mousedown', (e) => e.preventDefault()); b.onclick = () => tableOp(b.dataset.tbl); });

      // ---- Insertar tarea/reunión donde está el cursor
      const insert = (k, idv = null) => {
        syncTexts();
        const i = Math.min(last.i, blocks.length - 1); const b = blocks[i]; const nb = { k, id: idv };
        if (b.k === 'x') {
          const ed = ned.querySelector(`.nt-rich[data-i="${i}"]`);
          let before = ed ? ed.innerHTML : b.text, after = '';
          if (ed && last.range && ed.contains(last.range.startContainer) && ed.lastChild) {
            let top = last.range.startContainer; while (top && top.parentNode !== ed && top !== ed) top = top.parentNode;
            const tail = document.createRange();
            if (top && top !== ed && /^(TABLE|UL|OL)$/.test(top.nodeName)) tail.setStartAfter(top); else tail.setStart(last.range.startContainer, last.range.startOffset);
            tail.setEndAfter(ed.lastChild);
            const tmp = document.createElement('div'); tmp.appendChild(tail.extractContents());
            after = tmp.innerHTML; before = ed.innerHTML;
          }
          const parts = [];
          if (!isEmptyHtml(before)) parts.push({ k: 'x', text: before });
          parts.push(nb);
          parts.push({ k: 'x', text: isEmptyHtml(after) ? '' : after });
          blocks.splice(i, 1, ...parts);
        } else { blocks.splice(i + 1, 0, nb); }
        blocks = blocks.filter((x, j) => !(x.k === 'x' && isEmptyHtml(x.text) && blocks[j + 1]?.k === 'x'));
        mergeTexts();
        const at = blocks.indexOf(nb);
        last = { i: k === 't' ? at : at + 1, range: null };
        renderAll(k === 't' ? { i: at } : null);
        dirty();
        return nb;
      };

      // ---- Tareas escritas dentro de la nota
      const taskTimers = new WeakMap();
      const commitTask = (b, value, final) => {
        const txt = value.trim(); if (!txt) return;
        const h = final ? hashGrupo(txt) : { texto: txt, grupo: '' };
        const p = final ? parseQuick(h.texto) : { texto: txt, vence: null };
        const rec = { texto: p.texto || txt };
        const cur = b.id && get('tareas', b.id);
        const g = h.grupo || (!cur?.lista && final ? (autoGrupo(p.texto) || grupoNota({ ...d, titulo: $('#nt', el).value, contenido: serialize(blocks) })) : '');
        if (g) rec.lista = g;
        if (p.vence) { rec.vence = p.vence; rec.remindAt = remindAtTarea({ vence: p.vence, hecha: false }); }
        if (!b.id) {
          const nid = ensureId();
          const clean = Object.fromEntries(Object.entries(rec).filter(([, v]) => v !== DEL));
          b.id = add('tareas', { ...clean, hecha: false, notaId: nid }); delete b.draft; dirty();
        } else update('tareas', b.id, rec);
        return p;
      };

      // ---- Eventos del texto con formato
      ned.addEventListener('input', (e) => {
        const blk = e.target.closest('[data-i]'); if (!blk) return; const b = blocks[+blk.dataset.i];
        if (blk.classList.contains('nt-rich')) {
          // Atajos al escribir al inicio de una línea: "# ", "## ", "- ", "[] "
          if (e.inputType === 'insertText' && (e.data === ' ' || e.data === '\u00a0')) autoLink(blk);
          if (e.inputType === 'insertText' && e.data === ' ') {
            const top = blockOf(blk); const txt = (top ? top.textContent : blk.textContent).replace(/ /g, ' ');
            const m = txt.match(/^(##|#|-|\*|\[\]) $/);
            if (m) {
              const tgt = top || blk;
              if (top) top.innerHTML = '<br>'; else blk.innerHTML = '<div><br></div>';
              caretIn(top || blk.firstChild, true);
              if (m[1] === '#') document.execCommand('formatBlock', false, '<h2>');
              else if (m[1] === '##') document.execCommand('formatBlock', false, '<h3>');
              else if (m[1] === '-' || m[1] === '*') document.execCommand('insertUnorderedList');
              else if (m[1] === '[]') { if (top) top.remove(); onSel(); insert('t'); return; }
              void tgt;
            }
          }
          changed(blk);
        } else if (e.target.matches('.nt-tin')) {
          b.draft = e.target.value;
          clearTimeout(taskTimers.get(b)); taskTimers.set(b, setTimeout(() => commitTask(b, e.target.value, false), 600));
        }
      });
      ned.addEventListener('paste', (e) => {
        const blk = e.target.closest?.('.nt-rich'); if (!blk) return;
        e.preventDefault();
        const html = e.clipboardData.getData('text/html'), txt = e.clipboardData.getData('text/plain');
        const soloUrl = safeUrl(txt.trim()); const sel = getSelection();
        if (soloUrl && /^\S+$/.test(txt.trim())) document.execCommand('insertHTML', false, `<a href="${esc(soloUrl)}" target="_blank" rel="noopener noreferrer">${escH(sel.isCollapsed ? txt.trim() : sel.toString())}</a>\u200b`);
        else if (html) document.execCommand('insertHTML', false, sanitize(html));
        else if (/\t/.test(txt) && /\n/.test(txt.trim())) { // filas copiadas de Excel/Sheets → tabla
          const rows = txt.trim().split(/\r?\n/).map((r) => r.split('\t'));
          document.execCommand('insertHTML', false, `<table><tbody>${rows.map((r, ri) => `<tr>${r.map((c) => (ri ? `<td>${escH(c)}</td>` : `<th>${escH(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table><div><br></div>`);
        } else document.execCommand('insertText', false, txt);
        changed(blk);
      });
      ned.addEventListener('keydown', (e) => {
        const rich = e.target.closest?.('.nt-rich');
        if (rich) {
          const cell = inTag('td,th');
          if (e.key === 'Tab' && cell) { // moverse entre celdas
            e.preventDefault();
            const cells = [...cell.closest('table').querySelectorAll('th,td')]; const k = cells.indexOf(cell);
            const nx = cells[k + (e.shiftKey ? -1 : 1)];
            if (nx) caretIn(nx, false); else if (!e.shiftKey) tableOp('row');
            return;
          }
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { setTimeout(() => changed(rich), 0); }
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') { e.preventDefault(); fmt('mark'); }
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); fmt('link'); }
          setTimeout(follow, 0);
          return;
        }
        if (!e.target.matches('.nt-tin')) return;
        const i = +e.target.closest('[data-i]').dataset.i; const b = blocks[i];
        if (e.key === 'Enter') {
          e.preventDefault();
          if (!e.target.value.trim()) { // Enter en tarea vacía: vuelve al texto normal
            syncTexts(); blocks.splice(i, 1);
            let ti = i, start = true;
            if (blocks[i - 1]?.k === 'x') { ti = i - 1; blocks[ti].text += '<div><br></div>'; start = false; mergeTexts(); }
            else if (blocks[i]?.k === 'x') blocks[i].text = '<div><br></div>' + blocks[i].text;
            else blocks.splice(i, 0, { k: 'x', text: '<div><br></div>' });
            last = { i: ti, range: null }; renderAll({ i: ti, start }); dirty(); return;
          }
          clearTimeout(taskTimers.get(b)); commitTask(b, e.target.value, true);
          last = { i, range: null }; insert('t');
        } else if (e.key === 'Backspace' && !e.target.value) {
          e.preventDefault(); syncTexts();
          if (b.id) remove('tareas', b.id);
          blocks.splice(i, 1);
          const pi = Math.max(0, i - 1); mergeTexts();
          renderAll({ i: Math.min(pi, blocks.length - 1) }); dirty();
        }
      });
      ned.addEventListener('focusout', (e) => {
        if (!e.target.matches('.nt-tin')) return;
        const blk = e.target.closest('[data-i]'); const b = blocks[+blk.dataset.i]; if (!b) return;
        clearTimeout(taskTimers.get(b));
        const p = commitTask(b, e.target.value, true);
        if (p?.vence) setTimeout(refreshEmbeds, 50);
      });
      ned.addEventListener('focusin', (e) => {
        if (e.target.matches('.nt-tin')) last = { i: +e.target.closest('[data-i]').dataset.i, range: null };
        follow();
      });
      ned.addEventListener('change', (e) => {
        if (!e.target.matches('[data-tk]')) return;
        const b = blocks[+e.target.closest('[data-i]').dataset.i];
        if (!b.id) { const v = e.target.closest('.nt-emb').querySelector('.nt-tin').value; if (!v.trim()) { e.target.checked = false; return; } commitTask(b, v, true); }
        const t = get('tareas', b.id); if (t) toggleTask(t, e.target.checked);
        e.target.closest('.nt-emb').classList.toggle('done', e.target.checked); summary();
      });
      ned.addEventListener('click', (e) => {
        const lk = e.target.closest?.('.nt-rich a');
        if (lk && (e.ctrlKey || e.metaKey)) { e.preventDefault(); window.open(lk.href, '_blank', 'noopener'); return; }
        if (lk) e.preventDefault();
        const blk = e.target.closest('[data-i]');
        if (!blk) { if (e.target === ned) { const lt = $$('.nt-rich', ned).at(-1); if (lt) caretIn(lt, false); } return; }
        const i = +blk.dataset.i; const b = blocks[i];
        if (e.target.closest('[data-unlink]')) {
          syncTexts();
          if (b.k === 'r' && get('reuniones', b.id)) update('reuniones', b.id, { notaId: DEL });
          if (b.k === 'm' && get('movimientos', b.id)) update('movimientos', b.id, { notaId: DEL });
          blocks.splice(i, 1); mergeTexts();
          renderAll(); dirty(); toast('Quitado de la nota (se conserva en la agenda)');
        } else if (e.target.closest('[data-open]')) {
          if (b.k === 't') tareaSheet(get('tareas', b.id));
          if (b.k === 'r') reunionSheet(get('reuniones', b.id));
          if (b.k === 'm') movSheet(get('movimientos', b.id));
        }
      });

      // ---- Insertar tarea / reunión
      $$('[data-ins]', el).forEach((btn) => {
        btn.addEventListener('mousedown', (e) => e.preventDefault());
        btn.onclick = () => {
          const k = btn.dataset.ins;
          if (k === 't') return insert('t');
          const nid = ensureId(); const snapshot = { ...last };
          const onSaved = (newId) => { last = snapshot; insert(k, newId); save(); };
          if (k === 'r') reunionEdit(null, null, { notaId: nid, onSaved });
        };
      });

      $('#nt', el).addEventListener('input', dirty);
      $('#nt', el).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const f = $$('.nt-rich', ned)[0]; if (f) caretIn(f, true); } });
      $$('[data-col]', el).forEach((b) => b.onclick = () => { d.color = b.dataset.col; $$('[data-col]', el).forEach((x) => x.setAttribute('aria-pressed', x === b)); save(); });
      $('[data-pin]', el).onclick = (e) => { d.fijada = !d.fijada; e.target.textContent = d.fijada ? '📌 Fijada' : '📌 Fijar'; save(); };
      $('[data-del]', el)?.addEventListener('click', () => {
        const linked = blocks.filter((b) => b.k === 't' && b.id && get('tareas', b.id)).length;
        deleted = true; api.close(); const cur = get('notas', id); remove('notas', id);
        toast(linked ? `Nota eliminada (sus ${linked} tareas siguen en Tareas)` : 'Nota eliminada', { action: 'Deshacer', onAction: () => { const { id: _, ...data } = cur; set('notas', id, data, false); } });
      });
      document.execCommand('defaultParagraphSeparator', false, 'div');
      renderAll(n ? null : { i: 0 });
      if (opts.foco) setTimeout(() => { // ir al lugar exacto de la nota donde está la tarea o reunión
        const i = blocks.findIndex((b) => b.k === opts.foco.k && b.id === opts.foco.id);
        const target = i >= 0 && ned.querySelector(`[data-i="${i}"]`);
        if (target) { target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); target.classList.add('nt-flash'); setTimeout(() => target.classList.remove('nt-flash'), 2400); }
        else toast('Ya no está dentro del texto de la nota');
      }, 120);
      off = store.on((c) => { if (['tareas', 'reuniones', 'movimientos'].includes(c)) refreshEmbeds(); });
      window.visualViewport?.addEventListener('resize', follow);
      flush = () => {
        const a = document.activeElement; if (a?.matches?.('.nt-tin')) a.blur();
        if ($('#ns', el)?.textContent === 'Guardando…') save();
        window.visualViewport?.removeEventListener('resize', follow);
      };
    },
    onClose() { flush?.(); off?.(); offSel?.(); }
  });
}
