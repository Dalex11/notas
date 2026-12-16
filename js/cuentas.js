// Cuentas: bancos (etiquetas), efectivo, bolsillos y tarjetas de crédito (corte, pago, cuotas).
import { store, saveAjustes, DEL } from './store.js';
import { esc, money, moneyHTML, parseMonto, openSheet, confirmSheet, toast, emptyState, moneyInput, fmtDate, relDay, startOfDay, startOfMonth, addMonths, DAY, $, $$ } from './ui.js';

// ====================== Tipos y saldos ======================
export function tipoCuenta(c) {
  if (c.tipo) return c.tipo;
  if (c.id === 'efectivo' || /^efectivo$/i.test(c.nombre)) return 'efectivo';
  if (/cr[eé]dito|tarjeta|visa|master|amex/i.test(c.nombre) || c.emoji === '💳') return 'credito';
  return 'banco';
}
export const cuentas = () => store.ajustes.cuentas.filter((c) => !c.archivada);
export const deTipo = (...t) => cuentas().filter((c) => t.includes(tipoCuenta(c)));
export const bolsillosDe = (id) => cuentas().filter((c) => tipoCuenta(c) === 'bolsillo' && c.padre === id);
export const cuentaPorNombre = (n) => store.ajustes.cuentas.find((c) => c.nombre === n);
export const esTarjeta = (n) => { const c = cuentaPorNombre(n); return !!c && tipoCuenta(c) === 'credito'; };

const efecto = (m, n) => (m.tipo === 'ingreso' && m.cuenta === n ? m.monto : 0) - (m.tipo === 'gasto' && m.cuenta === n ? m.monto : 0)
  - (m.tipo === 'transferencia' && m.cuenta === n ? m.monto : 0) + (m.tipo === 'transferencia' && m.destino === n ? m.monto : 0);
/** Saldo de la cuenta en el instante t (sin incluir t). Funciona hacia adelante y hacia atrás desde el último ajuste. */
export function saldoEn(c, t = Infinity) {
  const base = Number(c.saldoBase) || 0, corte = c.corte || 0; let s = base;
  for (const m of store.data.movimientos) {
    const f = m.fecha || 0;
    if (t >= corte) { if (f >= corte && f < t) s += efecto(m, c.nombre); }
    else if (f >= t && f < corte) s -= efecto(m, c.nombre);
  }
  return Math.round(s * 100) / 100;
}
export const saldoCuenta = (c) => saldoEn(c, Infinity);
export function totalesCuentas(T = Infinity) {
  let libre = 0, separado = 0, deudaTarjetas = 0;
  for (const c of cuentas()) {
    const t = tipoCuenta(c), s = saldoEn(c, T);
    if (t === 'banco' || t === 'efectivo') libre += s;
    else if (t === 'bolsillo') { if (c.paraPagos) libre += s; else separado += s; }
    else if (t === 'credito') deudaTarjetas += Math.max(0, -s);
  }
  return { libre, separado, total: libre + separado, deudaTarjetas };
}
export const sinSaldoInicial = () => deTipo('banco', 'efectivo').filter((c) => !c.corte && !Number(c.saldoBase));

/** Migración: pone el tipo a las cuentas viejas y asegura que exista Efectivo */
export function migrarCuentas() {
  let cambio = false;
  const cs = store.ajustes.cuentas.map((c) => { if (!c.tipo) { cambio = true; return { ...c, tipo: tipoCuenta(c) }; } return c; });
  if (!cs.some((c) => c.tipo === 'efectivo')) { cs.push({ id: 'efectivo', nombre: 'Efectivo', emoji: '💵', tipo: 'efectivo', saldoBase: 0, corte: 0 }); cambio = true; }
  if (cambio) saveAjustes({ cuentas: cs });
}

// ====================== Tarjetas de crédito ======================
const diaEn = (y, m, d) => { const last = new Date(y, m + 1, 0).getDate(); return new Date(y, m, Math.min(d, last), 23, 59, 59).getTime(); };
/** Fechas de corte alrededor de t: [anterior, ..., siguiente] */
export function cortes(c, desde, hasta) {
  const out = []; const d = new Date(desde); let y = d.getFullYear(), m = d.getMonth() - 1;
  for (let k = 0; k < 600; k++) { const t = diaEn(y, m, c.diaCorte || 1); if (t > hasta) { out.push(t); break; } if (t >= desde - 40 * DAY) out.push(t); m++; if (m > 11) { m = 0; y++; } }
  return out;
}
export const ultimoCorte = (c, t = Date.now()) => { const cs = cortes(c, t - 70 * DAY, t); return cs.filter((x) => x <= t).at(-1); };
export const siguienteCorte = (c, t = Date.now()) => cortes(c, t - 40 * DAY, t + 40 * DAY).find((x) => x > t);
export function fechaLimite(c, corte) {
  const d = new Date(corte); const dp = c.diaPago || 1;
  return dp > (c.diaCorte || 1) ? diaEn(d.getFullYear(), d.getMonth(), dp) : diaEn(d.getFullYear(), d.getMonth() + 1, dp);
}
const comprasDe = (c) => store.data.movimientos.filter((m) => m.tipo === 'gasto' && m.cuenta === c.nombre);
const pagosDe = (c) => store.data.movimientos.filter((m) => (m.tipo === 'transferencia' && m.destino === c.nombre) || (m.tipo === 'ingreso' && m.cuenta === c.nombre));
/** Lo que se factura en el corte K (contado del periodo + cuotas que caen ahí) */
function facturadoEn(c, K) {
  const all = cortes(c, K - 400 * DAY * 4, K); const iK = all.indexOf(K); const prev = all[iK - 1] ?? K - 31 * DAY;
  const lineas = [];
  for (const m of comprasDe(c)) {
    const N = Math.max(1, +m.cuotas || 1);
    if (m.fecha > K) continue;
    // nº de cortes en (fecha, K]
    const k = all.filter((x) => x >= m.fecha && x <= K).length;
    if (N === 1) { if (m.fecha > prev) lineas.push({ m, cuota: 1, N: 1, valor: m.monto }); }
    else if (k >= 1 && k <= N) lineas.push({ m, cuota: k, N, valor: Math.round((m.monto / N) * 100) / 100 });
  }
  return { lineas, total: lineas.reduce((a, l) => a + l.valor, 0), desde: prev };
}
/** Estado del pago de la tarjeta: el corte cuyo plazo aún no pasa (o el último), cuánto se facturó y cuánto falta */
export function pagoTarjeta(c, ahora = Date.now()) {
  if (!c.diaCorte || !c.diaPago) return null;
  let K = ultimoCorte(c, ahora); if (!K) return null;
  let lim = fechaLimite(c, K);
  const f = facturadoEn(c, K);
  const ym = new Date(lim).toISOString().slice(0, 7);
  const manual = c.pagos?.[ym];
  const pagos = pagosDe(c).filter((m) => m.fecha > K && m.fecha <= Math.max(ahora, lim)).reduce((a, m) => a + m.monto, 0);
  const facturado = manual?.valor != null ? manual.valor : f.total;
  const pendiente = manual?.pagado ? 0 : Math.max(0, Math.round((facturado - pagos) * 100) / 100);
  const sig = siguienteCorte(c, ahora); const enCurso = sig ? facturadoEn(c, sig) : { total: 0, lineas: [] };
  return { corte: K, limite: lim, facturado, pagos, pendiente, lineas: f.lineas, ym, aprox: manual?.valor == null, vencido: pendiente > 0 && lim < startOfDay(),
    siguienteCorte: sig, enCurso: enCurso.total, lineasEnCurso: enCurso.lineas };
}
export function cuotasFuturas(c, ahora = Date.now()) {
  const K = ultimoCorte(c, ahora) || ahora; const all = cortes(c, K - 1600 * DAY, K);
  let total = 0, n = 0;
  for (const m of comprasDe(c)) {
    const N = Math.max(1, +m.cuotas || 1); if (N === 1) continue;
    const k = all.filter((x) => x >= m.fecha && x <= K).length;
    if (k < N) { total += (m.monto * (N - k)) / N; n++; }
  }
  return { total: Math.round(total * 100) / 100, n };
}
export const deudaTarjeta = (c) => Math.max(0, -saldoCuenta(c));

// ====================== Vista Cuentas ======================
const lazyFin = () => import('./finanzas.js');
export function viewCuentas(main) {
  const t = totalesCuentas();
  const bancos = deTipo('banco'), efectivo = deTipo('efectivo'), tarjetas = deTipo('credito');
  const filaBolsillo = (b) => { const s = saldoCuenta(b); return `<button class="row sub-row" data-cta="${esc(b.id)}"><span class="avatar sm">${b.emoji || '🐷'}</span><span class="grow"><span class="title">${esc(b.nombre)}</span>
    <span class="sub">Bolsillo${b.meta ? ` · meta ${money(b.meta)}` : ''}${b.paraPagos ? ' · cuenta para pagos' : ''}</span>${b.meta ? `<span class="dbar"><i style="width:${Math.min(100, (s / b.meta) * 100)}%"></i></span>` : ''}</span><span class="amt num">${money(s)}</span></button>`; };
  const filaBanco = (c) => {
    const s = saldoCuenta(c), bs = bolsillosDe(c.id), tot = s + bs.reduce((a, b) => a + saldoCuenta(b), 0);
    return `<div class="acct"><button class="row" data-cta="${esc(c.id)}"><span class="avatar">${c.emoji || '🏦'}</span>
      <span class="grow"><span class="title">${esc(c.nombre)}</span><span class="sub">${!c.corte && !Number(c.saldoBase) ? '<span class="tag amber">Sin saldo inicial</span>' : 'Ajustada ' + fmtDate(c.corte || Date.now())}${bs.length ? ' · disponible ' + money(s) : ''}</span></span>
      <span class="amt num ${s < 0 && c.corte ? 'neg' : ''}">${money(tot)}</span></button>
      ${bs.map(filaBolsillo).join('')}
      <div class="acct-act"><button class="btn sm ghost" data-newbol="${esc(c.id)}">+ Bolsillo</button>${bs.length ? `<button class="btn sm ghost" data-mover="${esc(c.id)}">⇄ Mover plata</button>` : ''}</div></div>`;
  };
  const filaTarjeta = (c) => {
    const p = pagoTarjeta(c), d = deudaTarjeta(c), fut = cuotasFuturas(c);
    const dias = p ? Math.round((startOfDay(p.limite) - startOfDay()) / DAY) : null;
    return `<button class="row" data-cta="${esc(c.id)}"><span class="avatar">${c.emoji || '💳'}</span>
      <span class="grow"><span class="title">${esc(c.nombre)}</span>
        <span class="sub">${p ? (p.pendiente > 0 ? `<span class="tag ${p.vencido ? 'bad' : dias <= 5 ? 'amber' : ''}">Pagar ${money(p.pendiente)}${p.aprox ? ' aprox.' : ''} ${p.vencido ? '· vencido' : 'antes del ' + fmtDate(p.limite)}</span>` : `<span class="tag ok">✓ Al día</span> corte día ${c.diaCorte}`) : '<span class="tag amber">Configura corte y pago</span>'}${fut.n ? ` · cuotas por venir ${money(fut.total)}` : ''}</span>
        ${c.cupo ? `<span class="dbar warnbar"><i style="width:${Math.min(100, (d / c.cupo) * 100)}%"></i></span>` : ''}</span>
      <span style="text-align:right"><span class="amt num">${money(d)}</span><br><span class="small faint">debes</span></span></button>`;
  };
  main.innerHTML = `
  <div class="page-head"><div><h1>Cuentas</h1><p>Tus bancos, bolsillos, efectivo y tarjetas. Son etiquetas para ordenar tu plata (no se conectan al banco).</p></div></div>
  <div class="card hero kpi" style="margin-bottom:12px"><div class="lbl muted">Tienes en tus cuentas</div><div class="val num">${moneyHTML(t.total)}</div>
    ${t.separado ? `<div class="small muted" style="margin-top:4px">Libre ${money(t.libre)} · En bolsillos ${money(t.separado)}</div>` : ''}
    ${t.deudaTarjetas ? `<div class="small muted">💳 Debes en tarjetas ${money(t.deudaTarjetas)}</div>` : ''}</div>
  <div class="section"><h2>Bancos y billeteras</h2></div>
  ${bancos.length ? `<div class="list">${bancos.map(filaBanco).join('')}</div>` : '<div class="card flat muted">Aún no tienes cuentas bancarias.</div>'}
  <div class="section"><h2>Efectivo</h2></div>
  <div class="list">${efectivo.map((c) => `<button class="row" data-cta="${esc(c.id)}"><span class="avatar">${c.emoji || '💵'}</span><span class="grow"><span class="title">${esc(c.nombre)}</span><span class="sub">Siempre disponible</span></span><span class="amt num">${money(saldoCuenta(c))}</span></button>`).join('')}</div>
  ${tarjetas.length ? `<div class="section"><h2>Tarjetas de crédito</h2></div><div class="list">${tarjetas.map(filaTarjeta).join('')}</div>` : ''}
  <div class="btn-row" style="margin-top:14px"><button class="btn" data-add="banco">+ Cuenta bancaria</button><button class="btn" data-add="credito">+ Tarjeta de crédito</button></div>
  <p class="small muted" style="margin-top:12px">💡 Si un saldo no coincide con tu banco, toca la cuenta y corrígelo. Desde ese momento se calcula con tus movimientos.</p>`;
  $$('[data-cta]', main).forEach((b) => b.onclick = () => abrirCuenta(store.ajustes.cuentas.find((c) => c.id === b.dataset.cta)));
  $$('[data-add]', main).forEach((b) => b.onclick = () => (b.dataset.add === 'credito' ? tarjetaEdit(null) : cuentaEdit(null, { tipo: 'banco' })));
  $$('[data-newbol]', main).forEach((b) => b.onclick = () => cuentaEdit(null, { tipo: 'bolsillo', padre: b.dataset.newbol }));
  $$('[data-mover]', main).forEach((b) => b.onclick = () => moverPlata(store.ajustes.cuentas.find((c) => c.id === b.dataset.mover)));
}
export function abrirCuenta(c) {
  if (!c) return;
  const t = tipoCuenta(c);
  if (t === 'credito') return tarjetaSheet(c);
  return cuentaSheet(c);
}

// ====================== Detalle de cuenta / bolsillo ======================
function historial(c, n = 40) {
  return store.data.movimientos.filter((m) => m.cuenta === c.nombre || m.destino === c.nombre).sort((a, b) => b.fecha - a.fecha).slice(0, n);
}
function filaMov(m, c) {
  const entra = (m.tipo === 'ingreso' && m.cuenta === c.nombre) || (m.tipo === 'transferencia' && m.destino === c.nombre);
  const otro = m.tipo === 'transferencia' ? (entra ? m.cuenta : m.destino) : '';
  return `<button class="row" data-mov="${esc(m.id)}"><span class="grow"><span class="title">${esc(m.concepto || (m.tipo === 'transferencia' ? (entra ? 'Desde ' : 'Hacia ') + otro : m.categoria))}</span>
    <span class="sub">${relDay(m.fecha)}${otro ? ' · ' + (entra ? 'desde ' : 'hacia ') + esc(otro) : m.categoria ? ' · ' + esc(m.categoria) : ''}${m.cuotas > 1 ? ` · ${m.cuotas} cuotas` : ''}</span></span>
    <span class="amt num ${entra ? 'pos' : ''}">${entra ? '+' : '−'} ${money(m.monto)}</span></button>`;
}
export function cuentaSheet(c) {
  let off;
  openSheet({
    title: esc(c.nombre), body: '<div id="cs"></div>',
    onMount(el, api) {
      const render = () => {
        c = store.ajustes.cuentas.find((x) => x.id === c.id) || c;
        const t = tipoCuenta(c), s = saldoCuenta(c), bs = t === 'banco' ? bolsillosDe(c.id) : [];
        const padre = t === 'bolsillo' && store.ajustes.cuentas.find((x) => x.id === c.padre);
        const h = historial(c);
        $('#cs', el).innerHTML = `
          <div class="card flat" style="text-align:center;margin-bottom:12px">
            <div class="small muted">${t === 'bolsillo' ? `Bolsillo de ${esc(padre?.nombre || '')}` : t === 'efectivo' ? 'Efectivo' : 'Cuenta bancaria'}</div>
            <div class="kpi"><div class="val num" style="font-size:2rem">${moneyHTML(s + bs.reduce((a, b) => a + saldoCuenta(b), 0))}</div></div>
            ${bs.length ? `<div class="small muted">Disponible ${money(s)} · En bolsillos ${money(bs.reduce((a, b) => a + saldoCuenta(b), 0))}</div>` : ''}
            ${t === 'bolsillo' && c.meta ? `<div class="dbar" style="margin:8px auto 0;max-width:240px"><i style="width:${Math.min(100, (s / c.meta) * 100)}%"></i></div><div class="small faint">${Math.round((s / c.meta) * 100)}% de ${money(c.meta)}</div>` : ''}
          </div>
          ${bs.length ? `<div class="list" style="margin-bottom:10px">${bs.map((b) => `<button class="row" data-sub="${esc(b.id)}"><span class="avatar sm">${b.emoji || '🐷'}</span><span class="grow title">${esc(b.nombre)}</span><span class="amt num">${money(saldoCuenta(b))}</span></button>`).join('')}</div>` : ''}
          <div class="btn-row" style="margin-bottom:12px">
            ${t === 'bolsillo' ? '<button class="btn sm primary" data-act="guardar">＋ Guardar plata</button><button class="btn sm" data-act="sacar">− Sacar plata</button>'
              : t === 'banco' ? `<button class="btn sm" data-act="bolsillo">+ Bolsillo</button>${bs.length ? '<button class="btn sm" data-act="mover">⇄ Mover a bolsillo</button>' : ''}` : ''}
            <button class="btn sm" data-act="ajustar">Corregir saldo</button><button class="btn sm" data-act="editar">✏️ Editar</button>
          </div>
          <div class="section" style="margin-top:4px"><h2>Historial</h2></div>
          ${h.length ? `<div class="list">${h.map((m) => filaMov(m, c)).join('')}</div>` : '<p class="small muted">Sin movimientos todavía.</p>'}`;
        $$('[data-mov]', el).forEach((b) => b.onclick = () => lazyFin().then((f) => f.movSheet(store.data.movimientos.find((m) => m.id === b.dataset.mov))));
        $$('[data-sub]', el).forEach((b) => b.onclick = () => { api.close(); setTimeout(() => cuentaSheet(store.ajustes.cuentas.find((x) => x.id === b.dataset.sub)), 60); });
        $$('[data-act]', el).forEach((b) => b.onclick = () => {
          const a = b.dataset.act;
          if (a === 'editar') { api.close(); setTimeout(() => cuentaEdit(c), 60); }
          if (a === 'ajustar') ajustarSaldo(c);
          if (a === 'bolsillo') { api.close(); setTimeout(() => cuentaEdit(null, { tipo: 'bolsillo', padre: c.id }), 60); }
          if (a === 'mover') moverPlata(c);
          if (a === 'guardar') lazyFin().then((f) => f.movSheet(null, { tipo: 'transferencia', cuenta: padre?.nombre, destino: c.nombre, concepto: 'Guardar en ' + c.nombre }));
          if (a === 'sacar') lazyFin().then((f) => f.movSheet(null, { tipo: 'transferencia', cuenta: c.nombre, destino: padre?.nombre, concepto: 'Sacar de ' + c.nombre }));
        });
      };
      render();
      off = store.on((k) => (k === 'movimientos' || k === 'ajustes') && render());
    },
    onClose() { off?.(); }
  });
}
export function moverPlata(c) {
  const bs = bolsillosDe(c.id);
  lazyFin().then((f) => f.movSheet(null, { tipo: 'transferencia', cuenta: c.nombre, destino: bs[0]?.nombre, concepto: 'Mover a bolsillo' }));
}
function ajustarSaldo(c) {
  const s = saldoCuenta(c);
  openSheet({
    title: `Corregir saldo de ${esc(c.nombre)}`,
    body: `<p class="muted" style="margin-top:0">Escribe lo que dice tu banco hoy${tipoCuenta(c) === 'bolsillo' ? ' en este bolsillo' : ''}. Desde ahora el saldo se calcula con tus movimientos.</p>
      <input class="input big num" id="aj" inputmode="decimal" value="${s.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}" autofocus>`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>Guardar</button>`,
    onMount(el, api) {
      moneyInput($('#aj', el));
      $('[data-ok]', el).onclick = () => {
        const v = parseMonto($('#aj', el).value);
        saveAjustes({ cuentas: store.ajustes.cuentas.map((x) => (x.id === c.id ? { ...x, saldoBase: v, corte: Date.now() } : x)) });
        api.close(); toast(`Saldo de ${c.nombre}: ${money(v)}`);
      };
    }
  });
}

// ====================== Crear / editar cuenta, bolsillo ======================
export function cuentaEdit(c, preset = {}) {
  const isNew = !c; c = c || { id: 'c' + Date.now().toString(36), nombre: '', emoji: preset.tipo === 'bolsillo' ? '🐷' : '🏦', saldoBase: 0, corte: 0, ...preset };
  const t = tipoCuenta(c); const fija = t === 'efectivo';
  let emoji = c.emoji;
  const padres = deTipo('banco');
  openSheet({
    title: isNew ? (t === 'bolsillo' ? 'Nuevo bolsillo' : 'Nueva cuenta bancaria') : `Editar ${t === 'bolsillo' ? 'bolsillo' : 'cuenta'}`,
    body: `${fija ? '<p class="hint" style="margin-top:0">El efectivo es una cuenta fija: no se puede renombrar ni eliminar, solo corregir su saldo.</p>' : ''}
      <div class="two" style="grid-template-columns:72px 1fr;align-items:end"><div class="field"><span class="lbl-t">Ícono</span><button type="button" class="avatar emo-btn big" id="ce" ${fija ? 'disabled' : ''}>${emoji}</button></div>
        <div class="field"><label for="cn">Nombre</label><input class="input" id="cn" value="${esc(c.nombre)}" ${fija ? 'readonly' : ''} placeholder="${t === 'bolsillo' ? 'Ej: Viaje, Impuestos, Emergencias' : 'Ej: Davivienda, Nequi, AV Villas'}" ${isNew ? 'autofocus' : ''}></div></div>
      ${t === 'bolsillo' ? `<div class="field"><label for="cp">Pertenece a</label><select class="input" id="cp">${padres.map((p) => `<option value="${esc(p.id)}" ${p.id === c.padre ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></div>
        <div class="field"><label for="cm">Meta (opcional)</label><input class="input num" id="cm" inputmode="decimal" value="${c.meta ? String(c.meta).replace('.', ',') : ''}" placeholder="Ej: 3.000.000"></div>
        <label class="check"><input type="checkbox" class="switch" id="cpp" ${c.paraPagos ? 'checked' : ''}> Contar esta plata para cubrir los pagos del mes</label>` : ''}
      ${isNew ? `<div class="field" style="margin-top:12px"><label for="cs0">${t === 'bolsillo' ? 'Cuánto tiene hoy' : 'Saldo actual (lo que dice tu banco hoy)'}</label><input class="input num" id="cs0" inputmode="decimal" placeholder="$ 0"></div>` : ''}
      ${!isNew && !fija ? `<p class="hint">Si cambias el nombre, se actualiza en todos tus movimientos. ${t === 'banco' ? 'Usa el mismo nombre que pusiste en el lector de correos (BANCOS → cuenta) para que los movimientos lleguen aquí.' : ''}</p>` : ''}`,
    foot: `${isNew || fija ? '' : '<button class="btn danger" data-del>Eliminar</button>'}<button class="btn primary" data-save>Guardar</button>`,
    onMount(el, api) {
      if ($('#cm', el)) moneyInput($('#cm', el)); if ($('#cs0', el)) moneyInput($('#cs0', el));
      $('#ce', el).onclick = async () => { const { pickEmoji } = await import('./editar.js'); const e = await pickEmoji(emoji); if (e) { emoji = e; $('#ce', el).textContent = e; } };
      $('[data-save]', el).onclick = async () => {
        const nombre = $('#cn', el).value.trim(); if (!nombre) return toast('Escribe un nombre');
        if (store.ajustes.cuentas.some((x) => x.id !== c.id && x.nombre.toLowerCase() === nombre.toLowerCase())) return toast('Ya tienes una cuenta con ese nombre');
        const rec = { ...c, nombre, emoji, tipo: t };
        if (t === 'bolsillo') { rec.padre = $('#cp', el)?.value || c.padre; const meta = parseMonto($('#cm', el).value); rec.meta = meta || undefined; rec.paraPagos = $('#cpp', el).checked; }
        if (isNew) { rec.saldoBase = parseMonto($('#cs0', el).value); rec.corte = Date.now(); }
        if (!isNew && nombre !== c.nombre) { const { reemplazarCuenta } = await import('./editar.js'); await reemplazarCuenta(c.nombre, nombre); }
        Object.keys(rec).forEach((k) => rec[k] === undefined && delete rec[k]);
        saveAjustes({ cuentas: isNew ? [...store.ajustes.cuentas, rec] : store.ajustes.cuentas.map((x) => (x.id === c.id ? rec : x)) });
        api.close(); toast(isNew ? `${t === 'bolsillo' ? 'Bolsillo' : 'Cuenta'} ${nombre} creada` : 'Guardado');
      };
      $('[data-del]', el)?.addEventListener('click', async () => {
        const s = saldoCuenta(c); const hijos = bolsillosDe(c.id);
        if (hijos.length) return toast('Primero elimina o mueve sus bolsillos');
        const msg = Math.abs(s) > 0.004 ? `Tiene ${money(s)}. Sus movimientos se conservan en el historial, pero la cuenta deja de mostrarse.` : 'Sus movimientos se conservan en el historial.';
        if (!(await confirmSheet(`¿Eliminar ${c.nombre}?`, msg, 'Eliminar'))) return;
        saveAjustes({ cuentas: store.ajustes.cuentas.map((x) => (x.id === c.id ? { ...x, archivada: true } : x)) }); api.close(); toast(`${c.nombre} eliminada`);
      });
    }
  });
}

// ====================== Tarjeta de crédito ======================
export function tarjetaSheet(c) {
  let off;
  openSheet({
    title: esc(c.nombre), body: '<div id="ts"></div>',
    onMount(el, api) {
      const render = () => {
        c = store.ajustes.cuentas.find((x) => x.id === c.id) || c;
        const p = pagoTarjeta(c), d = deudaTarjeta(c), fut = cuotasFuturas(c);
        const pagoCta = store.ajustes.cuentas.find((x) => x.id === c.cuentaPago);
        const linea = (l) => `<div class="hbar" style="grid-template-columns:1fr auto"><span>${esc(l.m.concepto || l.m.categoria)} <span class="faint small">· ${fmtDate(l.m.fecha)}${l.N > 1 ? ` · cuota ${l.cuota}/${l.N}` : ''}</span></span><span class="num">${money(l.valor)}</span></div>`;
        $('#ts', el).innerHTML = `
          <div class="card flat" style="text-align:center;margin-bottom:12px"><div class="small muted">Debes en total${c.banco ? ' · ' + esc(c.banco) : ''}</div>
            <div class="kpi"><div class="val num" style="font-size:2rem">${moneyHTML(d)}</div></div>
            ${c.cupo ? `<div class="small muted">Cupo disponible ${money(Math.max(0, c.cupo - d))} de ${money(c.cupo)}</div>` : ''}
            ${fut.n ? `<div class="small muted">Cuotas por venir: ${money(fut.total)} (${fut.n} compra${fut.n > 1 ? 's' : ''})</div>` : ''}</div>
          ${p ? `<div class="card" style="margin-bottom:12px">
              <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><strong>Pago de este periodo</strong><span class="small muted">corte ${fmtDate(p.corte)} · límite ${fmtDate(p.limite, { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
              <div class="kpi" style="margin:6px 0"><div class="val num ${p.vencido ? 'neg' : ''}">${p.pendiente > 0 ? money(p.pendiente) : '✓ Pagado'}</div>
                <div class="small muted">Facturado ${money(p.facturado)}${p.aprox ? ' (aprox., sin intereses)' : ''}${p.pagos ? ' · pagaste ' + money(p.pagos) : ''}</div></div>
              ${p.lineas.length ? `<details class="more"><summary>Ver qué se factura (${p.lineas.length})</summary>${p.lineas.map(linea).join('')}</details>` : ''}
              <div class="btn-row" style="margin-top:8px">${p.pendiente > 0 ? `<button class="btn sm primary" data-pagar>💳 Pagar ${money(p.pendiente)}</button>` : ''}<button class="btn sm" data-valor>Corregir valor a pagar</button></div>
            </div>
            <p class="small muted" style="margin:0 0 6px">Próximo corte ${fmtDate(p.siguienteCorte)}: llevas ${money(p.enCurso)} en compras y cuotas.</p>
            ${p.lineasEnCurso.length ? `<details class="more"><summary>Compras del periodo actual (${p.lineasEnCurso.length})</summary>${p.lineasEnCurso.map(linea).join('')}</details>` : ''}`
            : '<div class="banner warn" style="margin:0 0 12px">Configura el día de corte y el día límite de pago para calcular cuánto pagar.</div>'}
          <p class="small muted">Se paga desde: <strong>${esc(pagoCta?.nombre || 'sin definir')}</strong> · corte día ${c.diaCorte || '—'} · pago día ${c.diaPago || '—'}</p>
          <div class="btn-row"><button class="btn sm" data-edit>✏️ Configurar tarjeta</button><button class="btn sm" data-hist>Historial</button></div>
          <div id="th"></div>`;
        $('[data-edit]', el).onclick = () => { api.close(); setTimeout(() => tarjetaEdit(c), 60); };
        $('[data-pagar]', el)?.addEventListener('click', () => lazyFin().then((f) => f.movSheet(null, { tipo: 'transferencia', cuenta: pagoCta?.nombre, destino: c.nombre, monto: p.pendiente, concepto: 'Pago tarjeta ' + c.nombre })));
        $('[data-valor]', el)?.addEventListener('click', () => corregirPago(c, p));
        $('[data-hist]', el).onclick = () => { const h = historial(c, 60); $('#th', el).innerHTML = `<div class="list" style="margin-top:10px">${h.map((m) => filaMov(m, c)).join('') || '<p class="small muted">Sin movimientos.</p>'}</div>`;
          $$('#th [data-mov]', el).forEach((b) => b.onclick = () => lazyFin().then((f) => f.movSheet(store.data.movimientos.find((m) => m.id === b.dataset.mov)))); };
      };
      render();
      off = store.on((k) => (k === 'movimientos' || k === 'ajustes') && render());
    },
    onClose() { off?.(); }
  });
}
function corregirPago(c, p) {
  openSheet({
    title: 'Valor a pagar de este periodo',
    body: `<p class="muted" style="margin-top:0">Pon el valor que dice el extracto (con intereses). Solo aplica a este periodo.</p>
      <input class="input big num" id="pv" inputmode="decimal" value="${String(p.facturado).replace('.', ',')}" autofocus>
      <label class="check"><input type="checkbox" class="switch" id="pp" ${c.pagos?.[p.ym]?.pagado ? 'checked' : ''}> Ya está pagado</label>`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>Guardar</button>`,
    onMount(el, api) {
      moneyInput($('#pv', el));
      $('[data-ok]', el).onclick = () => {
        const pagos = { ...(c.pagos || {}), [p.ym]: { valor: parseMonto($('#pv', el).value), pagado: $('#pp', el).checked } };
        saveAjustes({ cuentas: store.ajustes.cuentas.map((x) => (x.id === c.id ? { ...x, pagos } : x)) }); api.close(); toast('Guardado');
      };
    }
  });
}
export function tarjetaEdit(c) {
  const isNew = !c; c = c || { id: 'tc' + Date.now().toString(36), nombre: '', emoji: '💳', tipo: 'credito', saldoBase: 0, corte: 0, diaCorte: 15, diaPago: 5 };
  let emoji = c.emoji || '💳';
  const bancos = deTipo('banco');
  openSheet({
    title: isNew ? 'Nueva tarjeta de crédito' : 'Configurar tarjeta',
    body: `<div class="two" style="grid-template-columns:72px 1fr;align-items:end"><div class="field"><span class="lbl-t">Ícono</span><button type="button" class="avatar emo-btn big" id="te">${emoji}</button></div>
        <div class="field"><label for="tn">Nombre</label><input class="input" id="tn" value="${esc(c.nombre)}" placeholder="Ej: Visa Bancolombia, Nu" ${isNew ? 'autofocus' : ''}></div></div>
      <div class="field"><label for="tb">Banco</label><input class="input" id="tb" value="${esc(c.banco || '')}" placeholder="Ej: Bancolombia"></div>
      <div class="field"><label for="tp">Se paga desde la cuenta</label><select class="input" id="tp"><option value="">Elegir…</option>${bancos.map((b) => `<option value="${esc(b.id)}" ${b.id === c.cuentaPago ? 'selected' : ''}>${esc(b.nombre)}</option>`).join('')}</select></div>
      <div class="two"><div class="field"><label for="tc">Día de corte</label><input class="input" id="tc" type="number" min="1" max="31" inputmode="numeric" value="${c.diaCorte || ''}"></div>
        <div class="field"><label for="td">Día límite de pago</label><input class="input" id="td" type="number" min="1" max="31" inputmode="numeric" value="${c.diaPago || ''}"></div></div>
      <p class="hint" style="margin-top:-6px">Ej: corte el 15 y pago el 5 → lo que compres del 16 de un mes al 15 del siguiente se paga el 5 del mes después.</p>
      <div class="field"><label for="tq">Cupo (opcional)</label><input class="input num" id="tq" inputmode="decimal" value="${c.cupo ? String(c.cupo).replace('.', ',') : ''}"></div>
      <div class="field"><label for="td0">${isNew ? '¿Cuánto debes hoy en esta tarjeta?' : 'Deuda actual (corrige si no coincide con el banco)'}</label><input class="input num" id="td0" inputmode="decimal" value="${isNew ? '' : deudaTarjeta(c).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}" placeholder="$ 0"></div>`,
    foot: `${isNew ? '' : '<button class="btn danger" data-del>Eliminar</button>'}<button class="btn primary" data-save>Guardar</button>`,
    onMount(el, api) {
      moneyInput($('#tq', el)); moneyInput($('#td0', el));
      $('#te', el).onclick = async () => { const { pickEmoji } = await import('./editar.js'); const e = await pickEmoji(emoji); if (e) { emoji = e; $('#te', el).textContent = e; } };
      $('[data-save]', el).onclick = async () => {
        const nombre = $('#tn', el).value.trim(); if (!nombre) return toast('Escribe un nombre');
        if (store.ajustes.cuentas.some((x) => x.id !== c.id && x.nombre.toLowerCase() === nombre.toLowerCase())) return toast('Ya tienes una cuenta con ese nombre');
        const dc = Math.min(31, Math.max(1, +$('#tc', el).value || 0)), dp = Math.min(31, Math.max(1, +$('#td', el).value || 0));
        const deuda = parseMonto($('#td0', el).value);
        const rec = { ...c, nombre, emoji, tipo: 'credito', banco: $('#tb', el).value.trim(), cuentaPago: $('#tp', el).value, diaCorte: dc, diaPago: dp, cupo: parseMonto($('#tq', el).value) || undefined };
        if (isNew || Math.round(deuda * 100) !== Math.round(deudaTarjeta(c) * 100)) { rec.saldoBase = -deuda; rec.corte = Date.now(); }
        if (!isNew && nombre !== c.nombre) { const { reemplazarCuenta } = await import('./editar.js'); await reemplazarCuenta(c.nombre, nombre); }
        Object.keys(rec).forEach((k) => rec[k] === undefined && delete rec[k]);
        saveAjustes({ cuentas: isNew ? [...store.ajustes.cuentas, rec] : store.ajustes.cuentas.map((x) => (x.id === c.id ? rec : x)) });
        api.close(); toast(isNew ? `Tarjeta ${nombre} creada` : 'Tarjeta guardada');
      };
      $('[data-del]', el)?.addEventListener('click', async () => {
        if (!(await confirmSheet(`¿Eliminar ${c.nombre}?`, 'Sus compras se conservan en el historial.', 'Eliminar'))) return;
        saveAjustes({ cuentas: store.ajustes.cuentas.map((x) => (x.id === c.id ? { ...x, archivada: true } : x)) }); api.close(); toast('Tarjeta eliminada');
      });
    }
  });
}
