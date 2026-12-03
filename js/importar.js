// Importa tu Excel "Finanzas.xlsx" (Historial, Gastos Mensuales, Gastos Anuales, Balance Cuentas, Listas).
import { store, batchSet, saveAjustes, DEFAULT_AJUSTES } from './store.js';
import { openSheet, toast, money, esc, $ } from './ui.js';

const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';
const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const norm = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export async function parseWorkbook(buf, XLSX) {
  XLSX = XLSX.read ? XLSX : XLSX.default;
  const wb = XLSX.read(buf, { type: 'array', cellDates: false });
  const sheet = (kw) => { const n = wb.SheetNames.find((x) => norm(x).includes(kw)); return n ? XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }) : null; };
  const toDate = (v, h = 12) => {
    if (v == null || v === '') return null;
    if (typeof v === 'number') { const u = new Date(Date.UTC(1899, 11, 30) + Math.round(v * 864e5)); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), h).getTime(); }
    const m = String(v).match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (m) return new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1], h).getTime();
    const t = Date.parse(v); return isNaN(t) ? null : t;
  };
  const header = (rows, ...need) => {
    const i = rows.findIndex((r) => need.every((n) => r.some((c) => norm(c) === n)));
    if (i < 0) return null;
    const idx = {}; rows[i].forEach((c, j) => { if (c != null) idx[norm(c)] = j; });
    return { i, idx };
  };
  const out = { movimientos: [], fijos: [], anuales: [], cuentas: [], categorias: [], metaAhorro: null };

  // ---- Gastos mensuales
  const gm = sheet('gastos mensuales');
  if (gm) {
    const h = header(gm, 'descripcion', 'valor esperado');
    const year = Number((gm.flat().find((c) => /20\d\d/.test(String(c ?? ''))) + '').match(/20\d\d/)?.[0]) || new Date().getFullYear();
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    if (h) for (const r of gm.slice(h.i + 1)) {
      const nombre = r[h.idx['descripcion']]; if (!nombre) continue;
      const estados = {}; let desde = null;
      meses.forEach((m, k) => { const col = h.idx[m]; const v = norm(r[col]); const key = `${year}-${String(k + 1).padStart(2, '0')}`; if (v) { desde = desde || key; if (v === 'pagado') estados[key] = 'pagado'; } });
      out.fijos.push({ id: 'xlf_' + slug(nombre), nombre: String(nombre).trim(), categoria: r[h.idx['categoria']] || 'Otros', cuenta: r[h.idx['cuenta']] || 'Bancolombia',
        valor: Number(r[h.idx['valor esperado']]) || 0, dia: Number(r[h.idx['dia de pago']]) || 1, estados, ...(desde ? { desde } : {}) });
    }
  }
  // ---- Gastos anuales
  const ga = sheet('gastos anuales');
  if (ga) {
    const h = header(ga, 'descripcion', 'fecha vencimiento');
    if (h) for (const r of ga.slice(h.i + 1)) {
      const nombre = r[h.idx['descripcion']]; if (!nombre) continue;
      const pagado = norm(r[h.idx['estado']]) === 'pagado';
      const a = { id: 'xla_' + slug(nombre), nombre: String(nombre).trim(), categoria: r[h.idx['categoria']] || 'Otros', cuenta: r[h.idx['cuenta']] || 'Bancolombia',
        valor: Number(r[h.idx['valor']]) || 0, vence: toDate(r[h.idx['fecha vencimiento']], 9) || Date.now(), estado: pagado ? 'pagado' : 'pendiente' };
      if (pagado && r[h.idx['fecha de pago']]) a.fechaPago = toDate(r[h.idx['fecha de pago']]);
      if (pagado && r[h.idx['valor pagado']]) a.valorPagado = Number(r[h.idx['valor pagado']]);
      out.anuales.push(a);
    }
  }
  // ---- Historial
  const hi = sheet('historial');
  if (hi) {
    const h = header(hi, 'fecha', 'tipo', 'valor');
    const byName = (list, n) => n && list.find((x) => norm(x.nombre) === norm(n))?.id;
    if (h) hi.slice(h.i + 1).forEach((r, k) => {
      const fecha = toDate(r[h.idx['fecha']]); const monto = Number(r[h.idx['valor']]); if (!fecha || !monto) return;
      const tipo = norm(r[h.idx['tipo']]).startsWith('ing') ? 'ingreso' : 'gasto';
      const concepto = String(r[h.idx['descripcion']] ?? '').trim();
      const m = { fecha, tipo, monto: Math.abs(monto), concepto, categoria: r[h.idx['categoria']] || 'Otros', cuenta: r[h.idx['cuenta']] || 'Bancolombia', fuente: 'excel' };
      const fijoId = byName(out.fijos, r[h.idx['gasto mensual']]); if (fijoId) m.fijoId = fijoId;
      const anualId = byName(out.anuales, r[h.idx['gasto anual']]); if (anualId) m.anualId = anualId;
      m.id = 'xl_' + hash(`${k}|${fecha}|${monto}|${concepto}`);
      out.movimientos.push(m);
    });
  }
  // ---- Cuentas
  const bc = sheet('balance cuentas');
  const corte = out.movimientos.length ? Math.min(...out.movimientos.map((m) => m.fecha)) - 1 : 0;
  if (bc) {
    const h = header(bc, 'cuenta', 'saldo inicial');
    if (h) for (const r of bc.slice(h.i + 1)) {
      const n = r[h.idx['cuenta']]; if (!n || norm(n) === 'total') continue;
      const def = DEFAULT_AJUSTES.cuentas.find((c) => norm(c.nombre) === norm(n));
      out.cuentas.push({ id: def?.id || slug(n), nombre: String(n).trim(), emoji: def?.emoji || '🏦', saldoBase: Number(r[h.idx['saldo inicial']]) || 0, corte });
    }
  }
  // ---- Categorías (pestaña Listas)
  const li = sheet('listas');
  if (li) {
    const h = header(li, 'categorias');
    if (h) li.slice(h.i + 1).map((r) => r[h.idx['categorias']]).filter(Boolean).forEach((n) => {
      out.categorias.push({ nombre: String(n).trim(), emoji: DEFAULT_AJUSTES.categorias.find((c) => norm(c.nombre) === norm(n))?.emoji || '🏷️' });
    });
  }
  // ---- Meta de ahorro (celda "Ahorro" en Registro)
  const rg = sheet('registro');
  if (rg) for (let i = 0; i < rg.length - 1 && out.metaAhorro == null; i++) {
    const j = rg[i].findIndex((c) => norm(c) === 'ahorro'); if (j >= 0 && typeof rg[i + 1][j] === 'number') out.metaAhorro = rg[i + 1][j];
  }
  return out;
}

export function importSheet() {
  openSheet({
    title: 'Importar desde Excel',
    body: `<p class="muted" style="margin-top:0">Elige tu archivo <strong>Finanzas.xlsx</strong>. Se importan el historial, los gastos mensuales y anuales, los saldos iniciales y las categorías. Puedes repetirlo sin crear duplicados.</p>
      <label class="btn block" style="margin-bottom:12px"><input type="file" id="xf" accept=".xlsx,.xls" class="sr">📂 Elegir archivo</label>
      <div id="xprev"></div>`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" id="xgo" disabled>Importar</button>`,
    onMount(el, api) {
      let data;
      $('#xf', el).onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        $('#xprev', el).innerHTML = '<div class="boot" style="min-height:80px"><div class="spinner"></div></div>';
        try {
          const XLSX = await import(XLSX_URL);
          data = await parseWorkbook(await f.arrayBuffer(), XLSX);
          const ing = data.movimientos.filter((m) => m.tipo === 'ingreso').reduce((a, m) => a + m.monto, 0), gas = data.movimientos.filter((m) => m.tipo === 'gasto').reduce((a, m) => a + m.monto, 0);
          $('#xprev', el).innerHTML = `<div class="list">
            <div class="row"><span class="avatar">📒</span><span class="grow"><span class="title">${data.movimientos.length} movimientos</span><span class="sub">+${money(ing)} · −${money(gas)}</span></span></div>
            <div class="row"><span class="avatar">📅</span><span class="grow"><span class="title">${data.fijos.length} gastos mensuales</span><span class="sub">${esc(data.fijos.map((x) => x.nombre).slice(0, 4).join(', '))}…</span></span></div>
            <div class="row"><span class="avatar">📆</span><span class="grow"><span class="title">${data.anuales.length} gastos anuales</span></span></div>
            <div class="row"><span class="avatar">💰</span><span class="grow"><span class="title">${data.cuentas.length} cuentas · ${data.categorias.length} categorías</span>${data.metaAhorro ? `<span class="sub">Meta de ahorro: ${money(data.metaAhorro)}</span>` : ''}</span></div></div>`;
          $('#xgo', el).disabled = !data.movimientos.length && !data.fijos.length;
        } catch (err) { console.error(err); $('#xprev', el).innerHTML = `<p class="neg">No pude leer el archivo: ${esc(err.message)}</p>`; }
      };
      $('#xgo', el).onclick = async (e) => {
        e.target.disabled = true; e.target.textContent = 'Importando…';
        try {
          const patch = {};
          if (data.cuentas.length) patch.cuentas = data.cuentas;
          if (data.categorias.length) patch.categorias = data.categorias;
          if (data.metaAhorro) patch.metaAhorro = data.metaAhorro;
          await saveAjustes(patch);
          const strip = (a) => a.map((x) => ({ ...x, creado: Date.now() }));
          await batchSet('fijos', strip(data.fijos)); await batchSet('anuales', strip(data.anuales)); await batchSet('movimientos', strip(data.movimientos));
          api.close(); toast(`✓ Importados ${data.movimientos.length} movimientos`); location.hash = '#/fin';
        } catch (err) { toast('Error al importar: ' + err.message); e.target.disabled = false; e.target.textContent = 'Reintentar'; }
      };
    }
  });
}

export function exportar(kind) {
  const dl = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const d = new Date().toISOString().slice(0, 10);
  if (kind === 'json') dl(`mi-panel-respaldo-${d}.json`, JSON.stringify({ ajustes: store.ajustes, ...store.data }, null, 1), 'application/json');
  else {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Fecha', 'Tipo', 'Cuenta', 'Destino', 'Categoría', 'Descripción', 'Valor', 'Origen']].concat(store.data.movimientos.slice().sort((a, b) => a.fecha - b.fecha)
      .map((m) => [new Date(m.fecha).toLocaleString('es-CO'), m.tipo, m.cuenta, m.destino || '', m.categoria, m.concepto, String(m.monto).replace('.', ','), m.fuente]));
    dl(`movimientos-${d}.csv`, '﻿' + rows.map((r) => r.map(q).join(';')).join('\r\n'), 'text/csv');
  }
}
