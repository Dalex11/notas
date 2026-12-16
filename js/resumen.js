// Nuevo Resumen de Finanzas: "Tienes en tus cuentas" + "¿Cómo voy este mes?" + próximos pagos.
// Basado en la especificación del agente de finanzas (finanzas-spec/RESUMEN.md).
import { store, saveAjustes } from './store.js';
import { esc, money, moneyHTML, openSheet, toast, parseMonto, moneyInput, startOfMonth, startOfDay, addMonths, monthName, fmtDate, DAY, $, $$ } from './ui.js';
import { cuentas, deTipo, tipoCuenta, saldoEn, saldoCuenta, totalesCuentas, sinSaldoInicial, bolsillosDe, pagoTarjeta, deudaTarjeta, cuotasFuturas, abrirCuenta } from './cuentas.js';
import { totales as totalesDeudas, saldo as saldoDeuda, deudaSheet } from './deudas.js';

const norm = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2).slice(0, 3).join(' ');
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const isVariable = (m) => m.tipo === 'gasto' && !m.fijoId && !m.anualId && m.categoria !== 'Ahorro/Inversiones' && !m.revisar;
const dateDia = (mes, d) => { const x = new Date(mes); const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); return new Date(x.getFullYear(), x.getMonth(), Math.min(d, last), 12).getTime(); };

// ====================== Ingresos esperados (sueldos) ======================
export const ingresosFijos = () => store.ajustes.ingresosFijos || [];
/** Sugiere sueldos a partir de los ingresos "Salario" de los últimos 3 meses */
export function sugerirIngresos() {
  const desde = addMonths(startOfMonth(), -3), hasta = startOfMonth();
  const grupos = {};
  store.data.movimientos.filter((m) => m.tipo === 'ingreso' && m.fecha >= desde && m.fecha < hasta && (m.categoria === 'Salario' || /sueldo|n[oó]mina|salario|pago/i.test(m.concepto)))
    .forEach((m) => { const k = norm(m.concepto) || 'salario'; (grupos[k] ||= []).push(m); });
  return Object.values(grupos).filter((ms) => new Set(ms.map((m) => new Date(m.fecha).getMonth())).size >= 2)
    .map((ms, i) => ({ id: 'if' + Date.now().toString(36) + i, nombre: ms[0].concepto, valor: median(ms.map((m) => m.monto)), dia: median(ms.map((m) => new Date(m.fecha).getDate())), cuenta: ms[0].cuenta }));
}
/** ¿Qué ingresos esperados ya llegaron este mes? (empareja por valor ±15 % y fecha −7/+10 días) */
export function estadoIngresos(mes) {
  const fin = addMonths(mes, 1); const usados = new Set();
  const ingresos = store.data.movimientos.filter((m) => m.tipo === 'ingreso' && m.fecha >= mes && m.fecha < fin);
  return ingresosFijos().map((i) => {
    const due = dateDia(mes, i.dia);
    const m = ingresos.find((x) => !usados.has(x.id) && (x.ingresoId === i.id || (x.monto >= 0.85 * i.valor && x.monto <= 1.15 * i.valor && x.fecha >= due - 7 * DAY && x.fecha <= due + 10 * DAY)));
    if (m) usados.add(m.id);
    const atraso = !m ? Math.floor((startOfDay() - startOfDay(due)) / DAY) : 0;
    return { ...i, due, recibido: !!m, mov: m, atrasado: !m && atraso > 0, diasAtraso: atraso, descartado: !m && atraso > 10 };
  });
}

// ====================== Compromisos del mes ======================
export function compromisos(mes) {
  const hoy = startOfDay(), fin = addMonths(mes, 1); const items = [], omitidos = [], pagados = [];
  const key = new Date(mes).toISOString().slice(0, 7);
  for (const f of store.data.fijos.filter((x) => x.activo !== false)) {
    const est = f.estados?.[key]; const last = new Date(new Date(mes).getFullYear(), new Date(mes).getMonth() + 1, 0).getDate();
    const due = new Date(new Date(mes).getFullYear(), new Date(mes).getMonth(), Math.min(f.dia || 1, last)).getTime();
    const it = { tipo: 'fijo', ref: f, nombre: f.nombre, valor: +f.valor || 0, due, sub: `${f.cuenta || ''} · día ${f.dia}` };
    if (est === 'pagado') pagados.push(it); else if (est === 'omitido') omitidos.push(it); else items.push({ ...it, vencido: due < hoy });
  }
  for (const a of store.data.anuales.filter((x) => x.estado !== 'pagado' && x.vence < fin)) items.push({ tipo: 'anual', ref: a, nombre: a.nombre, valor: +a.valor || 0, due: a.vence, vencido: a.vence < hoy, sub: 'Gasto anual' });
  for (const c of deTipo('credito')) {
    const p = pagoTarjeta(c); if (!p || p.pendiente <= 0 || p.limite >= fin) continue;
    items.push({ tipo: 'tarjeta', ref: c, nombre: 'Pago ' + c.nombre, valor: p.pendiente, due: p.limite, vencido: p.vencido, sub: `Tarjeta · límite ${fmtDate(p.limite)}${p.aprox ? ' · aprox.' : ''}` });
  }
  for (const d of store.data.deudas.filter((x) => x.tipo === 'debo' && x.vence && x.vence < fin && saldoDeuda(x) > 0)) items.push({ tipo: 'deuda', ref: d, nombre: 'Pagarle a ' + d.persona, valor: saldoDeuda(d), due: d.vence, vencido: d.vence < hoy, sub: d.concepto || 'Deuda' });
  items.sort((a, b) => (b.vencido - a.vencido) || a.due - b.due);
  return { items, omitidos, pagados, porPagar: items.reduce((a, x) => a + x.valor, 0) };
}

/** Promedio diario de gasto del día a día en los 90 días antes del mes (null si hay poca historia) */
function promDiario(mes) {
  const desde = mes - 90 * DAY; const vs = store.data.movimientos.filter((m) => isVariable(m) && m.fecha >= desde && m.fecha < mes);
  if (!vs.length) return null;
  const primero = Math.min(...vs.map((m) => m.fecha)); const dias = Math.max(1, Math.round((mes - Math.max(desde, primero)) / DAY));
  return dias < 30 ? null : vs.reduce((a, m) => a + m.monto, 0) / dias;
}

/** Calcula el estado "¿Cómo voy este mes?" */
export function comoVoy(mes = startOfMonth()) {
  const tot = totalesCuentas(); const libre = tot.libre;
  const ing = estadoIngresos(mes); const pend = ing.filter((i) => !i.recibido && !i.descartado);
  const porRecibir = pend.reduce((a, i) => a + i.valor, 0);
  const { items, omitidos, pagados, porPagar } = compromisos(mes);
  const hoy = new Date(); const diasMes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
  const prom = promDiario(mes); const diasRestantes = diasMes - hoy.getDate();
  const quedaSin = libre + porRecibir - porPagar; const quedaEst = quedaSin - (prom ? prom * diasRestantes : 0);
  // Línea de tiempo: ¿algún pago vence antes de que llegue la plata?
  const ev = [...items.map((x) => ({ due: x.vencido ? startOfDay() : x.due, v: -x.valor, x })), ...pend.map((i) => ({ due: i.due < Date.now() ? Date.now() + 3 * DAY : i.due, v: i.valor, ingreso: i }))]
    .sort((a, b) => a.due - b.due || b.v - a.v);
  let acc = libre, falt = null; for (const e of ev) { acc += e.v; if (acc < 0 && !falt && e.x) falt = { fecha: e.due, monto: -acc, pago: e.x }; }
  const colchon = Math.round(Math.max(200000, 0.1 * porPagar) / 1000) * 1000;
  const sinDatos = sinSaldoInicial().length === deTipo('banco', 'efectivo').length || (!items.length && !ingresosFijos().length);
  const prox = pend.slice().sort((a, b) => a.due - b.due)[0];
  let est;
  if (sinDatos) est = { k: 'neutro', t: 'Aún no hay suficiente información', d: 'Corrige el saldo de tus cuentas y agrega tus sueldos y gastos fijos para saber si te alcanza.', chip: '' };
  else if (quedaSin < 0 && ingresosFijos().length) est = { k: 'bad', t: 'No te alcanza este mes', d: `Aun con lo que te falta recibir, te faltan <strong>${money(-quedaSin)}</strong> para cubrir lo pendiente.`, chip: 'No te alcanza' };
  else if (quedaSin < 0) est = { k: 'amber', t: 'Te falta para cubrir lo pendiente', d: `Te faltan <strong>${money(-quedaSin)}</strong>. Si esperas un sueldo, agrégalo para saber si te alcanza.`, chip: 'Revisa' };
  else if (falt) est = { k: 'amber', t: 'Ojo con las fechas', d: `El ${fmtDate(falt.fecha)} te faltarían <strong>${money(falt.monto)}</strong> para pagar ${esc(falt.pago.nombre)}${prox ? `. ${esc(prox.nombre)} llega el día ${prox.dia}` : ''}.`, chip: 'Ojo con las fechas' };
  else if (quedaEst < 0 || quedaSin < colchon) est = { k: 'amber', t: 'Vas justo', d: `Cubres lo pendiente, pero a tu ritmo de gasto te quedarían ≈ <strong>${money(quedaEst)}</strong> a fin de mes.`, chip: 'Vas justo' };
  else est = { k: 'ok', t: 'Vas bien ✓', d: `Cubres todo lo que falta pagar.${prom ? ` Te quedarían ≈ <strong>${money(quedaEst)}</strong> a fin de mes.` : ''}`, chip: 'Vas bien' };
  return { tot, libre, ing, pend, porRecibir, items, omitidos, pagados, porPagar, quedaSin, quedaEst, prom, est, prox };
}

// ====================== HTML ======================
const diasA = (t) => Math.round((startOfDay(t) - startOfDay()) / DAY);
const etiquetaPago = (x) => { const d = diasA(x.due); return x.vencido ? `<span class="tag bad">⚠ Vencido hace ${-d} d</span>` : d <= 5 ? `<span class="tag amber">${d === 0 ? 'Vence hoy' : `Vence en ${d} d`}</span>` : `<span class="tag">${fmtDate(x.due)}</span>`; };
const icoPago = { fijo: '📅', anual: '📆', tarjeta: '💳', deuda: '🤝' };

export function heroHTML(mes) {
  const isNow = mes === startOfMonth(); const fin = addMonths(mes, 1);
  const T = isNow ? Infinity : fin; const t = totalesCuentas(T);
  const inicio = totalesCuentas(mes).total; const delta = t.total - inicio;
  const faltan = sinSaldoInicial();
  const conDatos = deTipo('banco', 'efectivo', 'bolsillo').some((c) => c.corte || Number(c.saldoBase)) || store.data.movimientos.length;
  return `<section class="card hero kpi hero-tienes" aria-label="Saldo total" role="link" tabindex="0" data-goctas>
    <div class="lbl muted">${isNow ? 'Tienes en tus cuentas' : `Tenías al cierre de ${monthName(mes).split(' de ')[0].toLowerCase()}`}</div>
    ${conDatos ? `<div class="val num">${t.total < 0 ? '−' : ''}${moneyHTML(Math.abs(t.total)).replace('<span class="cents">,00</span>', '')}</div>` : '<div class="val" style="font-size:1.3rem">Configura tus saldos</div>'}
    ${t.total < 0 ? '<span class="chip-w bad">Saldo negativo</span>' : ''}
    ${t.separado ? `<div class="small muted">Libre ${money(t.libre)} · En bolsillos ${money(t.separado)}</div>` : ''}
    ${t.deudaTarjetas ? `<div class="small muted">💳 Debes en tarjetas ${money(t.deudaTarjetas)}</div>` : ''}
    ${conDatos ? `<div class="small muted" style="opacity:.85">${delta >= 0 ? '+' : '−'}${money(Math.abs(delta))} ${isNow ? 'desde el 1 de ' + monthName(mes).split(' de ')[0].toLowerCase() : 'en el mes'}</div>` : ''}
    ${faltan.length && isNow ? `<div class="small hero-warn">⚠ ${faltan.length} cuenta${faltan.length > 1 ? 's' : ''} sin saldo inicial: ${faltan.map((c) => esc(c.nombre)).join(', ')}. Corrígelas para que el total sea real.</div>` : ''}
  </section>`;
}

export function comoVoyHTML(r) {
  const meta = +store.ajustes.metaAhorro || 0;
  const mes = startOfMonth(), fin = addMonths(mes, 1);
  const movs = store.data.movimientos.filter((m) => m.fecha >= mes && m.fecha < fin);
  const bolsNames = new Set(deTipo('bolsillo').map((b) => b.nombre));
  const ahorrado = movs.filter((m) => m.tipo === 'gasto' && m.categoria === 'Ahorro/Inversiones').reduce((a, m) => a + m.monto, 0)
    + movs.filter((m) => m.tipo === 'transferencia' && bolsNames.has(m.destino) && !bolsNames.has(m.cuenta)).reduce((a, m) => a + m.monto, 0)
    - movs.filter((m) => m.tipo === 'transferencia' && bolsNames.has(m.cuenta) && !bolsNames.has(m.destino)).reduce((a, m) => a + m.monto, 0);
  const venc = r.items.filter((x) => x.vencido).length;
  return `<section class="card como-voy st-${r.est.k}" aria-label="Cómo voy este mes">
    <div class="cv-head"><span class="cv-dot" aria-hidden="true"></span><div><div class="small muted">¿Cómo voy este mes?</div><h3>${r.est.t}</h3></div></div>
    <p class="cv-d">${r.est.d}</p>
    ${r.est.k === 'neutro' && !ingresosFijos().length ? '<button class="btn sm" data-cfg-ing>💼 Agregar mis sueldos</button>' : ''}
    <div class="cv-rows">
      <div class="cv-r"><span>Libre hoy</span><strong class="num">${money(r.libre)}</strong></div>
      <div class="cv-r"><span>Te falta recibir${r.prox ? `<small>${esc(r.prox.nombre)} · ${r.prox.atrasado ? `<span class="amber-t">atrasado (día ${r.prox.dia})</span>` : 'día ' + r.prox.dia}</small>` : ingresosFijos().length ? '<small class="pos">Ya te llegó todo ✓</small>' : '<small><button class="linkbtn" data-cfg-ing>Agregar sueldos esperados</button></small>'}</span><strong class="num">${money(r.porRecibir)}</strong></div>
      <div class="cv-r"><span>Te falta pagar<small>${r.items.length} pago${r.items.length === 1 ? '' : 's'}${venc ? ` · <span class="neg">${venc} vencido${venc > 1 ? 's' : ''}</span>` : ''}</small></span><strong class="num">${money(r.porPagar)}</strong></div>
      <div class="cv-r total"><span>Te quedaría a fin de mes${r.prom ? `<small>≈ ${money(r.quedaEst)} si sigues gastando como siempre</small>` : ''}</span><strong class="num cv-q">${money(r.quedaSin)}</strong></div>
    </div>
    ${meta > 0 ? `<div class="cv-save"><div class="cv-r"><span>🐷 Ahorro del mes</span><span class="num small">${money(Math.max(0, ahorrado))} de ${money(meta)}</span></div><div class="bar neutral"><i style="width:${Math.min(100, Math.max(0, ahorrado) / meta * 100)}%"></i></div></div>` : ''}
  </section>`;
}

export function proximosHTML(r, mes) {
  const fila = (x, cls = '') => `<button class="row pago-row ${cls}" data-pago="${x.tipo}:${esc(x.ref.id)}"><span class="avatar">${icoPago[x.tipo]}</span>
    <span class="grow"><span class="title">${esc(x.nombre)}</span><span class="sub">${esc(x.sub || '')}</span></span>
    <span style="text-align:right"><span class="amt num">${money(x.valor)}</span><br>${cls ? '' : etiquetaPago(x)}</span></button>`;
  const totPag = r.pagados.reduce((a, x) => a + x.valor, 0);
  return `<div class="section"><h2>Próximos pagos</h2>${r.items.length ? `<span class="small num">${money(r.porPagar)}</span>` : ''}</div>
    ${r.items.length ? `<div class="list">${r.items.slice(0, 6).map((x) => fila(x)).join('')}</div>${r.items.length > 6 ? `<details class="more"><summary>Ver todos (${r.items.length})</summary><div class="list">${r.items.slice(6).map((x) => fila(x)).join('')}</div></details>` : ''}`
      : `<div class="card flat" style="text-align:center">🎉 Todo lo de ${monthName(mes).split(' de ')[0].toLowerCase()} está pagado.</div>`}
    ${r.omitidos.length ? `<details class="more muted-sec"><summary>No se pagan este mes (${r.omitidos.length})</summary><div class="list">${r.omitidos.map((x) => fila(x, 'off')).join('')}</div></details>` : ''}
    ${r.pagados.length ? `<details class="more"><summary>✓ Ya pagados (${r.pagados.length}) · ${money(totPag)}</summary><div class="list">${r.pagados.map((x) => fila(x, 'paid')).join('')}</div></details>` : ''}`;
}

export function cuentasHTML(T = Infinity) {
  const fila = (c, sub = false) => { const s = saldoEn(c, T); const sin = !c.corte && !Number(c.saldoBase) && tipoCuenta(c) !== 'bolsillo';
    return `<button class="row ${sub ? 'sub-row' : ''}" data-cta="${esc(c.id)}"><span class="avatar ${sub ? 'sm' : ''}">${c.emoji || '🏦'}</span><span class="grow"><span class="title">${esc(c.nombre)}</span>${sin ? '<span class="sub"><span class="tag amber">Sin saldo inicial</span></span>' : ''}</span><span class="amt num ${s < 0 && !sin ? 'neg' : ''}">${money(s)}</span></button>`; };
  const bancos = deTipo('banco'), ef = deTipo('efectivo'), tc = deTipo('credito');
  const t = totalesCuentas(T);
  const dd = totalesDeudas();
  return `<div class="section"><h2>Tus cuentas</h2><span class="small num">${money(t.total)}</span></div>
    <div class="list">${bancos.map((b) => fila(b) + bolsillosDe(b.id).map((x) => fila(x, true)).join('')).join('')}${ef.map((c) => fila(c)).join('')}
      ${tc.map((c) => { const p = pagoTarjeta(c); return `<button class="row" data-cta="${esc(c.id)}"><span class="avatar">${c.emoji || '💳'}</span><span class="grow"><span class="title">${esc(c.nombre)}</span>
        <span class="sub">${p ? (p.pendiente > 0 ? `Este mes pagas ${money(p.pendiente)} · antes del ${fmtDate(p.limite)}` : `Al día ✓ · corte día ${c.diaCorte}`) : 'Configura corte y pago'}</span></span>
        <span style="text-align:right"><span class="amt num">${money(deudaTarjeta(c))}</span><br><span class="small faint">debes</span></span></button>`; }).join('')}</div>
    <p class="small muted" style="margin:8px 2px 0">Patrimonio líquido ${money(t.total - t.deudaTarjetas - dd.debo + dd.meDeben)} <span class="faint">(lo que tienes − lo que debes en tarjetas y a personas + lo que te deben)</span></p>`;
}

export function personasHTML() {
  const t = totalesDeudas(); if (!t.n) return '';
  const top = store.data.deudas.filter((d) => saldoDeuda(d) > 0).sort((a, b) => saldoDeuda(b) - saldoDeuda(a)).slice(0, 3);
  return `<div class="section"><h2>Personas</h2><a class="btn sm ghost" href="#/fin/deudas">Ver todas ›</a></div>
    <div class="card"><div class="cv-r"><span>🤝 Te deben</span><strong class="num pos">${money(t.meDeben)}</strong></div><div class="cv-r"><span>💸 Debes</span><strong class="num">${money(t.debo)}</strong></div>
      ${top.map((d) => `<button class="row" data-deuda="${esc(d.id)}" style="padding-left:0;min-height:44px"><span class="grow"><span class="title">${esc(d.persona)}</span><span class="sub">${d.tipo === 'meDeben' ? 'te debe' : 'le debes'}${d.concepto ? ' · ' + esc(d.concepto) : ''}</span></span><span class="amt num ${d.tipo === 'meDeben' ? 'pos' : ''}">${money(saldoDeuda(d))}</span></button>`).join('')}</div>`;
}

export function cierreHTML(mes) {
  const fin = addMonths(mes, 1);
  const movs = store.data.movimientos.filter((m) => m.fecha >= mes && m.fecha < fin);
  const ing = movs.filter((m) => m.tipo === 'ingreso').reduce((a, m) => a + m.monto, 0), gas = movs.filter((m) => m.tipo === 'gasto').reduce((a, m) => a + m.monto, 0);
  const c = compromisos(mes); const key = new Date(mes).toISOString().slice(0, 7);
  const fijos = store.data.fijos.filter((f) => f.activo !== false && (!f.desde || key >= f.desde));
  const pag = fijos.filter((f) => f.estados?.[key] === 'pagado').length, omi = fijos.filter((f) => f.estados?.[key] === 'omitido').length;
  const deudaTC = totalesCuentas(fin).deudaTarjetas;
  return `<section class="card"><h3 style="margin-bottom:8px">Cómo cerró ${monthName(mes).split(' de ')[0].toLowerCase()}</h3>
    <div class="cv-r"><span>Entró</span><strong class="num">${money(ing)}</strong></div><div class="cv-r"><span>Salió</span><strong class="num">${money(gas)}</strong></div>
    <div class="cv-r total"><span>Diferencia</span><strong class="num ${ing - gas >= 0 ? 'pos' : 'neg'}">${ing - gas >= 0 ? '+' : '−'}${money(Math.abs(ing - gas))}</strong></div>
    <p class="small muted" style="margin:8px 0 0">Pagos fijos: ${pag}/${fijos.length - omi} ✓${omi ? ` · <span class="faint">${omi} no se pagaron (no aplicaba)</span>` : ''}${deudaTC ? ` · Deuda en tarjetas al cierre ${money(deudaTC)}` : ''}</p></section>`;
}

export function bindResumen(main, rerender) {
  $$('[data-goctas]', main).forEach((b) => { b.onclick = () => (location.hash = '#/fin/cuentas'); b.onkeydown = (e) => { if (e.key === 'Enter') location.hash = '#/fin/cuentas'; }; });
  $$('[data-cta]', main).forEach((b) => b.onclick = () => abrirCuenta(store.ajustes.cuentas.find((c) => c.id === b.dataset.cta)));
  $$('[data-deuda]', main).forEach((b) => b.onclick = () => deudaSheet(store.data.deudas.find((d) => d.id === b.dataset.deuda)));
  $$('[data-cfg-ing]', main).forEach((b) => b.onclick = () => ingresosSheet());
  $$('[data-pago]', main).forEach((b) => b.onclick = async () => {
    const [tipo, id] = b.dataset.pago.split(/:(.+)/);
    const f = await import('./finanzas.js');
    if (tipo === 'fijo') f.fijoSheet(store.data.fijos.find((x) => x.id === id));
    if (tipo === 'anual') f.anualSheet(store.data.anuales.find((x) => x.id === id));
    if (tipo === 'tarjeta') abrirCuenta(store.ajustes.cuentas.find((x) => x.id === id));
    if (tipo === 'deuda') deudaSheet(store.data.deudas.find((x) => x.id === id));
  });
}

// ====================== Editor de sueldos esperados ======================
export function ingresosSheet() {
  let rows = ingresosFijos().map((x) => ({ ...x }));
  const sug = sugerirIngresos();
  openSheet({
    title: 'Sueldos e ingresos esperados',
    body: `<p class="muted small" style="margin-top:0">Lo que esperas recibir cada mes y qué día. Sirve para saber si te alcanza antes de que llegue la plata (sin ponerse en rojo por esperar el sueldo).</p>
      <div id="il"></div>
      ${sug.length && !rows.length ? `<div class="banner" style="margin:10px 0"><span>💡</span><span class="grow">Encontré ${sug.length} ingreso${sug.length > 1 ? 's' : ''} que se repite${sug.length > 1 ? 'n' : ''}: ${sug.map((s) => `${esc(s.nombre)} (${money(s.valor)}, día ${s.dia})`).join(', ')}</span><button class="btn sm primary" id="useSug">Usar</button></div>` : ''}
      <button class="btn block" id="addIng" style="margin-top:10px">+ Agregar ingreso</button>`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>Guardar</button>`,
    onMount(el, api) {
      const render = () => {
        $('#il', el).innerHTML = rows.length ? rows.map((r, i) => `<div class="card flat" style="margin-bottom:8px;padding:12px">
          <div class="field" style="margin-bottom:8px"><label>Nombre</label><input class="input" data-k="nombre" data-i="${i}" value="${esc(r.nombre)}" placeholder="Ej: Sueldo SeDoc"></div>
          <div class="two"><div class="field" style="margin-bottom:0"><label>Valor</label><input class="input num" data-k="valor" data-i="${i}" inputmode="decimal" value="${r.valor ? String(r.valor).replace('.', ',') : ''}"></div>
          <div class="field" style="margin-bottom:0"><label>Día que llega</label><input class="input" data-k="dia" data-i="${i}" type="number" min="1" max="31" value="${r.dia || ''}"></div></div>
          <button class="btn sm danger ghost" data-rm="${i}" style="margin-top:6px">Quitar</button></div>`).join('') : '<p class="small muted">Aún no tienes ingresos esperados.</p>';
        $$('[data-k="valor"]', el).forEach(moneyInput);
        $$('[data-k]', el).forEach((inp) => inp.oninput = () => { const r = rows[+inp.dataset.i]; r[inp.dataset.k] = inp.dataset.k === 'valor' ? parseMonto(inp.value) : inp.dataset.k === 'dia' ? +inp.value : inp.value; });
        $$('[data-rm]', el).forEach((b) => b.onclick = () => { rows.splice(+b.dataset.rm, 1); render(); });
      };
      render();
      $('#useSug', el)?.addEventListener('click', (e) => { rows = sug; e.target.closest('.banner').remove(); render(); });
      $('#addIng', el).onclick = () => { rows.push({ id: 'if' + Date.now().toString(36), nombre: '', valor: 0, dia: 15 }); render(); };
      $('[data-ok]', el).onclick = () => {
        rows = rows.filter((r) => r.nombre.trim() && r.valor > 0).map((r) => ({ ...r, nombre: r.nombre.trim(), dia: Math.min(31, Math.max(1, r.dia || 1)) }));
        saveAjustes({ ingresosFijos: rows }); api.close(); toast('Ingresos esperados guardados');
      };
    }
  });
}
