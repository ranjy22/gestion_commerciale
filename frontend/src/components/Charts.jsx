import { useState } from 'react';
import { money, num, qty } from '../utils/format';

/**
 * Histogramme d'une seule série (chiffre d'affaires par jour).
 * Une série -> pas de légende (le titre la nomme). Barres fines à extrémité arrondie,
 * grille discrète, info-bulle au survol avec une zone de survol plus large que la barre.
 */
export function DailyBarChart({ points, height = 220 }) {
  const [hover, setHover] = useState(null);
  if (!points?.length) return <div className="empty">Aucune donnée</div>;

  const W = 720;
  const pad = { top: 12, right: 8, bottom: 26, left: 64 };
  const innerW = W - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(...points.map((p) => Number(p.revenue)), 1);
  const nice = niceMax(max);
  const step = innerW / points.length;
  const barW = Math.max(2, Math.min(28, step - 2)); // 2px d'écart minimum entre barres
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * nice);
  const labelEvery = Math.ceil(points.length / 10);
  const y = (v) => pad.top + innerH - (v / nice) * innerH;

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label="Chiffre d'affaires par jour">
        <g className="axis">
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid-line" x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} />
              <text x={pad.left - 8} y={y(t) + 4} textAnchor="end">{compact(t)}</text>
            </g>
          ))}
          {points.map((p, i) => i % labelEvery === 0 && (
            <text key={p.date} x={pad.left + i * step + step / 2} y={height - 8} textAnchor="middle">
              {p.date.slice(8, 10)}/{p.date.slice(5, 7)}
            </text>
          ))}
        </g>
        {points.map((p, i) => {
          const v = Number(p.revenue);
          const x = pad.left + i * step + (step - barW) / 2;
          const h = Math.max(0, (v / nice) * innerH);
          const r = Math.min(4, barW / 2, h);
          return (
            <g key={p.date} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect className="bar-hit" x={pad.left + i * step} y={pad.top} width={step} height={innerH} />
              {h > 0 && <path className={`bar ${hover === i ? 'hover' : ''}`} d={roundedTop(x, y(v), barW, h, r)} />}
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <div className="tooltip" style={{
          left: `${((pad.left + hover * step + step / 2) / W) * 100}%`,
          top: `${(y(Number(points[hover].revenue)) / height) * 100}%`,
        }}>
          <strong>{new Date(points[hover].date).toLocaleDateString('fr-FR')}</strong>
          {money(points[hover].revenue)} · {points[hover].count} vente(s)
        </div>
      )}
      <details className="mt">
        <summary className="muted">Voir les données en tableau</summary>
        <table>
          <thead><tr><th>Date</th><th className="num">Ventes</th><th className="num">Chiffre d'affaires</th></tr></thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.date}><td>{new Date(p.date).toLocaleDateString('fr-FR')}</td><td className="num">{p.count}</td><td className="num">{money(p.revenue)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** Classement horizontal (produits les plus vendus, ventes par vendeur...) : libellés directs. */
export function HBarList({ items, valueKey, labelKey, format = money, subKey }) {
  if (!items?.length) return <div className="empty">Aucune donnée</div>;
  const max = Math.max(...items.map((i) => Number(i[valueKey])), 1);
  return (
    <div>
      {items.map((it, idx) => (
        <div className="hbar" key={idx} title={`${it[labelKey]} : ${format(it[valueKey])}`}>
          <div className="hbar-label">{it[labelKey]}{subKey && <span className="muted"> · {qty(it[subKey])}</span>}</div>
          <div className="hbar-track"><div className="hbar-fill" style={{ width: `${(Number(it[valueKey]) / max) * 100}%` }} /></div>
          <div className="hbar-value">{format(it[valueKey])}</div>
        </div>
      ))}
    </div>
  );
}

function roundedTop(x, y, w, h, r) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function compact(v) {
  if (v >= 1e9) return `${num(v / 1e9)} Md`;
  if (v >= 1e6) return `${num(v / 1e6)} M`;
  if (v >= 1e3) return `${num(v / 1e3)} k`;
  return num(v);
}
