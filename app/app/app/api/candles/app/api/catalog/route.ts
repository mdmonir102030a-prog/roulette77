import { NextRequest, NextResponse } from "next/server";
export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  forex: "forex_pairs", stocks: "stocks", crypto: "cryptocurrencies", etf: "etfs", indices: "indices", commodities: "commodities",
};

// Official live catalog + symbol search. No static guess of assets.
export async function GET(req: NextRequest) {
  const key = req.headers.get("x-api-key");
  if (!key) return NextResponse.json({ error: "Missing API key. Add it in Settings." }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q")?.trim(), type = sp.get("type") || "forex";
  let u: URL;
  if (q) { u = new URL("https://api.twelvedata.com/symbol_search"); u.searchParams.set("symbol", q.slice(0, 40)); u.searchParams.set("outputsize", "30"); }
  else {
    if (!TYPES[type]) return NextResponse.json({ error: "Bad type" }, { status: 400 });
    u = new URL(`https://api.twelvedata.com/${TYPES[type]}`);
    if (type === "stocks") u.searchParams.set("country", "United States");
  }
  u.searchParams.set("apikey", key);
  const r = await fetch(u, { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (j.status === "error" || !Array.isArray(j.data)) return NextResponse.json({ error: j.message || "Catalog unavailable" }, { status: j.code === 429 ? 429 : 502 });
  const items = j.data.slice(0, 500).map((x: any) => ({
    symbol: x.symbol, name: x.name || (x.currency_base ? `${x.currency_base}/${x.currency_quote || ""}` : x.symbol),
    exchange: x.exchange || x.mic_code || "", type: x.instrument_type || type,
  }));
  return NextResponse.json({ items });
}
