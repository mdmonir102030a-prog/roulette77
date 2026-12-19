export type Candle = { t: string; o: number; h: number; l: number; c: number };
export type Sensitivity = "conservative" | "balanced" | "exploratory";
export const THRESHOLD: Record<Sensitivity, number> = { conservative: 3, balanced: 2, exploratory: 1 };

function ema(v: number[], p: number): number[] {
  const k = 2 / (p + 1);
  const out: number[] = [];
  v.forEach((x, i) => out.push(i === 0 ? x : x * k + out[i - 1] * (1 - k)));
  return out;
}
function rsi(c: number[], p = 14): number[] {
  const out: number[] = new Array(c.length).fill(NaN);
  let g = 0, l = 0;
  for (let i = 1; i < c.length; i++) {
    const d = c[i] - c[i - 1];
    const gain = Math.max(d, 0), loss = Math.max(-d, 0);
    if (i <= p) { g += gain; l += loss; if (i === p) { g /= p; l /= p; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } }
    else { g = (g * (p - 1) + gain) / p; l = (l * (p - 1) + loss) / p; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
  }
  return out;
}
function bollPctB(c: number[], p = 20): number[] {
  return c.map((x, i) => {
    if (i < p - 1) return NaN;
    const w = c.slice(i - p + 1, i + 1);
    const m = w.reduce((a, b) => a + b, 0) / p;
    const sd = Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / p);
    return sd === 0 ? NaN : (x - (m - 2 * sd)) / (4 * sd);
  });
}

export type Vote = { name: string; v: -1 | 0 | 1 };
export type Analysis = {
  direction: "UP" | "DOWN" | "NO TRADE"; net: number; votes: Vote[]; reason?: string;
  hits: number; samples: number; hitRate: number | null; evidence: "insufficient" | "weak" | "descriptive";
  caution: boolean;
};

function votesAt(i: number, c: number[], e9: number[], e21: number[], r: number[], hist: number[], b: number[]): Vote[] {
  const s = (x: number, up: boolean, dn: boolean): -1 | 0 | 1 => (up ? 1 : dn ? -1 : 0);
  return [
    { name: "EMA 9/21", v: s(0, e9[i] > e21[i], e9[i] < e21[i]) },
    { name: "RSI 14", v: s(0, r[i] < 30, r[i] > 70) },
    { name: "MACD hist", v: s(0, hist[i] > 0, hist[i] < 0) },
    { name: "Bollinger %B", v: s(0, b[i] < 0.1, b[i] > 0.9) },
    { name: "Momentum 5", v: i >= 5 ? s(0, c[i] > c[i - 5], c[i] < c[i - 5]) : 0 },
  ];
}

export function analyze(candles: Candle[], sens: Sensitivity): Analysis {
  const empty = { net: 0, votes: [] as Vote[], hits: 0, samples: 0, hitRate: null, evidence: "insufficient" as const, caution: false };
  if (candles.length < 60) return { direction: "NO TRADE", reason: "Not enough candles", ...empty };
  const c = candles.map((x) => x.c);
  const e9 = ema(c, 9), e21 = ema(c, 21);
  const e12 = ema(c, 12), e26 = ema(c, 26);
  const macd = e12.map((x, i) => x - e26[i]);
  const sig = ema(macd, 9);
  const hist = macd.map((x, i) => x - sig[i]);
  const r = rsi(c), b = bollPctB(c);
  const th = THRESHOLD[sens];
  const decide = (votes: Vote[]) => {
    const net = votes.reduce((a, x) => a + x.v, 0);
    return { net, dir: net === 0 || Math.abs(net) < th ? null : net > 0 ? 1 : -1 };
  };
  let hits = 0, samples = 0;
  for (let i = 30; i < c.length - 1; i++) {
    const { dir } = decide(votesAt(i, c, e9, e21, r, hist, b));
    if (dir === null || c[i + 1] === c[i]) continue;
    samples++;
    if ((c[i + 1] > c[i] ? 1 : -1) === dir) hits++;
  }
  const last = c.length - 1;
  const votes = votesAt(last, c, e9, e21, r, hist, b);
  const { net, dir } = decide(votes);
  const recent = c.slice(-20);
  const flat = Math.max(...recent) === Math.min(...recent);
  const hitRate = samples ? hits / samples : null;
  const evidence = samples < 30 ? "insufficient" : hitRate! < 0.52 ? "weak" : "descriptive";
  const base = { net, votes, hits, samples, hitRate, evidence } as const;
  if (flat) return { direction: "NO TRADE", reason: "Zero volatility", caution: false, ...base };
  if (dir === null) return { direction: "NO TRADE", reason: net === 0 ? "Tied vote" : "Not enough agreeing indicators", caution: false, ...base };
  return { direction: dir === 1 ? "UP" : "DOWN", caution: evidence !== "descriptive", ...base };
}
