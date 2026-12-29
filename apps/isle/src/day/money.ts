// "100 dollars in rupees": what is asked, and the answer from today's rates. Pure.
const NAMES: Record<string, string> = {
  dollar: "USD", dollars: "USD", buck: "USD", bucks: "USD", "us dollar": "USD", "us dollars": "USD", euro: "EUR", euros: "EUR", pound: "GBP", pounds: "GBP", sterling: "GBP", quid: "GBP", rupee: "INR", rupees: "INR", yen: "JPY", yuan: "CNY", renminbi: "CNY", won: "KRW", franc: "CHF", francs: "CHF", "swiss francs": "CHF",
  real: "BRL", reais: "BRL", rand: "ZAR", lira: "TRY", zloty: "PLN", krona: "SEK", kronor: "SEK", ringgit: "MYR", baht: "THB", rupiah: "IDR", shekel: "ILS", shekels: "ILS", "australian dollars": "AUD", "canadian dollars": "CAD", "singapore dollars": "SGD", "hong kong dollars": "HKD", "new zealand dollars": "NZD", "mexican pesos": "MXN", "philippine pesos": "PHP", "danish krone": "DKK", "norwegian krone": "NOK", forint: "HUF",
};
/** What the European Central Bank has a rate for. */
export const CODES = ["EUR", "AUD", "BRL", "CAD", "CHF", "CNY", "CZK", "DKK", "GBP", "HKD", "HUF", "IDR", "ILS", "INR", "ISK", "JPY", "KRW", "MXN", "MYR", "NOK", "NZD", "PHP", "PLN", "RON", "SEK", "SGD", "THB", "TRY", "USD", "ZAR"];
const SIGNS: Record<string, string> = { $: "USD", "€": "EUR", "£": "GBP", "₹": "INR", "¥": "JPY", "₩": "KRW" };
const code = (s: string): string | null => { const t = s.trim().toLowerCase(); return NAMES[t] ?? (CODES.includes(t.toUpperCase()) ? t.toUpperCase() : null); };
export interface Ask { n: number; from: string; to: string }

/** `said` with number words already as digits, or as it was typed. */
export function money(said: string): Ask | null {
  const t = said.replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/[?!]+|\.(?!\d)/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:what(?:['’]?s| s| is)|how much (?:is|are)|convert|change|exchange)\s+/i, "");
  const m = t.match(/^([$€£₹¥₩])?\s?(\d+(?:\.\d+)?)\s?(k|thousand|million)?\s?([a-z ]+?)??\s?(?:in|to|into|as)\s+([a-z ]+|[$€£₹¥₩])$/i); if (!m) return null;
  const from = m[1] ? SIGNS[m[1]]! : code(m[4] ?? ""), to = SIGNS[m[5]!] ?? code(m[5]!), by = /^k|^t/i.test(m[3] ?? "") ? 1e3 : m[3] ? 1e6 : 1;
  return from && to && from !== to && (!m[1] || !m[4]) ? { n: Number(m[2]) * by, from, to } : null;
}
export interface Rates { /** The day they are of. */ date: string; /** For one euro. */ rates: Record<string, number> }
export function parseRates(raw: unknown): Rates | null {
  const r = raw as { base?: unknown; date?: unknown; rates?: Record<string, unknown> } | null; if (!r || r.base !== "EUR" || typeof r.date !== "string" || !r.rates || typeof r.rates !== "object") return null;
  const rates = Object.fromEntries(Object.entries(r.rates).filter((e): e is [string, number] => typeof e[1] === "number" && e[1] > 0)); return Object.keys(rates).length ? { date: r.date, rates: { ...rates, EUR: 1 } } : null;
}
export function convert(a: Ask, r: Rates): string | null {
  const f = r.rates[a.from], t = r.rates[a.to]; if (!f || !t) return null; const v = (a.n / f) * t, num = (x: number) => x.toLocaleString("en", { maximumFractionDigits: x >= 1000 || Number.isInteger(x) ? 0 : x >= 1 ? 2 : 4 });
  return `${num(a.n)} ${a.from} is ${num(v)} ${a.to}`;
}
