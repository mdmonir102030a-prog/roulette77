import { NextRequest, NextResponse } from "next/server";
export const dynamic = "force-dynamic";

// Proxies Twelve Data. The key comes from the request header and is never stored or logged.
export async function GET(req: NextRequest) {
  const key = req.headers.get("x-api-key");
  if (!key) return NextResponse.json({ error: "Missing API key. Add it in Settings." }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const symbol = sp.get("symbol"), interval = sp.get("interval") || "1min";
  if (!symbol || !/^[A-Za-z0-9./:_-]{1,40}$/.test(symbol)) return NextResponse.json({ error: "Bad symbol" }, { status: 400 });
  if (!/^(1min|5min|15min|30min|1h|4h|1day)$/.test(interval)) return NextResponse.json({ error: "Bad interval" }, { status: 400 });
  const u = new URL("https://api.twelvedata.com/time_series");
  u.searchParams.set("symbol", symbol); u.searchParams.set("interval", interval);
  u.searchParams.set("outputsize", "200"); u.searchParams.set("order", "ASC"); u.searchParams.set("timezone", "UTC");
  const ex = sp.get("exchange"); if (ex) u.searchParams.set("exchange", ex);
  u.searchParams.set("apikey", key);
  const r = await fetch(u, { cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (j.status === "error" || !Array.isArray(j.values)) {
    const code = j.code === 429 ? 429 : j.code === 401 ? 401 : 502;
    return NextResponse.json({ error: j.message || "Market data unavailable" }, { status: code });
  }
  const candles = j.values.map((v: any) => ({ t: v.datetime, o: +v.open, h: +v.high, l: +v.low, c: +v.close }))
    .filter((c: any) => [c.o, c.h, c.l, c.c].every(Number.isFinite));
  return NextResponse.json({ candles });
}
