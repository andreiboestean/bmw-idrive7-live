/**
 * Cursuri valutare MDL — pentru prețul real la alimentări (inclusiv în străinătate).
 * Sursa: BNM (oficial, XML). Cache 12h în memorie, fallback constante.
 * Nu aruncă niciodată: dacă rețeaua cade, se folosește ultima valoare / constantele.
 */

type Rates = Record<string, number>; // 1 unitate valută = X MDL

const FALLBACK: Rates = { MDL: 1, EUR: 20.17, USD: 18.4, RON: 4.05, UAH: 0.44 };

let cache: { at: number; rates: Rates } | null = null;
const RATES_TTL_MS = 12 * 3600 * 1000;

function parseBnmXml(xml: string): Rates {
  const rates: Rates = { MDL: 1 };
  const re = /<Valute[^>]*ID="([A-Z]{3})"[^>]*>([\s\S]*?)<\/Valute>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const code = m[1];
    const block = m[2];
    const nominal = Number((block.match(/<Nominal>([\d.]+)<\/Nominal>/) || [])[1] || 1);
    const value = Number((block.match(/<Value>([\d.,]+)<\/Value>/) || [])[1]?.replace(",", ".") || 0);
    if (nominal > 0 && value > 0) rates[code] = value / nominal;
  }
  return rates;
}

export async function getMdlRates(): Promise<Rates> {
  const now = Date.now();
  if (cache && now - cache.at < RATES_TTL_MS) return cache.rates;

  try {
    const res = await fetch("https://www.bnm.md/ro/official_exchange_rates?get_xml=1", {
      signal: AbortSignal.timeout(4000),
      next: { revalidate: 43200 },
    });
    if (res.ok) {
      const parsed = parseBnmXml(await res.text());
      // Acceptăm doar dacă avem măcar EUR și RON
      if (parsed.EUR && parsed.RON) {
        cache = { at: now, rates: { ...FALLBACK, ...parsed } };
        return cache.rates;
      }
    }
  } catch {
    /* fallback */
  }

  if (cache) return cache.rates;
  return FALLBACK;
}

/** 1 unitate din `currency` = câți lei moldovenești. */
export async function getMdlPerUnit(currency: string): Promise<number> {
  const cur = (currency || "MDL").toUpperCase();
  if (cur === "MDL") return 1;
  const rates = await getMdlRates();
  return rates[cur] ?? FALLBACK[cur] ?? 1;
}
