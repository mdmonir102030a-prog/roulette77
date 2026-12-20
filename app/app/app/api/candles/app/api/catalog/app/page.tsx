"use client";
import { useEffect, useRef, useState } from "react";
import { BOT } from "../lib/config";
import { analyze, Analysis, Candle, Sensitivity } from "../lib/indicators";

type Item = { symbol: string; name: string; exchange: string; type: string };
type Row = { time: string; asset: string; tf: string; dir: string; note: string };
const IV_MS: Record<string, number> = { "1min": 6e4, "5min": 3e5, "15min": 9e5, "30min": 18e5, "1h": 36e5, "4h": 144e5, "1day": 864e5 };
const QUICK: Item[] = ["EUR/USD", "GBP/USD", "USD/JPY", "AUD/USD", "USD/CAD", "USD/CHF", "NZD/USD"].map((s) => ({ symbol: s, name: s, exchange: "", type: "forex" }));
const TYPES = ["forex", "stocks", "crypto", "etf", "indices", "commodities"];
const parseT = (t: string) => Date.parse((t.includes(" ") ? t.replace(" ", "T") : t + "T00:00:00") + "Z");

export default function Page() {
  const real = BOT.mode === "real";
  const [now, setNow] = useState<number>(0);
  const [key, setKey] = useState("");
  const [showSet, setShowSet] = useState(false);
  const [items, setItems] = useState<Item[]>(QUICK);
  const [type, setType] = useState("forex");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Item>(QUICK[0]);
  const [iv, setIv] = useState("1min");
  const [sens, setSens] = useState<Sensitivity>("balanced");
  const [res, setRes] = useState<(Analysis & { demo?: boolean }) | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [cool, setCool] = useState(0);
  const [hist, setHist] = useState<Row[]>([]);
  const cache = useRef<Record<string, Candle[]>>({});

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); setNow(Date.now()); return () => clearInterval(t); }, []);
  useEffect(() => { try { setKey(sessionStorage.getItem("td_key") || ""); } catch {} }, []);
  const saveKey = (v: string) => { setKey(v); try { sessionStorage.setItem("td_key", v); } catch {} };
  const coolLeft = Math.max(0, Math.ceil((cool - now) / 1000));

  async function api(path: string) {
    const r = await fetch(path, { headers: { "x-api-key": key } });
    const j = await r.json();
    if (r.status === 429) setCool(Date.now() + 60000);
    if (!r.ok) throw new Error(j.error || "Request failed");
    return j;
  }
  async function loadCatalog(t: string, query = "") {
    setErr("");
    try { const j = await api(query ? `/api/catalog?q=${encodeURIComponent(query)}` : `/api/catalog?type=${t}`); setItems(j.items); if (j.items[0]) setSel(j.items[0]); }
    catch (e: any) { setErr(e.message); }
  }

  function push(a: Analysis, extra = "") {
    setHist((h) => [{ time: new Date().toISOString().slice(11, 19) + " UTC", asset: sel.symbol, tf: iv, dir: a.direction, note: extra || a.reason || "" }, ...h].slice(0, 20));
  }

  async function run() {
    setErr("");
    if (!real) {
      const d = Math.random() < 0.5 ? "UP" : "DOWN";
      const a = { direction: d, net: 0, votes: [], hits: 0, samples: 0, hitRate: null, evidence: "insufficient", caution: false, demo: true } as Analysis & { demo: boolean };
      setRes(a); push(a, "DEMO / RANDOM 50/50"); return;
    }
    if (!key) { setShowSet(true); setErr("Add your Twelve Data key in Settings first."); return; }
    if (coolLeft > 0) { setErr(`Rate limit cooldown: wait ${coolLeft}s.`); return; }
    setBusy(true);
    try {
      const ck = `${sel.symbol}|${sel.exchange}|${iv}`;
      let candles = cache.current[ck];
      const fresh = candles && parseT(candles[candles.length - 1].t) + IV_MS[iv] > Date.now();
      if (!fresh) {
        const j = await api(`/api/candles?symbol=${encodeURIComponent(sel.symbol)}&interval=${iv}${sel.exchange ? `&exchange=${encodeURIComponent(sel.exchange)}` : ""}`);
        candles = j.candles as Candle[];
        if (!candles.length) throw new Error("No candles returned for this instrument/plan.");
        cache.current[ck] = candles;
      }
      const lastT = parseT(candles[candles.length - 1].t);
      if (!Number.isFinite(lastT) || lastT + 2 * IV_MS[iv] < Date.now()) {
        const a = { direction: "NO TRADE", reason: "Stale data (market closed or feed delayed)", net: 0, votes: [], hits: 0, samples: 0, hitRate: null, evidence: "insufficient", caution: false } as Analysis;
        setRes(a); push(a); return;
      }
      const a = analyze(candles, sens); setRes(a); push(a, a.caution && a.direction !== "NO TRADE" ? "CAUTION" : "");
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  const cls = res?.direction === "UP" ? "UP" : res?.direction === "DOWN" ? "DOWN" : "NO";
  return (
    <div className="wrap">
      <header>
        <h1>{BOT.name}</h1>
        <div><span className="badge">{real ? "REAL MARKET RESEARCH" : "DEMO / RANDOM 50/50"}</span>{" "}
          <span className="badge">{now ? new Date(now).toISOString().slice(11, 19) : "--:--:--"} UTC</span></div>
      </header>

      <div className="grid">
        <div className="card">
          {real && (<>
            <label>Category</label>
            <select value={type} onChange={(e) => { setType(e.target.value); loadCatalog(e.target.value); }}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
            <label>Search any symbol or name</label>
            <input value={q} placeholder="e.g. AAPL, BTC, Gold" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && q && loadCatalog(type, q)} />
          </>)}
          <label>Asset</label>
          <select value={`${sel.symbol}|${sel.exchange}`} onChange={(e) => setSel(items.find((i) => `${i.symbol}|${i.exchange}` === e.target.value) || sel)}>
            {items.map((i) => <option key={`${i.symbol}|${i.exchange}`} value={`${i.symbol}|${i.exchange}`}>{i.symbol}{i.exchange ? ` · ${i.exchange}` : ""}{i.name && i.name !== i.symbol ? ` — ${i.name}` : ""}</option>)}
          </select>
          <label>Timeframe</label>
          <select value={iv} onChange={(e) => setIv(e.target.value)}>{Object.keys(IV_MS).map((t) => <option key={t}>{t}</option>)}</select>
          {real && (<><label>Sensitivity</label>
            <select value={sens} onChange={(e) => { const s = e.target.value as Sensitivity; setSens(s); const c = cache.current[`${sel.symbol}|${sel.exchange}|${iv}`]; if (c) { const a = analyze(c, s); setRes(a); } }}>
              <option value="balanced">Balanced (default)</option><option value="conservative">Conservative</option><option value="exploratory">Exploratory</option>
            </select></>)}
          <button onClick={run} disabled={busy || coolLeft > 0}>{busy ? "Analyzing…" : coolLeft > 0 ? `Cooldown ${coolLeft}s` : real ? "Analyze" : "Generate practice direction"}</button>
          {real && <button className="sec" onClick={() => setShowSet(!showSet)}>Settings</button>}
          {showSet && (<div style={{ marginTop: 8 }}>
            <label>Twelve Data API key (kept in this browser session only)</label>
            <input type="password" value={key} onChange={(e) => saveKey(e.target.value)} placeholder="Paste key here" autoComplete="off" />
            <button className="sec" onClick={() => loadCatalog(type)}>Load live catalog</button>
            <p className="note">Get a key at twelvedata.com. Free plan has request limits and may not include every instrument.</p>
          </div>)}
          {err && <p className="note warn">{err}</p>}
        </div>

        <div className="card">
          <div className={`sig ${cls}`}>{res ? res.direction : "—"}</div>
          {res?.demo && <p className="note" style={{ textAlign: "center" }}>DEMO / RANDOM 50/50 — no market data, no strategy.</p>}
          {res && !res.demo && (<>
            {res.reason && <p className="note" style={{ textAlign: "center" }}>{res.reason}</p>}
            {res.caution && res.direction !== "NO TRADE" && <p className="note warn" style={{ textAlign: "center" }}>CAUTION / no validated trading edge</p>}
            <table><tbody>{res.votes.map((v) => <tr key={v.name}><td>{v.name}</td><td>{v.v > 0 ? "▲ up" : v.v < 0 ? "▼ down" : "– neutral"}</td></tr>)}</tbody></table>
            <p className="note">Net votes: {res.net}. Historical hit rate on this chart (descriptive, not a prediction): {res.hitRate === null ? "n/a" : `${(res.hitRate * 100).toFixed(1)}% over ${res.samples} past signals`}{res.evidence === "insufficient" ? " — insufficient sample" : ""}.</p>
          </>)}
          {!res && <p className="note" style={{ textAlign: "center" }}>Choose an asset and press the button.</p>}
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <strong>{real ? "Research history" : "Practice history"}</strong>
        <table><thead><tr><th>Time</th><th>Asset</th><th>TF</th><th>Result</th><th>Note</th></tr></thead>
          <tbody>{hist.map((h, i) => <tr key={i}><td>{h.time}</td><td>{h.asset}</td><td>{h.tf}</td><td>{h.dir}</td><td>{h.note}</td></tr>)}</tbody></table>
      </div>
      <p className="foot">Independent tool, not affiliated with Quotex or any broker. Read-only: no orders, no broker connection. Not financial advice; no profit or accuracy is guaranteed. Trading, especially short-term binary options, can lose all your money.</p>
    </div>
  );
}
