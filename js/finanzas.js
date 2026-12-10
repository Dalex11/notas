// Módulo de Finanzas: resumen, movimientos, gastos fijos (mensuales/anuales) y cuentas.
import { store, add, set, update, remove, saveAjustes, loadOlder, DEL, get } from './store.js';
import { mensualHTML, anualHTML } from './reportes.js';
import { categoriasSheet, pickEmoji, reemplazarCuenta, usosCuenta, cambiarCategoriaSheet, cambiarCuentaSheet } from './editar.js';
import { batchUpdate } from './store.js';
import { deudaDeMov, deudaEdit, deudaSheet, totales as totalesDeudas, saldo as saldoDeuda } from './deudas.js';
import { esc, money, moneyHTML, moneyShort, parseMonto, openSheet, confirmSheet, toast, emptyState, moneyInput, startOfMonth, addMonths, ym, monthName,
  fmtDate, fmtTime, relDay, toDateInput, toTimeInput, fromInputs, startOfDay, DAY, $, $$ } from './ui.js';

// ====================== Cálculos ======================
const catEmoji = (n) => store.ajustes.categorias.find((c) => c.nombre === n)?.emoji || (n ? '🏷️' : '❔');
const cuentaEmoji = (n) => store.ajustes.cuentas.find((c) => c.nombre === n)?.emoji || '🏦';
const ceil100 = (n) => Math.ceil(n / 100) * 100;
const inMonth = (t, m) => t >= m && t < addMonths(m, 1);

export function saldoCuenta(c) {
  let s = Number(c.saldoBase) || 0;
  for (const m of store.data.movimientos) {
    if ((m.fecha || 0) < (c.corte || 0)) continue;
    if (m.tipo === 'ingreso' && m.cuenta === c.nombre) s += m.monto;
    else if (m.tipo === 'gasto' && m.cuenta === c.nombre) s -= m.monto;
    else if (m.tipo === 'transferencia') { if (m.cuenta === c.nombre) s -= m.monto; if (m.destino === c.nombre) s += m.monto; }
  }
  return s;
}
export function statsMes(m) {
  const movs = store.data.movimientos.filter((x) => inMonth(x.fecha, m));
  const ing = movs.filter((x) => x.tipo === 'ingreso').reduce((a, x) => a + x.monto, 0);
  const gas = movs.filter((x) => x.tipo === 'gasto').reduce((a, x) => a + x.monto, 0);
  const variable = movs.filter((x) => x.tipo === 'gasto' && !x.fijoId && !x.anualId && x.categoria !== 'Ahorro/Inversiones').reduce((a, x) => a + x.monto, 0);
  const porCat = {};
  movs.filter((x) => x.tipo === 'gasto').forEach((x) => (porCat[x.categoria || 'Sin categoría'] = (porCat[x.categoria || 'Sin categoría'] || 0) + x.monto));
  return { movs, ing, gas, variable, porCat };
}
export function fijoEstado(f, m = startOfMonth()) {
  const key = ym(m);
  if (f.estados?.[key] === 'pagado') return { st: 'pagado', label: 'Pagado', due: null };
  if (f.estados?.[key] === 'omitido') return { st: 'omitido', label: 'No se paga este mes', due: null };
  const d = new Date(m); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const due = new Date(d.getFullYear(), d.getMonth(), Math.min(f.dia || 1, last)).getTime();
  const days = Math.round((due - startOfDay()) / DAY);
  if (days < 0) return { st: 'vencido', label: `Vencido hace ${-days} d`, due };
  if (days === 0) return { st: 'pronto', label: 'Vence hoy', due };
  if (days <= 5) return { st: 'pronto', label: `Vence en ${days} d`, due };
  return { st: 'pendiente', label: `Día ${f.dia}`, due };
}
export function anualEstado(a) {
  if (a.estado === 'pagado') return { st: 'pagado', label: 'Pagado' };
  const days = Math.round((startOfDay(a.vence) - startOfDay()) / DAY);
  if (days < 0) return { st: 'vencido', label: `Vencido hace ${-days} d` };
  if (days <= 15) return { st: 'pronto', label: days === 0 ? 'Vence hoy' : `Vence en ${days} d` };
  return { st: 'pendiente', label: fmtDate(a.vence, { day: 'numeric', month: 'short', year: 'numeric' }) };
}
export function plan(m = startOfMonth()) {
  const s = statsMes(m);
  const fijos = ceil100(store.data.fijos.filter((f) => f.activo !== false && f.estados?.[ym(m)] !== 'omitido').reduce((a, f) => a + (Number(f.valor) || 0), 0));
  const provAnual = ceil100(store.data.anuales.reduce((a, x) => a + (Number(x.valor) || 0), 0) / 12);
  const ahorro = Number(store.ajustes.metaAhorro) || 0;
  const disponible = s.ing - fijos - provAnual - ahorro;
  return { ...s, fijos, provAnual, ahorro, disponible, restante: disponible - s.variable };
}
/** Sugiere categoría por coincidencia con movimientos anteriores */
export function suggestCat(concepto, tipo) {
  const norm = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
  const words = norm(concepto); if (!words.length) return null;
  const score = {};
  for (const m of store.data.movimientos) {
    if (!m.categoria || m.tipo !== tipo || m.revisar) continue;
    const w2 = norm(m.concepto); const hit = words.filter((w) => w2.includes(w)).length;
    if (hit) score[m.categoria] = (score[m.categoria] || 0) + hit / Math.max(words.length, w2.length);
  }
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  if (best) return best[0];
  const kw = { Comida: /restaur|comida|surti|d1|ara|exito|olimpica|mercado|pan|helado|burger|salchi|almuerzo|rappi/, 'Transporte/Gasolina': /uber|didi|gasolin|terpel|primax|biomax|taxi|mio/, Suscripciones: /spotify|netflix|google|apple|claude|capcut|youtube|prime/, Entretenimiento: /cine|steam|playstation|xbox|cinemark|procinal/ };
  const t = words.join(' ');
  return Object.entries(kw).find(([, r]) => r.test(t))?.[0] || null;
}

// ====================== Estado de vistas ======================
const ui = { month: startOfMonth(), filtro: 'todos', q: '', cuenta: '', tabFijos: 'mensuales', vista: 'mes', year: new Date().getFullYear(), sel: null };

function monthNav(id) {
  const isNow = ui.month === startOfMonth();
  return `<div class="btn-row" style="align-items:center">
    <button class="icon-btn" data-mnav="-1" aria-label="Mes anterior"><svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg></button>
    <strong style="min-width:130px;text-align:center" id="${id}">${monthName(ui.month)}</strong>
    <button class="icon-btn" data-mnav="1" aria-label="Mes siguiente" ${isNow ? 'disabled style="opacity:.3"' : ''}><svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></button>
    ${isNow ? '' : '<button class="btn sm ghost" data-mnav="0">Hoy</button>'}</div>`;
}
function bindMonthNav(root, rerender) {
  $$('[data-mnav]', root).forEach((b) => b.onclick = () => { const n = +b.dataset.mnav; ui.month = n === 0 ? startOfMonth() : addMonths(ui.month, n); rerender(); });
}

function movRow(m) {
  if (ui.sel) return `<label class="row selrow"><input type="checkbox" class="tick" data-selid="${esc(m.id)}" ${ui.sel.has(m.id) ? 'checked' : ''} aria-label="Seleccionar ${esc(m.concepto || '')}">
    <span class="avatar" aria-hidden="true">${m.tipo === 'transferencia' ? '🔁' : catEmoji(m.categoria)}</span>
    <span class="grow"><span class="title">${esc(m.concepto || m.categoria || 'Movimiento')}</span><span class="sub">${esc(m.categoria || 'Sin categoría')} · ${esc(m.cuenta)}</span></span>
    <span class="amt num ${m.tipo === 'ingreso' ? 'pos' : ''}">${m.tipo === 'ingreso' ? '+' : m.tipo === 'gasto' ? '−' : '⇄'} ${money(m.monto)}</span></label>`;
  const sign = m.tipo === 'ingreso' ? '+' : m.tipo === 'gasto' ? '−' : '⇄';
  const cls = m.tipo === 'ingreso' ? 'pos' : m.tipo === 'gasto' ? '' : 'muted';
  return `<button class="row" data-mov="${esc(m.id)}">
    <span class="avatar" aria-hidden="true">${m.tipo === 'transferencia' ? '🔁' : catEmoji(m.categoria)}</span>
    <span class="grow"><span class="title">${esc(m.concepto || m.categoria || 'Movimiento')}</span>
      <span class="sub">${m.revisar ? '<span class="tag warn">Por revisar</span> ' : ''}${esc(m.tipo === 'transferencia' ? `${m.cuenta} → ${m.destino}` : (m.categoria || 'Sin categoría') + ' · ' + m.cuenta)}${m.fuente === 'gmail' ? ' · ✉️' : ''}</span></span>
    <span class="amt num ${cls}">${sign} ${money(m.monto)}</span></button>`;
}
function bindMovRows(root) { $$('[data-mov]', root).forEach((b) => b.onclick = () => movSheet(get('movimientos', b.dataset.mov))); }

// ====================== Vista: Resumen ======================
export function viewResumen(main) {
  if (ui.vista === 'anio') return viewAnual(main);
  const p = plan(ui.month);
  const isNow = ui.month === startOfMonth();
  const revisar = store.data.movimientos.filter((m) => m.revisar);
  const saldoTotal = store.ajustes.cuentas.reduce((a, c) => a + saldoCuenta(c), 0);
  const usedPct = p.disponible > 0 ? Math.min(100, (p.variable / p.disponible) * 100) : 100;
  const pendFijos = store.data.fijos.filter((f) => f.activo !== false).map((f) => ({ f, e: fijoEstado(f, ui.month) })).filter((x) => x.e.st !== 'pagado' && x.e.st !== 'omitido')
    .sort((a, b) => (a.e.due || 0) - (b.e.due || 0));
  const cats = Object.entries(p.porCat).sort((a, b) => b[1] - a[1]);
  const maxCat = cats[0]?.[1] || 1;
  const months = Array.from({ length: 6 }, (_, i) => addMonths(ui.month, i - 5)).map((m) => ({ m, ...statsMes(m) }));
  const maxM = Math.max(1, ...months.map((x) => Math.max(x.ing, x.gas)));
  const year = new Date(ui.month).getFullYear();
  const yIng = store.data.movimientos.filter((m) => m.tipo === 'ingreso' && new Date(m.fecha).getFullYear() === year).reduce((a, m) => a + m.monto, 0);
  const yGas = store.data.movimientos.filter((m) => m.tipo === 'gasto' && new Date(m.fecha).getFullYear() === year).reduce((a, m) => a + m.monto, 0);

  const rep = mensualHTML(ui.month, p);
  main.innerHTML = `
  <div class="page-head"><div><h1>Finanzas</h1><p>Tu plan del mes, en un vistazo.</p></div>${vistaSeg()}</div>
  <div style="display:flex;justify-content:center;margin:-6px 0 10px">${monthNav('mn')}</div>
  ${revisar.length ? `<button class="card row" id="goReview" style="border-color:var(--warn);background:var(--warn-bg);margin-bottom:12px">
      <span class="avatar" style="background:var(--surface)">✉️</span><span class="grow"><span class="title">${revisar.length} movimiento${revisar.length > 1 ? 's' : ''} de Bancolombia por categorizar</span>
      <span class="sub">Llegaron de tu correo. Toca para revisarlos en segundos.</span></span><svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></button>` : ''}
  <div class="grid cols-2">
    <section class="card hero kpi" aria-label="Disponible para gastar">
      <div class="lbl muted">${isNow ? 'Te queda para gastar este mes' : 'Quedó para gastar'}</div>
      <div class="val num">${moneyHTML(p.restante)}</div>
      <div class="bar ${p.restante < 0 ? 'over' : ''}"><i style="width:${usedPct}%"></i></div>
      <div class="small muted" style="margin-top:8px">Gastaste ${money(p.variable)} de ${money(Math.max(0, p.disponible))} disponibles (sin contar fijos ni ahorro)</div>
    </section>
    <section class="card">
      <h3 style="margin-bottom:8px">Plan del mes</h3>
      <div class="hbar" style="grid-template-columns:1fr auto"><span>💼 Ingresos</span><strong class="num pos">${money(p.ing)}</strong></div>
      <div class="hbar" style="grid-template-columns:1fr auto"><span>📅 Gastos fijos</span><span class="num">− ${money(p.fijos)}</span></div>
      <div class="hbar" style="grid-template-columns:1fr auto"><span>📆 Provisión anuales (÷12)</span><span class="num">− ${money(p.provAnual)}</span></div>
      <div class="hbar" style="grid-template-columns:1fr auto"><span>🐷 Meta de ahorro</span><span class="num">− ${money(p.ahorro)}</span></div>
      <div class="hbar" style="grid-template-columns:1fr auto;border-top:1px solid var(--line);margin-top:4px"><strong>Para gastar</strong><strong class="num">${money(p.disponible)}</strong></div>
      <a class="hbar" href="#/fin/cuentas" style="grid-template-columns:1fr auto;text-decoration:none;color:inherit"><span class="muted">🏦 Saldo en tus cuentas</span><span class="num">${money(saldoTotal)} ›</span></a>
      ${(() => { const t = totalesDeudas(); return t.n ? `<a class="hbar" href="#/fin/deudas" style="grid-template-columns:1fr auto;text-decoration:none;color:inherit"><span class="muted">🤝 Deudas</span><span class="num small">${t.meDeben ? `<span class="pos">te deben ${money(t.meDeben)}</span>` : ''}${t.meDeben && t.debo ? ' · ' : ''}${t.debo ? `<span class="neg">debes ${money(t.debo)}</span>` : ''} ›</span></a>` : ''; })()}
    </section>
  </div>

  <div class="section"><h2>Fijos pendientes</h2><a class="btn sm ghost" href="#/fin/fijos">Ver todos</a></div>
  ${pendFijos.length ? `<div class="list">${pendFijos.slice(0, 5).map(({ f, e }) => fijoRow(f, e)).join('')}</div>`
    : `<div class="card flat" style="text-align:center">🎉 Todos los gastos fijos de ${monthName(ui.month)} están pagados.</div>`}

  ${rep.html}`;
  bindMonthNav(main, () => viewResumen(main));
  $('#goReview', main)?.addEventListener('click', reviewFlow);
  bindFijoRows(main); bindVista(main);
  rep.mount(main);
}

function vistaSeg() {
  return `<div class="seg" role="group" aria-label="Periodo" style="min-width:200px"><button data-vista="mes" aria-pressed="${ui.vista === 'mes'}">Mes</button><button data-vista="anio" aria-pressed="${ui.vista === 'anio'}">Año</button></div>`;
}
function bindVista(main) { $$('[data-vista]', main).forEach((b) => b.onclick = () => { ui.vista = b.dataset.vista; viewResumen(main); }); }
function viewAnual(main) {
  const nowY = new Date().getFullYear();
  const rep = anualHTML(ui.year);
  main.innerHTML = `
  <div class="page-head"><div><h1>Finanzas</h1><p>Cómo te fue en el año.</p></div>${vistaSeg()}</div>
  <div class="btn-row" style="align-items:center;justify-content:center;margin:-6px 0 10px">
    <button class="icon-btn" data-ynav="-1" aria-label="Año anterior"><svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg></button>
    <strong style="min-width:80px;text-align:center">${ui.year}</strong>
    <button class="icon-btn" data-ynav="1" aria-label="Año siguiente" ${ui.year >= nowY ? 'disabled style="opacity:.3"' : ''}><svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></button></div>
  ${rep.html}`;
  bindVista(main);
  $$('[data-ynav]', main).forEach((b) => b.onclick = () => { ui.year += +b.dataset.ynav; viewResumen(main); });
  $('#loadOlderY', main)?.addEventListener('click', async (e) => { e.target.disabled = true; e.target.textContent = 'Cargando…'; await loadOlder(); });
  rep.mount(main);
}

// ====================== Vista: Movimientos ======================
export function viewMovimientos(main, params) {
  if (params) ui.sel = null;
  const all = store.data.movimientos;
  const q = ui.q.trim().toLowerCase();
  let list = all.filter((m) => (q ? true : inMonth(m.fecha, ui.month)));
  if (q) list = list.filter((m) => `${m.concepto} ${m.categoria} ${m.cuenta} ${m.monto}`.toLowerCase().includes(q));
  if (ui.filtro === 'gasto' || ui.filtro === 'ingreso') list = list.filter((m) => m.tipo === ui.filtro);
  if (ui.filtro === 'revisar') list = all.filter((m) => m.revisar);
  if (ui.cuenta) list = list.filter((m) => m.cuenta === ui.cuenta || m.destino === ui.cuenta);
  list.sort((a, b) => b.fecha - a.fecha);
  const groups = new Map();
  list.forEach((m) => { const k = startOfDay(m.fecha); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); });
  const nRev = all.filter((m) => m.revisar).length;
  const tot = (t) => list.filter((m) => m.tipo === t).reduce((a, m) => a + m.monto, 0);
  const chip = (k, l) => `<button class="chip" aria-pressed="${ui.filtro === k}" data-f="${k}">${l}</button>`;

  main.innerHTML = `
  <div class="page-head"><div><h1>Movimientos</h1></div><div class="btn-row" style="align-items:center">${q ? '' : monthNav('mn')}
    ${list.length ? `<button class="btn sm ${ui.sel ? 'primary' : ''}" id="selMode">${ui.sel ? 'Listo' : '☑ Seleccionar'}</button>` : ''}</div></div>
  <div class="search-box" style="margin-bottom:10px"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <input class="input" id="movQ" type="search" placeholder="Buscar en todos los movimientos…" value="${esc(ui.q)}" aria-label="Buscar movimientos"></div>
  <div class="chips">${chip('todos', 'Todos')}${chip('gasto', 'Gastos')}${chip('ingreso', 'Ingresos')}${chip('revisar', `Por revisar${nRev ? ` <span class="tag warn">${nRev}</span>` : ''}`)}
    <select class="chip" id="fCuenta" aria-label="Filtrar por cuenta"><option value="">Todas las cuentas</option>${store.ajustes.cuentas.map((c) => `<option ${ui.cuenta === c.nombre ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></div>
  <p class="small muted" style="margin:4px 2px 12px">${list.length} movimientos · <span class="pos">+${money(tot('ingreso'))}</span> · −${money(tot('gasto'))}</p>
  ${list.length ? `<div class="list">${[...groups].map(([d, ms]) => `<div class="day-head"><span>${relDay(d)}</span><span class="num">${money(ms.reduce((a, m) => a + (m.tipo === 'ingreso' ? m.monto : m.tipo === 'gasto' ? -m.monto : 0), 0))}</span></div>${ms.map(movRow).join('')}`).join('')}</div>`
    : emptyState('🧾', q ? 'Sin resultados' : 'Sin movimientos', q ? 'Prueba con otra palabra o monto.' : 'Toca + para registrar tu primer gasto o ingreso. Los de Bancolombia llegan solos desde tu correo.')}
  ${store.mode === 'cloud' && !store.olderLoaded ? '<div style="text-align:center;margin-top:16px"><button class="btn" id="older">Cargar movimientos más antiguos</button></div>' : ''}`;
  if (ui.sel) main.insertAdjacentHTML('beforeend', `<div class="selbar" role="toolbar" aria-label="Acciones de selección">
    <button class="btn sm ghost" data-sa>${ui.sel.size === list.length ? 'Ninguno' : 'Todos'}</button><strong class="small" style="flex:1">${ui.sel.size} seleccionado${ui.sel.size === 1 ? '' : 's'}</strong>
    <button class="btn sm" data-bulk="cat" ${ui.sel.size ? '' : 'disabled'}>🏷️ Categoría</button><button class="btn sm" data-bulk="cta" ${ui.sel.size ? '' : 'disabled'}>🏦 Cuenta</button>
    <button class="btn sm danger" data-bulk="del" ${ui.sel.size ? '' : 'disabled'} aria-label="Eliminar seleccionados">🗑</button></div>`);
  $('#selMode', main)?.addEventListener('click', () => { ui.sel = ui.sel ? null : new Set(); viewMovimientos(main); });
  $$('[data-selid]', main).forEach((c) => c.onchange = () => { c.checked ? ui.sel.add(c.dataset.selid) : ui.sel.delete(c.dataset.selid); viewMovimientos(main); });
  $('[data-sa]', main)?.addEventListener('click', () => { ui.sel = ui.sel.size === list.length ? new Set() : new Set(list.map((m) => m.id)); viewMovimientos(main); });
  $$('[data-bulk]', main).forEach((b) => b.onclick = async () => {
    const ids = [...ui.sel]; const k = b.dataset.bulk;
    if (k === 'cat') { const c = await cambiarCategoriaSheet(ids); if (!c) return; await batchUpdate('movimientos', ids.map((id) => ({ id, patch: { categoria: c, revisar: DEL } }))); toast(`${ids.length} movimientos ahora son ${c}`); }
    if (k === 'cta') { const c = await cambiarCuentaSheet(ids); if (!c) return; await batchUpdate('movimientos', ids.map((id) => ({ id, patch: { cuenta: c } }))); toast(`${ids.length} movimientos pasados a ${c}`); }
    if (k === 'del') {
      if (!(await confirmSheet(`¿Eliminar ${ids.length} movimientos?`, 'Podrás deshacerlo justo después.', 'Eliminar'))) return;
      const copias = ids.map((id) => get('movimientos', id)).filter(Boolean);
      copias.forEach((m) => remove('movimientos', m.id));
      toast(`${copias.length} movimientos eliminados`, { action: 'Deshacer', onAction: () => copias.forEach(({ id, ...d }) => set('movimientos', id, d, false)), ms: 8000 });
    }
    ui.sel = null; viewMovimientos(main);
  });
  bindMonthNav(main, () => viewMovimientos(main));
  $$('[data-f]', main).forEach((b) => b.onclick = () => { ui.filtro = b.dataset.f; viewMovimientos(main); });
  $('#fCuenta', main).onchange = (e) => { ui.cuenta = e.target.value; viewMovimientos(main); };
  const qi = $('#movQ', main);
  qi.oninput = () => { ui.q = qi.value; clearTimeout(qi._t); qi._t = setTimeout(() => viewMovimientos(main), 200); };
  $('#older', main)?.addEventListener('click', async (e) => { e.target.disabled = true; e.target.textContent = 'Cargando…'; const n = await loadOlder(); toast(`${n} movimientos antiguos cargados`); });
  bindMovRows(main);
  if (params?.get('nuevo')) movSheet(null, { tipo: params.get('nuevo') });
}

// ====================== Formulario de movimiento ======================
export function movSheet(m, preset = {}, opts = {}) {
  const isNew = !m;
  const d = m ? { ...m } : { tipo: 'gasto', fecha: Date.now(), cuenta: store.ajustes.cuentas[0]?.nombre, categoria: '', concepto: '', monto: '', ...preset };
  const mesD = startOfMonth(d.fecha);
  const fijosPend = store.data.fijos.filter((f) => f.activo !== false && (!['pagado', 'omitido'].includes(fijoEstado(f, mesD).st) || f.id === d.fijoId));
  const anualesPend = store.data.anuales.filter((a) => a.estado !== 'pagado' || a.id === d.anualId);
  const conceptos = [...new Set(store.data.movimientos.map((x) => x.concepto).filter(Boolean))].slice(-300);

  const s = openSheet({
    title: isNew ? 'Nuevo movimiento' : 'Editar movimiento',
    body: `
      <div class="seg" role="group" aria-label="Tipo" style="margin-bottom:14px">
        ${['gasto', 'ingreso', 'transferencia'].map((t) => `<button type="button" class="${t}" data-tipo="${t}" aria-pressed="${d.tipo === t}">${{ gasto: '− Gasto', ingreso: '+ Ingreso', transferencia: '⇄ Entre cuentas' }[t]}</button>`).join('')}
      </div>
      <div class="field"><label for="fMonto" class="sr">Valor</label>
        <input class="input big num" id="fMonto" inputmode="decimal" autocomplete="off" placeholder="$ 0" value="${d.monto ? String(d.monto).replace('.', ',') : ''}" ${isNew ? 'autofocus' : ''}></div>
      <div class="field"><label for="fConcepto">Descripción</label>
        <input class="input" id="fConcepto" list="dlConceptos" placeholder="Ej: Almuerzo, Gasolina moto…" value="${esc(d.concepto)}" autocomplete="off">
        <datalist id="dlConceptos">${conceptos.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
        <span class="suggest" id="sug"></span></div>
      <div class="field" id="catField"><span class="lbl-t">Categoría</span><div class="cat-grid" id="cats"></div></div>
      <div class="field"><span class="lbl-t" id="lblCuenta">${d.tipo === 'transferencia' ? 'Desde' : 'Cuenta'}</span>
        <div class="chips" id="cuentas">${store.ajustes.cuentas.map((c) => `<button type="button" class="chip" data-cuenta="${esc(c.nombre)}" aria-pressed="${d.cuenta === c.nombre}">${c.emoji} ${esc(c.nombre)}</button>`).join('')}</div></div>
      <div class="field" id="destField" ${d.tipo === 'transferencia' ? '' : 'hidden'}><span class="lbl-t">Hacia</span>
        <div class="chips" id="destinos">${store.ajustes.cuentas.map((c) => `<button type="button" class="chip" data-dest="${esc(c.nombre)}" aria-pressed="${d.destino === c.nombre}">${c.emoji} ${esc(c.nombre)}</button>`).join('')}</div></div>
      <div class="two"><div class="field"><label for="fFecha">Fecha</label><input class="input" type="date" id="fFecha" value="${toDateInput(d.fecha)}"></div>
        <div class="field"><label for="fHora">Hora</label><input class="input" type="time" id="fHora" value="${toTimeInput(d.fecha)}"></div></div>
      <div id="linkFields" ${d.tipo === 'gasto' ? '' : 'hidden'}>
        ${fijosPend.length ? `<div class="field"><label for="fFijo">¿Es un gasto fijo mensual?</label><select class="input" id="fFijo"><option value="">No</option>
          ${fijosPend.map((f) => `<option value="${esc(f.id)}" ${d.fijoId === f.id ? 'selected' : ''}>${esc(f.nombre)} · ${money(f.valor)}</option>`).join('')}</select>
          <span class="hint">Se marcará como pagado en el mes de la fecha.</span></div>` : ''}
        ${anualesPend.length ? `<div class="field"><label for="fAnual">¿Es un gasto anual?</label><select class="input" id="fAnual"><option value="">No</option>
          ${anualesPend.map((a) => `<option value="${esc(a.id)}" ${d.anualId === a.id ? 'selected' : ''}>${esc(a.nombre)} · ${money(a.valor)}</option>`).join('')}</select></div>` : ''}
      </div>
      ${m?.fuente === 'gmail' ? '<p class="hint">✉️ Registrado automáticamente desde una alerta de Bancolombia.</p>' : ''}
      ${m ? (() => { const dd = deudaDeMov(m.id); return dd ? `<button type="button" class="btn sm" data-godeuda="${esc(dd.id)}">🤝 Deuda con ${esc(dd.persona)} · ${saldoDeuda(dd) > 0 ? 'pendiente ' + money(saldoDeuda(dd)) : 'saldada'}</button>`
        : m.tipo === 'gasto' ? '<button type="button" class="btn sm" data-mkdeuda="meDeben">🤝 Le presté esta plata a alguien</button>' : m.tipo === 'ingreso' ? '<button type="button" class="btn sm" data-mkdeuda="debo">🤝 Esta plata me la prestaron</button>' : ''; })() : ''}
      ${m?.notaId && get('notas', m.notaId) ? `<button type="button" class="btn sm" data-gonote="${esc(m.notaId)}">📝 Ver en la nota «${esc(get('notas', m.notaId).titulo || 'Sin título')}»</button>` : ''}`,
    foot: `${isNew ? '' : '<button class="btn danger" data-del aria-label="Eliminar">Eliminar</button>'}<button class="btn primary" data-save>${isNew ? 'Guardar' : 'Guardar cambios'}</button>`,
    onMount(el, api) {
      const montoI = $('#fMonto', el); moneyInput(montoI);
      let showAll = false;
      const renderCats = () => {
        const sug = !d.categoria && d.concepto ? suggestCat(d.concepto, d.tipo) : null;
        $('#sug', el).innerHTML = sug ? `Sugerida: <button type="button" class="chip" data-usesug style="min-height:32px">${catEmoji(sug)} ${esc(sug)}</button>` : '';
        $('[data-usesug]', el)?.addEventListener('click', () => { d.categoria = sug; renderCats(); });
        const freq = {}; store.data.movimientos.forEach((x) => { if (x.tipo === d.tipo && x.categoria) freq[x.categoria] = (freq[x.categoria] || 0) + 1; });
        const defIng = ['Salario', 'Ingreso Extra', 'Reembolso', 'Ahorro/Inversiones'];
        const sorted = store.ajustes.categorias.slice().sort((a, b) => (b.nombre === d.categoria) - (a.nombre === d.categoria) || (b.nombre === sug) - (a.nombre === sug)
          || (freq[b.nombre] || 0) - (freq[a.nombre] || 0) || (d.tipo === 'ingreso' ? defIng.includes(b.nombre) - defIng.includes(a.nombre) : 0));
        const shown = showAll ? sorted : sorted.slice(0, 8);
        $('#cats', el).innerHTML = shown.map((c) => `<button type="button" data-cat="${esc(c.nombre)}" aria-pressed="${d.categoria === c.nombre}"><span class="e">${c.emoji}</span>${esc(c.nombre).replace(/\//g, '/<wbr>')}</button>`).join('')
          + (showAll ? `<button type="button" data-editcats><span class="e">✏️</span>Editar / nueva</button>` : `<button type="button" data-more><span class="e">⋯</span>Ver todas (${sorted.length})</button>`);
        $$('[data-cat]', el).forEach((b) => b.onclick = () => { d.categoria = d.categoria === b.dataset.cat ? '' : b.dataset.cat; renderCats(); });
        $('[data-more]', el)?.addEventListener('click', () => { showAll = true; renderCats(); });
        $('[data-editcats]', el)?.addEventListener('click', () => categoriasSheet({ onDone: () => { if (d.categoria && !store.ajustes.categorias.some((c) => c.nombre === d.categoria)) d.categoria = ''; renderCats(); } }));
      };
      renderCats();
      $('#fConcepto', el).oninput = (e) => { d.concepto = e.target.value; if (!d.categoria) renderCats(); };
      $$('[data-tipo]', el).forEach((b) => b.onclick = () => {
        d.tipo = b.dataset.tipo; $$('[data-tipo]', el).forEach((x) => x.setAttribute('aria-pressed', x === b));
        $('#destField', el).hidden = d.tipo !== 'transferencia'; $('#catField', el).hidden = d.tipo === 'transferencia';
        $('#linkFields', el).hidden = d.tipo !== 'gasto'; $('#lblCuenta', el).textContent = d.tipo === 'transferencia' ? 'Desde' : 'Cuenta'; renderCats();
      });
      $('#catField', el).hidden = d.tipo === 'transferencia';
      $$('[data-cuenta]', el).forEach((b) => b.onclick = () => { d.cuenta = b.dataset.cuenta; $$('[data-cuenta]', el).forEach((x) => x.setAttribute('aria-pressed', x === b)); });
      $$('[data-dest]', el).forEach((b) => b.onclick = () => { d.destino = b.dataset.dest; $$('[data-dest]', el).forEach((x) => x.setAttribute('aria-pressed', x === b)); });
      $('[data-del]', el)?.addEventListener('click', () => { api.close(); deleteMov(m); });
      $('[data-godeuda]', el)?.addEventListener('click', (e) => { api.close(); setTimeout(() => deudaSheet(get('deudas', e.target.dataset.godeuda)), 50); });
      $('[data-mkdeuda]', el)?.addEventListener('click', (e) => { api.close(); setTimeout(() => deudaEdit(null, { tipo: e.target.dataset.mkdeuda, monto: m.monto, concepto: m.concepto, fecha: m.fecha, movId: m.id }), 50); });
      $('[data-gonote]', el)?.addEventListener('click', (e) => { api.close(); setTimeout(() => import('./agenda.js').then((a) => a.notaSheet(get('notas', e.target.dataset.gonote))), 50); });
      $('[data-save]', el).onclick = () => {
        const monto = parseMonto(montoI.value);
        if (!monto || monto <= 0) { montoI.focus(); montoI.setCustomValidity('x'); toast('Escribe el valor del movimiento'); return; }
        if (d.tipo === 'transferencia' && (!d.destino || d.destino === d.cuenta)) { toast('Elige la cuenta de destino (distinta a la de origen)'); return; }
        const fecha = fromInputs($('#fFecha', el).value, $('#fHora', el).value) || Date.now();
        const fijoId = d.tipo === 'gasto' ? $('#fFijo', el)?.value || '' : '';
        const anualId = d.tipo === 'gasto' ? $('#fAnual', el)?.value || '' : '';
        const rec = { tipo: d.tipo, monto, concepto: d.concepto.trim(), categoria: d.tipo === 'transferencia' ? '' : d.categoria || '', cuenta: d.cuenta, fecha,
          destino: d.tipo === 'transferencia' ? d.destino : DEL, fijoId: fijoId || DEL, anualId: anualId || DEL, revisar: DEL };
        if (!rec.concepto && fijoId) rec.concepto = 'Pago ' + get('fijos', fijoId).nombre;
        if (!rec.concepto && anualId) rec.concepto = 'Pago ' + get('anuales', anualId).nombre;
        if (!rec.categoria && d.tipo !== 'transferencia') rec.categoria = (fijoId && get('fijos', fijoId)?.categoria) || (anualId && get('anuales', anualId)?.categoria) || suggestCat(rec.concepto, d.tipo) || 'Otros';
        if (isNew) { const nid = add('movimientos', { ...Object.fromEntries(Object.entries(rec).filter(([, v]) => v !== DEL)), fuente: 'manual', ...(opts.notaId ? { notaId: opts.notaId } : {}) }); opts.onSaved?.(nid); }
        else update('movimientos', m.id, rec);
        if (fijoId) { const f = get('fijos', fijoId); update('fijos', fijoId, { estados: { ...(f.estados || {}), [ym(fecha)]: 'pagado' } }); }
        if (anualId) update('anuales', anualId, { estado: 'pagado', fechaPago: fecha, valorPagado: monto });
        api.close();
        toast(isNew ? `${d.tipo === 'ingreso' ? 'Ingreso' : d.tipo === 'gasto' ? 'Gasto' : 'Transferencia'} de ${money(monto)} guardado` : 'Cambios guardados');
      };
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'search') { e.preventDefault(); $('[data-save]', el).click(); } });
    }
  });
  return s;
}
function deleteMov(m) {
  const { id, ...data } = m;
  remove('movimientos', id);
  toast('Movimiento eliminado', { action: 'Deshacer', onAction: () => set('movimientos', id, data, false) });
}

// ====================== Revisión rápida (correos de Bancolombia) ======================
export function reviewFlow() {
  const queue = () => store.data.movimientos.filter((m) => m.revisar).sort((a, b) => b.fecha - a.fecha);
  let done = 0, off;
  const s = openSheet({
    title: 'Revisar movimientos', body: '<div id="rv"></div>',
    onMount(el, api) {
      const render = () => {
        const q = queue(); const m = q[0];
        if (!m) { $('#rv', el).innerHTML = emptyState('✅', '¡Todo al día!', done ? `Categorizaste ${done} movimiento${done > 1 ? 's' : ''}.` : 'No hay movimientos por revisar.', '<button class="btn primary" data-close>Listo</button>'); return; }
        const sug = suggestCat(m.concepto, m.tipo);
        const cats = store.ajustes.categorias.slice().sort((a, b) => (b.nombre === sug) - (a.nombre === sug));
        $('#rv', el).innerHTML = `
          <p class="small muted" style="margin:0 0 8px">${q.length} pendiente${q.length > 1 ? 's' : ''}</p>
          <div class="card flat" style="text-align:center;margin-bottom:14px">
            <div class="kpi"><div class="val num ${m.tipo === 'ingreso' ? 'pos' : ''}" style="font-size:2rem">${m.tipo === 'ingreso' ? '+' : '−'} ${moneyHTML(m.monto)}</div></div>
            <div style="font-weight:700;margin-top:4px">${esc(m.concepto)}</div>
            <div class="small muted">${relDay(m.fecha)}, ${fmtTime(m.fecha)} · ${esc(m.cuenta)} · ${m.tipo === 'ingreso' ? 'Ingreso' : 'Gasto'}</div>
          </div>
          <span class="lbl-t">¿Qué categoría es?${sug ? ` <span class="faint">(sugerida primero)</span>` : ''}</span>
          <div class="cat-grid" style="margin:8px 0 14px">${cats.map((c) => `<button type="button" data-cat="${esc(c.nombre)}" ${c.nombre === sug ? 'aria-pressed="true"' : ''}><span class="e">${c.emoji}</span>${esc(c.nombre).replace(/\//g, '/<wbr>')}</button>`).join('')}</div>
          <div class="btn-row"><button class="btn sm" data-tr>⇄ Fue entre mis cuentas</button><button class="btn sm" data-edit>Editar</button><button class="btn sm danger" data-rm>Eliminar</button></div>`;
        $$('[data-cat]', el).forEach((b) => b.onclick = () => { update('movimientos', m.id, { categoria: b.dataset.cat, revisar: DEL }); done++; render(); });
        $('[data-edit]', el).onclick = () => { api.close(); movSheet(m); };
        $('[data-rm]', el).onclick = () => { deleteMov(m); setTimeout(render, 0); };
        $('[data-tr]', el).onclick = () => {
          const otras = store.ajustes.cuentas.filter((c) => c.nombre !== m.cuenta);
          $('#rv', el).insertAdjacentHTML('beforeend', `<div class="field" style="margin-top:14px"><span class="lbl-t">${m.tipo === 'gasto' ? '¿A cuál cuenta tuya fue?' : '¿De cuál cuenta tuya vino?'}</span>
            <div class="chips">${otras.map((c) => `<button class="chip" data-to="${esc(c.nombre)}">${c.emoji} ${esc(c.nombre)}</button>`).join('')}</div></div>`);
          $$('[data-to]', el).forEach((b) => b.onclick = () => {
            const other = b.dataset.to;
            update('movimientos', m.id, { tipo: 'transferencia', categoria: '', revisar: DEL, cuenta: m.tipo === 'gasto' ? m.cuenta : other, destino: m.tipo === 'gasto' ? other : m.cuenta });
            done++; render();
          });
        };
      };
      render();
      off = store.on((c) => c === 'movimientos' && !el.querySelector('[data-to]') && render());
    },
    onClose() { off?.(); }
  });
  return s;
}

// ====================== Vista: Gastos fijos ======================
function fijoRow(f, e, months = '') {
  return `<button class="row st-${e.st}" data-fijo="${esc(f.id)}"><span class="stbar"></span>
    <span class="avatar">${catEmoji(f.categoria)}</span>
    <span class="grow"><span class="title">${esc(f.nombre)}</span><span class="sub">${esc(f.cuenta || '')} · día ${f.dia}</span>${months}</span>
    <span style="text-align:right"><span class="amt num">${money(f.valor)}</span><br><span class="tag ${{ pagado: 'ok', vencido: 'bad', pronto: 'warn', pendiente: '', omitido: 'off' }[e.st]}">${e.label}</span></span></button>`;
}
function bindFijoRows(root) { $$('[data-fijo]', root).forEach((b) => b.onclick = () => fijoSheet(get('fijos', b.dataset.fijo))); }

export function viewFijos(main) {
  const Y = new Date().getFullYear();
  const m = startOfMonth();
  const fijos = store.data.fijos.filter((f) => f.activo !== false).map((f) => ({ f, e: fijoEstado(f, ui.month) }));
  const order = { vencido: 0, pronto: 1, pendiente: 2, pagado: 3, omitido: 4 };
  fijos.sort((a, b) => order[a.e.st] - order[b.e.st] || a.f.dia - b.f.dia);
  const totalM = fijos.filter((x) => x.e.st !== 'omitido').reduce((a, x) => a + (+x.f.valor || 0), 0), pagadoM = fijos.filter((x) => x.e.st === 'pagado').reduce((a, x) => a + (+x.f.valor || 0), 0);
  const anuales = store.data.anuales.map((a) => ({ a, e: anualEstado(a) })).sort((x, y) => order[x.e.st] - order[y.e.st] || x.a.vence - y.a.vence);
  const totalA = anuales.reduce((s, x) => s + (+x.a.valor || 0), 0), pagadoA = anuales.filter((x) => x.e.st === 'pagado').reduce((s, x) => s + (+x.a.valor || 0), 0);
  const tab = ui.tabFijos;
  main.innerHTML = `
  <div class="page-head"><div><h1>Gastos fijos</h1><p>Tus facturas de cada mes y pagos de una vez al año.</p></div></div>
  <div class="seg" style="max-width:420px;margin-bottom:14px"><button data-tab="mensuales" aria-pressed="${tab === 'mensuales'}">📅 Mensuales</button><button data-tab="anuales" aria-pressed="${tab === 'anuales'}">📆 Anuales</button></div>
  ${tab === 'mensuales' ? `
    <div class="page-head" style="margin:0 0 10px">${monthNav('mn')}</div>
    <div class="card" style="margin-bottom:12px"><div style="display:flex;justify-content:space-between"><span class="muted">Pagado</span><strong class="num">${money(pagadoM)} de ${money(totalM)}</strong></div>
      <div class="bar"><i style="width:${totalM ? (pagadoM / totalM) * 100 : 0}%;background:var(--ok)"></i></div>
      <p class="small muted" style="margin:8px 0 0">${fijos.filter((x) => !['pagado', 'omitido'].includes(x.e.st)).length} pendientes${fijos.some((x) => x.e.st === 'omitido') ? ` · ${fijos.filter((x) => x.e.st === 'omitido').length} no se pagan este mes` : ''}<br>🟥 vencido · 🟧 vence en ≤ 5 días · 🟩 pagado · ⬜ no se paga</p></div>
    ${fijos.length ? `<div class="list">${fijos.map(({ f, e }) => fijoRow(f, e, `<span class="months" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => {
      const k = `${Y}-${String(i + 1).padStart(2, '0')}`; const mm = new Date(Y, i, 1).getTime();
      return `<i class="${f.estados?.[k] === 'pagado' ? 'p' : f.estados?.[k] === 'omitido' ? 'o' : mm < m && (!f.desde || k >= f.desde) ? 'v' : ''} ${mm === m ? 'c' : ''}"></i>`; }).join('')}</span>`)).join('')}</div>
      <p class="small faint" style="margin:6px 2px 0">La barrita muestra enero → diciembre de ${Y}: verde pagado, rojo sin pagar, gris no se pagó ese mes.</p>`
      : emptyState('📅', 'Sin gastos fijos', 'Agrega tus facturas recurrentes (arriendo, servicios, suscripciones) y te avisaremos antes de que venzan.')}
  ` : `
    <div class="card" style="margin-bottom:12px"><div style="display:flex;justify-content:space-between"><span class="muted">Pagado en el año</span><strong class="num">${money(pagadoA)} de ${money(totalA)}</strong></div>
      <div class="bar"><i style="width:${totalA ? (pagadoA / totalA) * 100 : 0}%;background:var(--ok)"></i></div>
      <p class="small muted" style="margin:8px 0 0">Debes apartar <strong class="num">${money(ceil100(totalA / 12))}</strong> al mes para cubrirlos.</p></div>
    ${anuales.length ? `<div class="list">${anuales.map(({ a, e }) => `<button class="row st-${e.st}" data-anual="${esc(a.id)}"><span class="stbar"></span><span class="avatar">${catEmoji(a.categoria)}</span>
      <span class="grow"><span class="title">${esc(a.nombre)}</span><span class="sub">Vence ${fmtDate(a.vence, { day: 'numeric', month: 'short', year: 'numeric' })}${a.fechaPago ? ' · pagado ' + fmtDate(a.fechaPago) : ''}</span></span>
      <span style="text-align:right"><span class="amt num">${money(a.valorPagado || a.valor)}</span><br><span class="tag ${{ pagado: 'ok', vencido: 'bad', pronto: 'warn', pendiente: '', omitido: 'off' }[e.st]}">${e.label}</span></span></button>`).join('')}</div>`
      : emptyState('📆', 'Sin gastos anuales', 'SOAT, impuestos, suscripciones anuales… agrégalos para no olvidarlos.')}
  `}
  <div style="margin-top:14px"><button class="btn block" id="addFijo">+ Agregar gasto ${tab === 'mensuales' ? 'mensual' : 'anual'}</button></div>`;
  $$('[data-tab]', main).forEach((b) => b.onclick = () => { ui.tabFijos = b.dataset.tab; viewFijos(main); });
  bindMonthNav(main, () => viewFijos(main));
  bindFijoRows(main);
  $$('[data-anual]', main).forEach((b) => b.onclick = () => anualSheet(get('anuales', b.dataset.anual)));
  $('#addFijo', main).onclick = () => (tab === 'mensuales' ? fijoEdit() : anualEdit());
}

function catSelect(id, val) {
  return `<select class="input" id="${id}">${store.ajustes.categorias.map((c) => `<option ${c.nombre === val ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select>`;
}
function cuentaSelect(id, val) {
  return `<select class="input" id="${id}">${store.ajustes.cuentas.map((c) => `<option ${c.nombre === val ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select>`;
}

function fijoSheet(f) {
  const e = fijoEstado(f, ui.month);
  const key = ym(ui.month);
  openSheet({
    title: esc(f.nombre),
    body: `<div class="card flat" style="margin-bottom:12px"><div class="kpi"><div class="lbl">${monthName(ui.month)}</div><div class="val num">${moneyHTML(f.valor)}</div></div>
      <span class="tag ${{ pagado: 'ok', vencido: 'bad', pronto: 'warn', pendiente: '', omitido: 'off' }[e.st]}">${e.label}</span> <span class="small muted">· ${esc(f.categoria)} · ${esc(f.cuenta)} · día ${f.dia}</span></div>
      ${e.st === 'pagado' ? '<p class="muted small">Ya está marcado como pagado este mes.</p>'
        : e.st === 'omitido' ? '<p class="muted small">Este mes no lo pagas: no cuenta como deuda ni se resta de lo que tienes para gastar.</p>'
        : `<p class="muted small" style="margin-bottom:4px"><strong>Pagar</strong> registra el gasto y lo marca en verde.<br><strong>No pagar este mes</strong> lo deja en gris: no sale vencido ni se descuenta de tu plan.</p>
           <button class="btn sm ghost" data-mark style="padding-left:0">✓ Ya lo pagué (marcar sin registrar el gasto)</button>`}`,
    foot: e.st === 'pagado' || e.st === 'omitido'
      ? `<button class="btn" data-edit>Editar</button><button class="btn" data-unpay>Volver a pendiente</button>${e.st === 'omitido' ? '<button class="btn primary" data-pay>Pagar</button>' : ''}`
      : `<button class="btn" data-edit aria-label="Editar">✏️</button><button class="btn" data-skip>No pagar este mes</button><button class="btn primary" data-pay>Pagar</button>`,
    onMount(el, api) {
      $('[data-edit]', el).onclick = () => { api.close(); fijoEdit(f); };
      $('[data-pay]', el)?.addEventListener('click', () => { api.close(); movSheet(null, { tipo: 'gasto', monto: f.valor, concepto: 'Pago ' + f.nombre, categoria: f.categoria, cuenta: f.cuenta, fijoId: f.id, fecha: ui.month === startOfMonth() ? Date.now() : (e.due || ui.month) }); });
      $('[data-mark]', el)?.addEventListener('click', () => { update('fijos', f.id, { estados: { ...(f.estados || {}), [key]: 'pagado' } }); api.close(); toast(`${f.nombre} marcado como pagado`); });
      $('[data-unpay]', el)?.addEventListener('click', () => { const est = { ...(f.estados || {}) }; delete est[key]; update('fijos', f.id, { estados: est }); api.close(); toast('Marcado como pendiente'); });
      $('[data-skip]', el)?.addEventListener('click', () => {
        const prevEst = { ...(f.estados || {}) };
        update('fijos', f.id, { estados: { ...prevEst, [key]: 'omitido' } }); api.close();
        toast(`${f.nombre}: no se paga en ${monthName(ui.month).split(' de ')[0]}`, { action: 'Deshacer', onAction: () => update('fijos', f.id, { estados: prevEst }) });
      });
    }
  });
}
function fijoEdit(f) {
  const isNew = !f; f = f || { nombre: '', valor: '', dia: 5, categoria: 'Suscripciones', cuenta: store.ajustes.cuentas[0]?.nombre };
  openSheet({
    title: isNew ? 'Nuevo gasto mensual' : 'Editar gasto mensual',
    body: `<div class="field"><label for="n">Nombre</label><input class="input" id="n" value="${esc(f.nombre)}" placeholder="Ej: Internet, Arriendo" ${isNew ? 'autofocus' : ''}></div>
      <div class="two"><div class="field"><label for="v">Valor esperado</label><input class="input num" id="v" inputmode="decimal" value="${f.valor || ''}"></div>
      <div class="field"><label for="d">Día de pago</label><input class="input" id="d" type="number" min="1" max="31" inputmode="numeric" value="${f.dia}"></div></div>
      <div class="two"><div class="field"><label for="c">Categoría</label>${catSelect('c', f.categoria)}</div><div class="field"><label for="cu">Cuenta</label>${cuentaSelect('cu', f.cuenta)}</div></div>`,
    foot: `${isNew ? '' : '<button class="btn danger" data-del>Eliminar</button>'}<button class="btn primary" data-save>Guardar</button>`,
    onMount(el, api) {
      moneyInput($('#v', el));
      $('[data-save]', el).onclick = () => {
        const rec = { nombre: $('#n', el).value.trim(), valor: parseMonto($('#v', el).value), dia: Math.min(31, Math.max(1, +$('#d', el).value || 1)), categoria: $('#c', el).value, cuenta: $('#cu', el).value };
        if (!rec.nombre) return toast('Escribe un nombre');
        if (isNew) add('fijos', { ...rec, estados: {}, desde: ym() }); else update('fijos', f.id, rec);
        api.close(); toast('Gasto mensual guardado');
      };
      $('[data-del]', el)?.addEventListener('click', async () => {
        api.close(); const { id, ...data } = f; remove('fijos', id);
        toast(`${f.nombre} eliminado`, { action: 'Deshacer', onAction: () => set('fijos', id, data, false) });
      });
    }
  });
}
function anualSheet(a) {
  const e = anualEstado(a);
  openSheet({
    title: esc(a.nombre),
    body: `<div class="card flat" style="margin-bottom:12px"><div class="kpi"><div class="lbl">Vence ${fmtDate(a.vence, { day: 'numeric', month: 'long', year: 'numeric' })}</div><div class="val num">${money(a.valorPagado || a.valor)}</div></div>
      <span class="tag ${{ pagado: 'ok', vencido: 'bad', pronto: 'warn', pendiente: '', omitido: 'off' }[e.st]}">${e.label}</span></div>
      ${e.st === 'pagado' ? '<p class="small muted">¿Ya pasó el año? Renuévalo para que vuelva a quedar pendiente con la fecha del próximo año.</p>' : ''}`,
    foot: e.st === 'pagado' ? `<button class="btn" data-edit>Editar</button><button class="btn primary" data-renew>Renovar ${new Date(a.vence).getFullYear() + 1}</button>`
      : `<button class="btn" data-edit>Editar</button><button class="btn primary" data-pay>Pagar</button>`,
    onMount(el, api) {
      $('[data-edit]', el).onclick = () => { api.close(); anualEdit(a); };
      $('[data-pay]', el)?.addEventListener('click', () => { api.close(); movSheet(null, { tipo: 'gasto', monto: a.valor, concepto: 'Pago ' + a.nombre, categoria: a.categoria, cuenta: a.cuenta, anualId: a.id }); });
      $('[data-renew]', el)?.addEventListener('click', () => {
        const d = new Date(a.vence); d.setFullYear(d.getFullYear() + 1);
        update('anuales', a.id, { estado: 'pendiente', vence: d.getTime(), fechaPago: DEL, valorPagado: DEL }); api.close(); toast(`Renovado para ${fmtDate(d.getTime(), { month: 'long', year: 'numeric' })}`);
      });
    }
  });
}
function anualEdit(a) {
  const isNew = !a; a = a || { nombre: '', valor: '', vence: Date.now() + 30 * DAY, categoria: 'Vehiculo', cuenta: store.ajustes.cuentas[0]?.nombre };
  openSheet({
    title: isNew ? 'Nuevo gasto anual' : 'Editar gasto anual',
    body: `<div class="field"><label for="n">Nombre</label><input class="input" id="n" value="${esc(a.nombre)}" placeholder="Ej: SOAT, Impuesto vehicular" ${isNew ? 'autofocus' : ''}></div>
      <div class="two"><div class="field"><label for="v">Valor</label><input class="input num" id="v" inputmode="decimal" value="${a.valor || ''}"></div>
      <div class="field"><label for="d">Vence</label><input class="input" id="d" type="date" value="${toDateInput(a.vence)}"></div></div>
      <div class="two"><div class="field"><label for="c">Categoría</label>${catSelect('c', a.categoria)}</div><div class="field"><label for="cu">Cuenta</label>${cuentaSelect('cu', a.cuenta)}</div></div>`,
    foot: `${isNew ? '' : '<button class="btn danger" data-del>Eliminar</button>'}<button class="btn primary" data-save>Guardar</button>`,
    onMount(el, api) {
      moneyInput($('#v', el));
      $('[data-save]', el).onclick = () => {
        const rec = { nombre: $('#n', el).value.trim(), valor: parseMonto($('#v', el).value), vence: fromInputs($('#d', el).value, '09:00'), categoria: $('#c', el).value, cuenta: $('#cu', el).value };
        if (!rec.nombre || !rec.vence) return toast('Completa nombre y fecha');
        if (isNew) add('anuales', { ...rec, estado: 'pendiente' }); else update('anuales', a.id, rec);
        api.close(); toast('Gasto anual guardado');
      };
      $('[data-del]', el)?.addEventListener('click', () => {
        api.close(); const { id, ...data } = a; remove('anuales', id);
        toast(`${a.nombre} eliminado`, { action: 'Deshacer', onAction: () => set('anuales', id, data, false) });
      });
    }
  });
}

// ====================== Vista: Cuentas ======================
export function viewCuentas(main) {
  const cs = store.ajustes.cuentas.map((c) => ({ c, s: saldoCuenta(c) }));
  const total = cs.reduce((a, x) => a + x.s, 0);
  main.innerHTML = `
  <div class="page-head"><div><h1>Cuentas</h1><p>Saldo calculado con tus movimientos.</p></div></div>
  <div class="card hero kpi" style="margin-bottom:12px"><div class="lbl muted">Total en todas las cuentas</div><div class="val num">${moneyHTML(total)}</div></div>
  <div class="list">${cs.map(({ c, s }) => `<button class="row" data-cta="${esc(c.id)}"><span class="avatar">${c.emoji}</span>
    <span class="grow"><span class="title">${esc(c.nombre)}</span><span class="sub">${c.corte ? 'Ajustado el ' + fmtDate(c.corte, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Saldo inicial ' + money(c.saldoBase)}</span></span>
    <span class="amt num ${s < 0 ? 'neg' : ''}">${money(s)}</span></button>`).join('')}</div>
  <p class="small muted" style="margin-top:12px">💡 Si un saldo no coincide con tu banco, toca la cuenta y usa <strong>Ajustar al saldo real</strong>. Desde ese momento se calcula con tus nuevos movimientos.</p>
  <div style="margin-top:12px"><button class="btn block" id="addCta">+ Agregar cuenta</button></div>`;
  $$('[data-cta]', main).forEach((b) => b.onclick = () => cuentaSheet(store.ajustes.cuentas.find((c) => c.id === b.dataset.cta)));
  $('#addCta', main).onclick = () => cuentaSheet(null);
}
function cuentaSheet(c) {
  const isNew = !c; const saldo = c ? saldoCuenta(c) : 0;
  c = c || { id: 'c' + Date.now().toString(36), nombre: '', emoji: '🏦', saldoBase: 0, corte: 0 };
  let emoji = c.emoji || '🏦';
  openSheet({
    title: isNew ? 'Nueva cuenta' : 'Editar cuenta',
    body: `<div class="two" style="grid-template-columns:72px 1fr;align-items:end"><div class="field"><span class="lbl-t">Ícono</span><button type="button" class="avatar emo-btn big" id="e" aria-label="Cambiar ícono">${emoji}</button></div>
      <div class="field"><label for="n">Nombre</label><input class="input" id="n" value="${esc(c.nombre)}" ${isNew ? 'autofocus' : ''}></div></div>
      ${isNew ? '' : `<p class="hint" style="margin:-6px 0 12px">Si cambias el nombre, se actualiza en ${usosCuenta(c.nombre)} registros.${c.nombre === 'Bancolombia' ? ' Recuerda cambiar también <code>CUENTA_BANCO</code> en el Apps Script.' : ''}</p>`}
      <div class="field"><label for="s">${isNew ? 'Saldo actual' : 'Saldo real hoy (si no coincide con tu banco, corrígelo aquí)'}</label><input class="input num" id="s" inputmode="decimal" value="${saldo.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}"></div>`,
    foot: `${isNew || store.ajustes.cuentas.length < 2 ? '' : '<button class="btn danger" data-del>Eliminar</button>'}<button class="btn primary" data-save>Guardar</button>`,
    onMount(el, api) {
      moneyInput($('#s', el));
      $('#e', el).onclick = async () => { const e = await pickEmoji(emoji); if (e) { emoji = e; $('#e', el).textContent = e; } };
      $('[data-save]', el).onclick = async () => {
        const nombre = $('#n', el).value.trim(); if (!nombre) return toast('Escribe un nombre');
        if (store.ajustes.cuentas.some((x) => x.id !== c.id && x.nombre.toLowerCase() === nombre.toLowerCase())) return toast('Ya tienes una cuenta con ese nombre');
        const nuevo = parseMonto($('#s', el).value);
        const changed = isNew || Math.round(nuevo * 100) !== Math.round(saldo * 100);
        const renamed = !isNew && nombre !== c.nombre;
        if (renamed) await reemplazarCuenta(c.nombre, nombre);
        const rec = { ...c, nombre, emoji, ...(changed ? { saldoBase: nuevo, corte: Date.now() } : {}) };
        const cuentas = isNew ? [...store.ajustes.cuentas, rec] : store.ajustes.cuentas.map((x) => (x.id === c.id ? rec : x));
        saveAjustes({ cuentas }); api.close();
        toast(renamed ? `Cuenta renombrada a ${nombre} en todos tus registros` : changed && !isNew ? `Saldo de ${nombre} ajustado a ${money(nuevo)}` : 'Cuenta guardada');
      };
      $('[data-del]', el)?.addEventListener('click', () => {
        const n = usosCuenta(c.nombre); const otras = store.ajustes.cuentas.filter((x) => x.id !== c.id);
        api.close();
        setTimeout(() => openSheet({
          title: `¿Eliminar ${esc(c.nombre)}?`,
          body: n ? `<p class="muted" style="margin-top:0">Tiene ${n} registros. ¿Qué hacemos con ellos?</p>
              <label class="check"><input type="radio" name="dc" value="mover" checked> Pasarlos a <select class="input" id="dst" style="width:auto;min-height:40px">${otras.map((x) => `<option>${esc(x.nombre)}</option>`).join('')}</select></label>
              <label class="check"><input type="radio" name="dc" value="dejar"> Dejarlos como están (la cuenta ya no se mostrará)</label>`
            : '<p class="muted" style="margin-top:0">No tiene registros.</p>',
          foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-go>Eliminar cuenta</button>`,
          onMount(el2, api2) {
            $('[data-go]', el2).onclick = async () => {
              if (n && $('input[name="dc"]:checked', el2).value === 'mover') await reemplazarCuenta(c.nombre, $('#dst', el2).value);
              saveAjustes({ cuentas: otras }); api2.close(); toast(`Cuenta ${c.nombre} eliminada`);
            };
          }
        }), 50);
      });
    }
  });
}
