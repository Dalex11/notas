// Reportes de Finanzas: resumen mensual y anual con gráficos (SVG propio, sin librerías).
import { store } from './store.js';
import { esc, money, moneyHTML, moneyShort, startOfMonth, addMonths, monthName, fmtDate, relDay, DAY, cap, $, $$ } from './ui.js';

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const catEmoji = (n) => store.ajustes.categorias.find((c) => c.nombre === n)?.emoji || '🏷️';
const inRange = (t, a, b) => t >= a && t < b;
const sum = (a) => a.reduce((s, m) => s + m.monto, 0);
const pct = (a, b) => (b ? ((a - b) / Math.abs(b)) * 100 : null);
const SVGNS = 'http://www.w3.org/2000/svg';
const isVariable = (m) => m.tipo === 'gasto' && !m.fijoId && !m.anualId && m.categoria !== 'Ahorro/Inversiones';

// ---------------- Datos ----------------
function periodo(a, b) {
  const movs = store.data.movimientos.filter((m) => inRange(m.fecha, a, b));
  const ing = movs.filter((m) => m.tipo === 'ingreso'), gas = movs.filter((m) => m.tipo === 'gasto');
  const porCat = {}; gas.forEach((m) => { const k = m.categoria || 'Sin categoría'; porCat[k] = (porCat[k] || 0) + m.monto; });
  const porFuente = {}; ing.forEach((m) => { const k = m.categoria || 'Sin categoría'; porFuente[k] = (porFuente[k] || 0) + m.monto; });
  const porCuenta = {};
  movs.forEach((m) => {
    const c = (porCuenta[m.cuenta] ||= { ing: 0, gas: 0 });
    if (m.tipo === 'ingreso') c.ing += m.monto; else if (m.tipo === 'gasto') c.gas += m.monto;
    else if (m.tipo === 'transferencia') { c.gas += 0; (porCuenta[m.destino] ||= { ing: 0, gas: 0 }); }
  });
  return { movs, ing: sum(ing), gas: sum(gas), variable: sum(gas.filter(isVariable)), fijos: sum(gas.filter((m) => m.fijoId)),
    anuales: sum(gas.filter((m) => m.anualId && !m.fijoId)), ahorro: sum(gas.filter((m) => m.categoria === 'Ahorro/Inversiones' && !m.fijoId && !m.anualId)), porCat, porFuente, porCuenta, nGas: gas.length, gasList: gas };
}

// ---------------- Piezas de UI ----------------
function delta(cur, prev, { invert = false, label = 'vs. mes anterior' } = {}) {
  const p = pct(cur, prev);
  if (p === null || !isFinite(p)) return `<span class="dl muted">— sin dato anterior</span>`;
  if (Math.abs(p) < 1) return `<span class="dl muted">= igual ${label}</span>`;
  const up = p > 0; const good = invert ? !up : up;
  return `<span class="dl ${good ? 'good' : 'bad'}">${up ? '▲' : '▼'} ${Math.abs(p).toFixed(0)}% ${label}</span>`;
}
const kpi = (lbl, val, sub = '', cls = '') => `<div class="card kpi"><div class="lbl">${lbl}</div><div class="val num ${cls}">${String(val).replace(/,(\d{2})$/, '<span class="cents">,$1</span>')}</div>${sub ? `<div class="small" style="margin-top:4px">${sub}</div>` : ''}</div>`;
function insights(list) {
  return list.length ? `<section class="card insights" aria-label="Lo más importante"><h3>💡 Lo más importante</h3><ul>${list.map((t) => `<li>${t}</li>`).join('')}</ul></section>` : '';
}
function catBars(cur, prev, total, { prevLabel = 'mes anterior', limit = 10, avgDiv = 0 } = {}) {
  const rows = Object.entries(cur).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return '<p class="muted">No hay gastos en este periodo.</p>';
  const max = rows[0][1];
  const shown = rows.slice(0, limit); const rest = rows.slice(limit);
  if (rest.length) shown.push(['Otras categorías', rest.reduce((a, r) => a + r[1], 0), true]);
  return `${prev ? `<p class="catbars-hint">▲▼ comparado con ${prevLabel === 'mes anterior' ? 'el mes anterior' : prevLabel}</p>` : ''}<div class="catbars">${shown.map(([c, v, other]) => {
    const p = prev ? prev[c] || 0 : null; const d = p === null || other ? '' : p ? delta(v, p, { invert: true, label: prevLabel === 'mes anterior' ? '' : 'vs. ' + prevLabel }) : '<span class="dl muted">no hubo el periodo anterior</span>';
    return `<div class="cb" tabindex="0" data-tip="${esc(c)}|${money(v)} · ${((v / total) * 100).toFixed(1)}% del total${p ? ` · ${prevLabel}: ${money(p)}` : ''}${avgDiv ? ` · promedio ${money(v / avgDiv)}/mes` : ''}">
      <span class="cb-name">${other ? '📦' : catEmoji(c)} ${esc(c)}</span>
      <span class="cb-val num">${money(v)} <span class="faint">${((v / total) * 100).toFixed(0)}%</span></span>
      <span class="cb-track"><i style="width:${(v / max) * 100}%"></i></span>
      <span class="cb-d">${d}${avgDiv ? `<span class="faint small"> · ${money(v / avgDiv)}/mes</span>` : ''}</span></div>`;
  }).join('')}</div>`;
}
function tableView(head, rows) {
  return `<details class="more viz-table"><summary>Ver como tabla</summary><div style="overflow:auto"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${i ? 'num' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}

// ---------------- Tooltip compartido ----------------
let tipEl;
function tip(x, y, title, rows) {
  if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'viz-tip'; tipEl.setAttribute('role', 'status'); document.body.appendChild(tipEl); }
  tipEl.replaceChildren();
  const t = document.createElement('div'); t.className = 'vt-title'; t.textContent = title; tipEl.appendChild(t);
  rows.forEach(([color, name, val, dash]) => {
    const r = document.createElement('div'); r.className = 'vt-row';
    if (color) { const k = document.createElement('i'); k.style.borderTop = `2px ${dash ? 'dashed' : 'solid'} ${color}`; r.appendChild(k); }
    const v = document.createElement('strong'); v.textContent = val; r.appendChild(v);
    const n = document.createElement('span'); n.textContent = name; r.appendChild(n);
    tipEl.appendChild(r);
  });
  tipEl.hidden = false;
  const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
  tipEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px';
  tipEl.style.top = (y - h - 14 < 8 ? y + 18 : y - h - 14) + 'px';
}
const hideTip = () => tipEl && (tipEl.hidden = true);
function bindHtmlTips(root) {
  $$('[data-tip]', root).forEach((el) => {
    const show = () => { const r = el.getBoundingClientRect(); const [t, ...rest] = el.dataset.tip.split('|'); tip(r.left + r.width / 2, r.top, t, [[null, '', rest.join('|')]]); };
    el.addEventListener('pointerenter', show); el.addEventListener('focus', show);
    el.addEventListener('pointerleave', hideTip); el.addEventListener('blur', hideTip);
  });
}

// ---------------- Gráficos SVG ----------------
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); parent?.appendChild(e); return e; };
function niceMax(v) { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
const barPath = (x, y, w, h, r = 4, down = false) => {
  r = Math.min(r, w / 2, Math.abs(h));
  if (h <= 0) return '';
  return down ? `M${x},${y}h${w}v${h - r}q0,${r} -${r},${r}h-${w - 2 * r}q-${r},0 -${r},-${r}z`
    : `M${x},${y + h}v-${h - r}q0,-${r} ${r},-${r}h${w - 2 * r}q${r},0 ${r},${r}v${h - r}z`;
};
function axisY(svg, { L, R, T, H, W, max, min = 0, ticks = 4 }) {
  const g = el('g', { class: 'ax' }, svg);
  for (let i = 0; i <= ticks; i++) {
    const v = min + ((max - min) * i) / ticks; const y = T + H - ((v - min) / (max - min)) * H;
    el('line', { x1: L, x2: W - R, y1: y, y2: y, class: v === 0 ? 'zero' : 'grid' }, g);
    const t = el('text', { x: L - 6, y: y + 4, 'text-anchor': 'end' }, g); t.textContent = moneyShort(v).replace(' mil', 'k').replace(' M', 'M');
  }
}

/** Línea acumulada por día (gasto real vs. ritmo ideal) */
function drawPace(box, { days, real, ideal, today, limite }) {
  const W = box.clientWidth || 340, Hh = 220, L = 46, R = 14, T = 14, B = 26, H = Hh - T - B;
  box.replaceChildren();
  const svg = el('svg', { width: W, height: Hh, viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': `Gasto acumulado del mes: ${money(real.at(-1) || 0)}` }, box);
  const max = niceMax(Math.max(limite || 0, ...real.filter((v) => v != null), ...(ideal || []), 1) * 1.05);
  axisY(svg, { L, R, T, H, W, max });
  const x = (i) => L + (i / Math.max(1, days - 1)) * (W - L - R), y = (v) => T + H - (v / max) * H;
  const g = el('g', { class: 'ax' }, svg);
  [0, 6, 13, 20, days - 1].forEach((i) => { if (i < days) { const t = el('text', { x: x(i), y: Hh - 8, 'text-anchor': 'middle' }, g); t.textContent = i + 1; } });
  const cReal = css('--s-gas'), cIdeal = css('--text-3');
  if (limite > 0) {
    el('line', { x1: L, x2: W - R, y1: y(limite), y2: y(limite), class: 'limit' }, svg);
    const lt = el('text', { x: W - R, y: y(limite) - 6, 'text-anchor': 'end', class: 'lbl-sm' }, svg); lt.textContent = 'Disponible ' + money(limite);
  }
  if (ideal) {
    el('path', { d: ideal.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(''), fill: 'none', stroke: cIdeal, 'stroke-width': 2, 'stroke-dasharray': '5 5', 'stroke-linecap': 'round' }, svg);
  }
  const pts = real.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
  if (pts.length) {
    el('path', { d: `M${pts[0][0]},${T + H}` + pts.map((p) => `L${p[0]},${p[1]}`).join('') + `L${pts.at(-1)[0]},${T + H}z`, fill: cReal, opacity: .1 }, svg);
    el('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(''), fill: 'none', stroke: cReal, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
    const e = pts.at(-1); el('circle', { cx: e[0], cy: e[1], r: 5, fill: cReal, stroke: css('--surface'), 'stroke-width': 2 }, svg);
  }
  // crosshair
  const ch = el('line', { y1: T, y2: T + H, class: 'cross', visibility: 'hidden' }, svg);
  const dot = el('circle', { r: 5, fill: cReal, stroke: css('--surface'), 'stroke-width': 2, visibility: 'hidden' }, svg);
  const hit = el('rect', { x: L, y: T, width: W - L - R, height: H, fill: 'transparent', tabindex: 0, 'aria-label': 'Explorar por día (flechas)' }, svg);
  let cur = Math.min(today, days - 1);
  const show = (i, ev) => {
    i = Math.max(0, Math.min(days - 1, i)); cur = i;
    ch.setAttribute('x1', x(i)); ch.setAttribute('x2', x(i)); ch.setAttribute('visibility', 'visible');
    if (real[i] != null) { dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(real[i])); dot.setAttribute('visibility', 'visible'); } else dot.setAttribute('visibility', 'hidden');
    const r = svg.getBoundingClientRect();
    tip(ev?.clientX ?? r.left + x(i), r.top + T, `Día ${i + 1}`, [
      ...(real[i] != null ? [[cReal, 'gastado acumulado', money(real[i])]] : [[null, '', 'Día aún no llega']]),
      ...(ideal ? [[cIdeal, 'tu mes típico', money(ideal[i]), true]] : [])
    ]);
  };
  const idx = (ev) => Math.round(((ev.clientX - svg.getBoundingClientRect().left - L) / (W - L - R)) * (days - 1));
  hit.addEventListener('pointermove', (ev) => show(idx(ev), ev));
  hit.addEventListener('pointerdown', (ev) => show(idx(ev), ev));
  hit.addEventListener('pointerleave', () => { hideTip(); ch.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); });
  hit.addEventListener('focus', () => show(cur)); hit.addEventListener('blur', hideTip);
  hit.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(cur + 1); if (e.key === 'ArrowLeft') show(cur - 1); });
}

/** Barras agrupadas por mes: ingresos vs gastos */
function drawMonths(box, data) {
  const W = box.clientWidth || 340, Hh = 230, L = 46, R = 8, T = 12, B = 26, H = Hh - T - B;
  box.replaceChildren();
  const svg = el('svg', { width: W, height: Hh, viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Ingresos y gastos por mes' }, box);
  const max = niceMax(Math.max(1, ...data.flatMap((d) => [d.ing, d.gas])) * 1.05);
  axisY(svg, { L, R, T, H, W, max });
  const band = (W - L - R) / data.length; const bw = Math.min(14, (band - 8) / 2);
  const cI = css('--s-ing'), cG = css('--s-gas');
  data.forEach((d, i) => {
    const cx = L + band * i + band / 2;
    const g = el('g', { class: 'bar-g', tabindex: 0 }, svg);
    el('rect', { x: L + band * i, y: T, width: band, height: H, fill: 'transparent' }, g);
    const hI = (d.ing / max) * H, hG = (d.gas / max) * H;
    if (hI > 0) el('path', { d: barPath(cx - bw - 1, T + H - hI, bw, hI), fill: cI }, g);
    if (hG > 0) el('path', { d: barPath(cx + 1, T + H - hG, bw, hG), fill: cG }, g);
    const t = el('text', { x: cx, y: Hh - 8, 'text-anchor': 'middle', class: d.cur ? 'cur' : '' }, svg); t.textContent = MESES[d.m];
    const show = () => { const r = g.getBoundingClientRect(); tip(r.left + r.width / 2, r.top + T, `${cap(new Date(d.t).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }))}`,
      [[cI, 'ingresos', money(d.ing)], [cG, 'gastos', money(d.gas)], [null, d.ing - d.gas >= 0 ? 'ahorrado' : 'déficit', money(d.ing - d.gas)]]); g.classList.add('hov'); };
    g.addEventListener('pointerenter', show); g.addEventListener('focus', show); g.addEventListener('pointerdown', show);
    const out = () => { hideTip(); g.classList.remove('hov'); }; g.addEventListener('pointerleave', out); g.addEventListener('blur', out);
  });
}

/** Barras divergentes: ahorro (balance) de cada mes */
function drawBalance(box, data) {
  const W = box.clientWidth || 340, Hh = 170, L = 46, R = 8, T = 12, B = 26, H = Hh - T - B;
  box.replaceChildren();
  const svg = el('svg', { width: W, height: Hh, viewBox: `0 0 ${W} ${Hh}`, role: 'img', 'aria-label': 'Ahorro de cada mes' }, box);
  const vals = data.map((d) => d.ing - d.gas);
  const hiV = Math.max(0, ...vals), loV = Math.min(0, ...vals);
  const max = hiV > 0 ? niceMax(hiV) : 0, min = loV < 0 ? -niceMax(-loV) : 0;
  const span = (max - min) || 1;
  const y = (v) => T + H - ((v - min) / span) * H;
  const ga = el('g', { class: 'ax' }, svg);
  [...new Set([max, 0, min])].forEach((v) => {
    el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === 0 ? 'zero' : 'grid' }, ga);
    const t = el('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, ga); t.textContent = moneyShort(v).replace(' mil', 'k').replace(' M', 'M');
  });
  const band = (W - L - R) / data.length, bw = Math.min(20, band - 6);
  const cP = css('--s-pos'), cN = css('--s-neg');
  data.forEach((d, i) => {
    const v = vals[i]; const cx = L + band * i + band / 2;
    const g = el('g', { class: 'bar-g', tabindex: 0 }, svg);
    el('rect', { x: L + band * i, y: T, width: band, height: H, fill: 'transparent' }, g);
    if (d.ing || d.gas) {
      if (v >= 0) el('path', { d: barPath(cx - bw / 2, y(v), bw, y(0) - y(v)), fill: cP }, g);
      else el('path', { d: barPath(cx - bw / 2, y(0), bw, y(v) - y(0), 4, true), fill: cN }, g);
    }
    const t = el('text', { x: cx, y: Hh - 8, 'text-anchor': 'middle', class: d.cur ? 'cur' : '' }, svg); t.textContent = MESES[d.m];
    const show = () => { const r = g.getBoundingClientRect(); tip(r.left + r.width / 2, r.top + T, cap(new Date(d.t).toLocaleDateString('es-CO', { month: 'long' })),
      [[v >= 0 ? cP : cN, v >= 0 ? 'ahorrado' : 'gastaste de más', money(Math.abs(v))], [null, 'de lo que ganaste', d.ing ? ((v / d.ing) * 100).toFixed(0) + '%' : '—']]); g.classList.add('hov'); };
    g.addEventListener('pointerenter', show); g.addEventListener('focus', show); g.addEventListener('pointerdown', show);
    const out = () => { hideTip(); g.classList.remove('hov'); }; g.addEventListener('pointerleave', out); g.addEventListener('blur', out);
  });
}

let ro, currentDraw, rT;
const mq = matchMedia('(prefers-color-scheme: dark)');
mq.addEventListener?.('change', () => currentDraw?.());
function mountCharts(root, charts) {
  hideTip();
  currentDraw = () => charts.forEach(([sel, fn, data]) => { const b = $(sel, root); if (b && document.body.contains(b)) fn(b, data); });
  currentDraw();
  ro?.disconnect();
  let w = root.clientWidth;
  ro = new ResizeObserver(() => { if (root.clientWidth === w) return; w = root.clientWidth; clearTimeout(rT); rT = setTimeout(() => currentDraw(), 120); });
  ro.observe(root);
  bindHtmlTips(root);
}
export const redrawCharts = () => currentDraw?.();

// =====================================================================
// RESUMEN MENSUAL (detalle extra debajo del plan)
// =====================================================================
export function mensualHTML(m, p) {
  const fin = addMonths(m, 1), prevM = addMonths(m, -1);
  const now = Date.now(); const isNow = m === startOfMonth();
  const cur = periodo(m, fin);
  // Mes en curso: compara contra los mismos días del mes pasado (comparación justa)
  const prev = isNow ? periodo(prevM, Math.min(m, prevM + (now - m))) : periodo(prevM, m);
  const cmpLabel = isNow ? 'vs. mismos días del mes pasado' : 'vs. mes anterior';
  const days = new Date(new Date(m).getFullYear(), new Date(m).getMonth() + 1, 0).getDate();
  const elapsed = isNow ? new Date().getDate() : days;
  const daily = cur.variable / elapsed;
  const proy = isNow ? daily * days : cur.variable;
  // "Tu mes típico": gasto del día a día acumulado, promedio de los últimos 3 meses completos
  const prevs = [1, 2, 3].map((k) => addMonths(m, -k)).map((mm) => { const ff = addMonths(mm, 1); const gs = store.data.movimientos.filter((x) => isVariable(x) && x.fecha >= mm && x.fecha < ff); return gs.length ? gs : null; }).filter(Boolean);
  const ideal = prevs.length ? Array.from({ length: days }, (_, i) => prevs.reduce((a, gs) => a + gs.filter((x) => new Date(x.fecha).getDate() <= i + 1).reduce((b, x) => b + x.monto, 0), 0) / prevs.length) : null;

  // Insights
  const tips = [];
  const total = cur.gas || 1;
  const cats = Object.entries(cur.porCat).sort((a, b) => b[1] - a[1]);
  if (isNow && ideal && elapsed >= 3) {
    const tip = ideal[elapsed - 1] || 0; const dif = cur.variable - tip;
    tips.push(`Vas gastando <strong>${money(daily)}</strong> al día en el día a día: ${Math.abs(dif) < tip * 0.05 ? 'igual que en un mes normal' : dif < 0 ? `<strong class="pos">${money(-dif)} menos</strong> que en un mes normal a esta altura` : `<strong>${money(dif)} más</strong> que en un mes normal a esta altura`}.`);
  }
  if (cats[0]) {
    const [c, v] = cats[0]; const pv = prev.porCat[c] || 0;
    tips.push(`Tu mayor gasto fue <strong>${catEmoji(c)} ${esc(c)}</strong>: ${money(v)} (${((v / total) * 100).toFixed(0)}% de todo lo que gastaste)${pv ? (Math.abs(v - pv) < 1 ? ', igual que el mes pasado' : `, ${v > pv ? 'más' : 'menos'} que ${isNow ? 'a esta altura del' : 'el'} mes pasado (${money(pv)})`) : ''}.`);
  }
  const ups = Object.entries(cur.porCat).map(([c, v]) => [c, v - (prev.porCat[c] || 0)]).filter(([, d]) => d > 0).sort((a, b) => b[1] - a[1]);
  if (ups[0] && prev.gas && ups[0][0] !== cats[0]?.[0] && ups[0][0] !== 'Sin categoría') tips.push(`Donde más subiste fue en <strong>${catEmoji(ups[0][0])} ${esc(ups[0][0])}</strong>: ${money(ups[0][1])} más que ${isNow ? 'a esta altura del' : 'el'} mes pasado.`);
  const downs = Object.entries(prev.porCat).map(([c, v]) => [c, v - (cur.porCat[c] || 0)]).filter(([, d]) => d > 0).sort((a, b) => b[1] - a[1]);
  if (downs[0] && !isNow) tips.push(`Donde más ahorraste: <strong>${catEmoji(downs[0][0])} ${esc(downs[0][0])}</strong>, ${money(downs[0][1])} menos que el mes anterior.`);
  const big = cur.gasList.slice().sort((a, b) => b.monto - a.monto)[0];
  if (big) tips.push(`El gasto más grande: <strong>${esc(big.concepto || big.categoria)}</strong> por ${money(big.monto)} (${relDay(big.fecha)}).`);
  const byDay = {}; cur.gasList.filter(isVariable).forEach((g) => { const d = new Date(g.fecha).getDate(); byDay[d] = (byDay[d] || 0) + g.monto; });
  const topDay = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0];
  if (topDay) tips.push(`Tu día más caro fue el <strong>${topDay[0]}</strong>, con ${money(topDay[1])} en gastos variables.`);
  if (cur.ing && cur.gas) { const tasa = ((cur.ing - cur.gas) / cur.ing) * 100; tips.push(tasa >= 0 ? `Te quedó el <strong>${tasa.toFixed(0)}%</strong> de lo que ganaste${cur.ahorro ? `, además de ${money(cur.ahorro)} que pusiste en ahorro` : ''}.` : `Gastaste <strong class="neg">${(-tasa).toFixed(0)}% más</strong> de lo que ganaste este mes.`); }
  const rev = store.data.movimientos.filter((x) => x.revisar && inRange(x.fecha, m, fin)).length;
  if (rev) tips.push(`Tienes <strong>${rev}</strong> movimiento${rev > 1 ? 's' : ''} del banco sin categoría; categorízalos para que este resumen sea exacto.`);

  // ritmo diario acumulado
  const real = Array.from({ length: days }, () => null); let acc = 0;
  const vd = {}; cur.gasList.filter(isVariable).forEach((g) => { const d = new Date(g.fecha).getDate() - 1; vd[d] = (vd[d] || 0) + g.monto; });
  for (let i = 0; i < elapsed; i++) { acc += vd[i] || 0; real[i] = acc; }

  // ingresos por fuente
  const fuentes = Object.entries(cur.porFuente).sort((a, b) => b[1] - a[1]);
  const maxF = fuentes[0]?.[1] || 1;
  // por cuenta
  const cuentas = Object.entries(cur.porCuenta).filter(([, v]) => v.ing || v.gas);
  // composición del gasto
  const comp = [['📅 Fijos', cur.fijos], ['📆 Anuales', cur.anuales], ['🐷 Ahorro', cur.ahorro], ['🛍️ Variables', cur.variable]].filter(([, v]) => v > 0);
  const top5 = cur.gasList.slice().sort((a, b) => b.monto - a.monto).slice(0, 5);

  const html = `
  <div class="section"><h2>Resumen detallado de ${esc(monthName(m).split(' de ')[0].toLowerCase())}</h2></div>
  <div class="grid kpis">
    ${kpi('Entró', money(cur.ing), delta(cur.ing, prev.ing, { label: cmpLabel }), 'pos')}
    ${kpi('Salió', money(cur.gas), delta(cur.gas, prev.gas, { invert: true, label: cmpLabel }))}
    ${kpi(isNow ? 'Diferencia (va en)' : 'Diferencia', (cur.ing - cur.gas >= 0 ? '' : '−') + money(Math.abs(cur.ing - cur.gas)), cur.ing && !isNow ? `<span class="muted">${(((cur.ing - cur.gas) / cur.ing) * 100).toFixed(0)}% de lo que entró</span>` : '<span class="muted">el mes aún no termina</span>', isNow ? '' : cur.ing - cur.gas >= 0 ? 'pos' : 'neg')}
    ${kpi('Gasto diario promedio', money(daily), `<span class="muted">variables · ${cur.nGas} gastos en total</span>`)}
  </div>
  ${insights(tips)}
  <div class="grid cols-2" style="margin-top:12px">
    <section class="card"><div class="viz-head"><h3>Ritmo de gasto del mes</h3>
        <span class="legend"><span><i class="lk" style="border-color:var(--s-gas)"></i>Gastado (día a día)</span>${ideal ? '<span><i class="lk dash"></i>Tu mes típico</span>' : ''}</span></div>
      <p class="small muted" style="margin:2px 0 6px">${ideal ? 'Si la línea naranja va por debajo de la punteada, estás gastando menos que de costumbre.' : 'Cuando tengas un mes completo de historia verás aquí tu mes típico para comparar.'}</p>
      <div class="viz" id="vzPace"></div>
      ${tableView(['Día', 'Gastado acumulado', 'Mes típico'], real.map((v, i) => [i + 1, v == null ? '—' : money(v), ideal ? money(ideal[i]) : '—']).filter((_, i) => i < elapsed))}
    </section>
    <section class="card"><div class="viz-head"><h3>¿En qué se fue la plata?</h3></div>
      <div class="stack" role="img" aria-label="Composición del gasto">${comp.map(([n, v], i) => `<i tabindex="0" style="flex:${v};background:var(--c${i + 1})" data-tip="${esc(n)}|${money(v)} · ${((v / total) * 100).toFixed(0)}%"></i>`).join('')}</div>
      <div class="legend" style="flex-wrap:wrap;margin:8px 0 12px">${comp.map(([n, v], i) => `<span><i style="background:var(--c${i + 1})"></i>${n} <strong class="num">${((v / total) * 100).toFixed(0)}%</strong></span>`).join('')}</div>
      ${catBars(cur.porCat, prev.porCat, total, { limit: 8 })}
    </section>
  </div>
  <div class="grid cols-3" style="margin-top:12px">
    <section class="card"><h3 style="margin-bottom:8px">💼 Ingresos por fuente</h3>
      ${fuentes.length ? fuentes.map(([f, v]) => `<div class="cb" tabindex="0" data-tip="${esc(f)}|${money(v)} · ${((v / (cur.ing || 1)) * 100).toFixed(0)}% de tus ingresos"><span class="cb-name">${catEmoji(f)} ${esc(f)}</span><span class="cb-val num">${money(v)}</span>
        <span class="cb-track"><i style="width:${(v / maxF) * 100}%;background:var(--s-ing)"></i></span></div>`).join('') : '<p class="muted">Sin ingresos este mes.</p>'}
    </section>
    <section class="card"><h3 style="margin-bottom:8px">🏆 Gastos más grandes</h3>
      ${top5.length ? `<ol class="top5">${top5.map((g) => `<li><span class="grow">${catEmoji(g.categoria)} ${esc(g.concepto || g.categoria)}<span class="faint small" style="display:block">${fmtDate(g.fecha)} · ${esc(g.cuenta)}</span></span><strong class="num">${money(g.monto)}</strong></li>`).join('')}</ol>` : '<p class="muted">Sin gastos.</p>'}
    </section>
    <section class="card"><h3 style="margin-bottom:8px">🏦 Por cuenta</h3>
      ${cuentas.length ? `<table class="mini"><thead><tr><th></th><th>Entró</th><th>Salió</th></tr></thead><tbody>${cuentas.map(([c, v]) => `<tr><td>${esc(c)}</td><td class="num pos">${money(v.ing)}</td><td class="num">${money(v.gas)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin movimientos.</p>'}
    </section>
  </div>`;
  return { html, mount: (root) => mountCharts(root, [['#vzPace', drawPace, { days, real, ideal, today: elapsed - 1, limite: 0 }]]) };
}

// =====================================================================
// RESUMEN ANUAL
// =====================================================================
export function anualHTML(year) {
  const a = new Date(year, 0, 1).getTime(), b = new Date(year + 1, 0, 1).getTime();
  const cur = periodo(a, b), prev = periodo(new Date(year - 1, 0, 1).getTime(), a);
  const nowY = new Date().getFullYear();
  const lastM = year === nowY ? new Date().getMonth() : 11;
  const months = Array.from({ length: 12 }, (_, i) => { const t = new Date(year, i, 1).getTime(); const s = periodo(t, addMonths(t, 1)); return { m: i, t, ing: s.ing, gas: s.gas, porCat: s.porCat, cur: year === nowY && i === lastM }; });
  const completo = (i) => year < nowY || i < new Date().getMonth(); // el mes en curso aún no termina
  const activos = months.filter((x, i) => i <= lastM && completo(i) && (x.ing || x.gas));
  const nAct = Math.max(1, activos.length);
  const total = cur.gas || 1;
  const tasa = cur.ing ? ((cur.ing - cur.gas) / cur.ing) * 100 : 0;

  // anuales y fijos
  const anuales = store.data.anuales;
  const pagA = anuales.filter((x) => x.estado === 'pagado'), penA = anuales.filter((x) => x.estado !== 'pagado').sort((x, y) => x.vence - y.vence);
  const totA = anuales.reduce((s, x) => s + (+x.valor || 0), 0), pagadoA = pagA.reduce((s, x) => s + (+x.valorPagado || +x.valor || 0), 0);
  const fijos = store.data.fijos.filter((f) => f.activo !== false);
  const fijoRows = fijos.map((f) => {
    const meses = Array.from({ length: lastM + 1 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter((k) => (!f.desde || k >= f.desde) && f.estados?.[k] !== 'omitido');
    const pag = meses.filter((k) => f.estados?.[k] === 'pagado').length;
    return { f, pag, tot: meses.length };
  });
  const cumpl = fijoRows.reduce((s, r) => s + r.pag, 0) / Math.max(1, fijoRows.reduce((s, r) => s + r.tot, 0));

  // insights
  const tips = [];
  if (cur.ing) tips.push(tasa >= 0 ? `En ${year} te quedó el <strong>${tasa.toFixed(0)}%</strong> de lo que ganaste: <strong class="pos">${money(cur.ing - cur.gas)}</strong>.` : `En ${year} gastaste <strong class="neg">${money(cur.gas - cur.ing)}</strong> más de lo que ganaste.`);
  if (activos.length > 1) {
    const best = activos.slice().sort((x, y) => (y.ing - y.gas) - (x.ing - x.gas))[0];
    const worst = activos.slice().sort((x, y) => y.gas - x.gas)[0];
    tips.push(`Tu mejor mes fue <strong>${cap(new Date(best.t).toLocaleDateString('es-CO', { month: 'long' }))}</strong> (te quedaron ${money(best.ing - best.gas)}). El mes en que más gastaste fue <strong>${cap(new Date(worst.t).toLocaleDateString('es-CO', { month: 'long' }))}</strong> con ${money(worst.gas)}.`);
  }
  const cats = Object.entries(cur.porCat).sort((x, y) => y[1] - x[1]);
  if (cats[0]) tips.push(`Tu categoría #1 del año es <strong>${catEmoji(cats[0][0])} ${esc(cats[0][0])}</strong>: ${money(cats[0][1])}, unos <strong>${money(cats[0][1] / nAct)}</strong> al mes.`);
  const sumA = (k) => activos.reduce((t, x) => t + x[k], 0);
  if (activos.length) tips.push(`En promedio ganas <strong>${money(sumA('ing') / nAct)}</strong> y gastas <strong>${money(sumA('gas') / nAct)}</strong> al mes (${nAct} mes${nAct > 1 ? 'es' : ''} completo${nAct > 1 ? 's' : ''}).`);
  if (prev.gas && year === nowY) tips.push(`Comparado con ${year - 1}, tu gasto mensual promedio ${cur.gas / nAct > prev.gas / 12 ? 'subió' : 'bajó'}.`);
  if (penA.length) tips.push(`Te faltan <strong>${penA.length}</strong> gastos anuales por <strong>${money(penA.reduce((s, x) => s + (+x.valor || 0), 0))}</strong>; el próximo es ${esc(penA[0].nombre)} (${fmtDate(penA[0].vence, { day: 'numeric', month: 'long' })}).`);
  if (fijoRows.length) tips.push(`Pagaste el <strong>${(cumpl * 100).toFixed(0)}%</strong> de tus gastos fijos a tiempo en lo que va del año.`);

  // heatmap categorías x mes (secuencial azul)
  const topCats = cats.slice(0, 8).map(([c]) => c);
  const hv = topCats.flatMap((c) => months.map((x) => x.porCat[c] || 0)); const hmax = Math.max(1, ...hv);
  const steps = ['var(--h1)', 'var(--h2)', 'var(--h3)', 'var(--h4)', 'var(--h5)'];
  const cell = (v) => (v ? steps[Math.min(4, Math.floor((v / hmax) * 5))] : 'transparent');
  const olderNeeded = store.mode === 'cloud' && !store.olderLoaded && store._movWindow && store._movWindow > a;

  const html = `
  ${olderNeeded ? `<div class="banner" style="margin:0 0 12px"><span>📂</span><span class="grow">Para ver ${year} completo carga tus movimientos antiguos.</span><button class="btn sm" id="loadOlderY">Cargar</button></div>` : ''}
  <div class="grid kpis">
    ${kpi(`Ingresos ${year}`, money(cur.ing), delta(cur.ing, prev.ing, { label: `vs. ${year - 1}` }), 'pos')}
    ${kpi(`Gastos ${year}`, money(cur.gas), delta(cur.gas, prev.gas, { invert: true, label: `vs. ${year - 1}` }))}
    ${kpi('Te quedó', money(cur.ing - cur.gas), cur.ing ? `<span class="muted">tasa de ahorro ${tasa.toFixed(0)}%</span>` : '', cur.ing - cur.gas >= 0 ? 'pos' : 'neg')}
    ${kpi('Gasto mensual promedio', money(activos.reduce((t, x) => t + x.gas, 0) / nAct), `<span class="muted">ingreso promedio ${money(activos.reduce((t, x) => t + x.ing, 0) / nAct)}</span>`)}
  </div>
  ${insights(tips)}
  <section class="card" style="margin-top:12px"><div class="viz-head"><h3>Ingresos vs. gastos por mes</h3>
      <span class="legend"><span><i style="background:var(--s-ing)"></i>Ingresos</span><span><i style="background:var(--s-gas)"></i>Gastos</span></span></div>
    <div class="viz" id="vzMonths"></div>
    ${tableView(['Mes', 'Ingresos', 'Gastos', 'Balance'], months.map((x) => [MESES[x.m], money(x.ing), money(x.gas), money(x.ing - x.gas)]))}
  </section>
  <div class="grid cols-2" style="margin-top:12px">
    <section class="card"><div class="viz-head"><h3>¿Cuánto te quedó cada mes?</h3>
        <span class="legend"><span><i style="background:var(--s-pos)"></i>Ahorraste</span><span><i style="background:var(--s-neg)"></i>Gastaste de más</span></span></div>
      <div class="viz" id="vzBal"></div></section>
    <section class="card"><h3 style="margin-bottom:8px">Gastos por categoría en ${year}</h3>${catBars(cur.porCat, prev.gas ? prev.porCat : null, total, { prevLabel: String(year - 1), limit: 10, avgDiv: nAct })}</section>
  </div>
  ${topCats.length ? `<section class="card" style="margin-top:12px"><div class="viz-head"><h3>Mapa de calor: categoría por mes</h3>
      <span class="legend"><span>menos</span>${steps.map((s) => `<i style="background:${s}"></i>`).join('')}<span>más</span></span></div>
    <p class="small muted" style="margin:2px 0 10px">Entre más oscuro, más gastaste. Toca una celda para ver el valor.</p>
    <div class="heat" style="--cols:12" role="table" aria-label="Gasto por categoría y mes">
      <span></span>${MESES.map((mm) => `<span class="hm-h" role="columnheader">${mm[0]}</span>`).join('')}
      ${topCats.map((c) => `<span class="hm-c" role="rowheader">${catEmoji(c)} ${esc(c)}</span>${months.map((x) => { const v = x.porCat[c] || 0; return `<span class="hm-v" role="cell" tabindex="0" style="background:${cell(v)}" data-tip="${esc(c)} · ${MESES[x.m]}|${v ? money(v) : 'sin gastos'}"></span>`; }).join('')}`).join('')}
    </div></section>` : ''}
  <div class="grid cols-2" style="margin-top:12px">
    <section class="card"><h3 style="margin-bottom:6px">📆 Gastos anuales</h3>
      <div style="display:flex;justify-content:space-between" class="small"><span class="muted">Pagado</span><strong class="num">${money(pagadoA)} de ${money(totA)}</strong></div>
      <div class="bar"><i style="width:${totA ? Math.min(100, (pagadoA / totA) * 100) : 0}%;background:var(--ok)"></i></div>
      ${penA.length ? `<p class="small muted" style="margin:12px 0 4px;font-weight:700">Próximos</p>${penA.slice(0, 4).map((x) => `<div class="hbar" style="grid-template-columns:1fr auto"><span>${catEmoji(x.categoria)} ${esc(x.nombre)} <span class="faint small">· ${fmtDate(x.vence)}</span></span><span class="num">${money(x.valor)}</span></div>`).join('')}` : '<p class="small muted">✓ Todo pagado.</p>'}
    </section>
    <section class="card"><h3 style="margin-bottom:6px">📅 Cumplimiento de gastos fijos</h3>
      <div style="display:flex;justify-content:space-between" class="small"><span class="muted">Meses pagados</span><strong class="num">${(cumpl * 100).toFixed(0)}%</strong></div>
      <div class="bar"><i style="width:${cumpl * 100}%;background:var(--ok)"></i></div>
      <div style="margin-top:10px">${fijoRows.sort((x, y) => x.pag / (x.tot || 1) - y.pag / (y.tot || 1)).slice(0, 6).map((r) => `<div class="hbar" style="grid-template-columns:1fr auto"><span>${catEmoji(r.f.categoria)} ${esc(r.f.nombre)}</span><span class="num small ${r.pag < r.tot ? 'neg' : 'pos'}">${r.pag}/${r.tot} ${r.pag < r.tot ? '⚠' : '✓'}</span></div>`).join('')}</div>
    </section>
  </div>`;
  return { html, mount: (root) => mountCharts(root, [['#vzMonths', drawMonths, months], ['#vzBal', drawBalance, months]]) };
}
