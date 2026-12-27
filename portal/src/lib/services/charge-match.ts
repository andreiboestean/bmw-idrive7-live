/**
 * Leagă plățile de la stațiile de încărcare (cheltuieli EV_CHARGING, din ZenMoney „Electro Charger” sau introduse
 * în portal) de încărcările văzute de mașină. Prețul pe kWh = suma plătită (în lei) / kWh intrați în baterie
 * (din SoC), adică prețul real al energiei stocate, cu pierderile de încărcare incluse.
 *
 * Reguli: o plată se leagă de cel mult o încărcare și invers; contează cea mai apropiată în timp, în ±36 h față de
 * intervalul încărcării (Zen dă doar ziua: se ia miezul zilei). Încărcările sub 1 kWh (SoC prea grosier) și prețurile
 * neplauzibile (în afara 0,5–25 lei/kWh, de ex. o plată pentru mai multe încărcări) nu se leagă.
 */

export const MATCH_WINDOW_MS = 36 * 3600000;
export const MIN_MATCH_KWH = 1;
export const PRICE_MIN_MDL = 0.5;
export const PRICE_MAX_MDL = 25;

export interface ChargeForMatch {
  id: string;
  startMs: number;
  endMs: number;
  kwh: number | null;
}

export interface ChargePayment {
  id: string;
  atMs: number;
  amountMdl: number;
  amountOriginal: number;
  currency: string;
}

export interface ChargePaymentMatch {
  paymentId: string;
  priceKwhMdl: number;
  amountOriginal: number;
  currency: string;
  /** prețul pe kWh în moneda plății */
  priceOriginal: number;
}

const distance = (c: ChargeForMatch, atMs: number) =>
  atMs < c.startMs ? c.startMs - atMs : atMs > c.endMs ? atMs - c.endMs : 0;

export function matchChargePayments(charges: ChargeForMatch[], payments: ChargePayment[]): Map<string, ChargePaymentMatch> {
  const pairs: { c: ChargeForMatch; p: ChargePayment; d: number }[] = [];
  for (const c of charges) {
    if (c.kwh == null || !(c.kwh >= MIN_MATCH_KWH)) continue;
    for (const p of payments) {
      if (!(p.amountMdl > 0)) continue;
      const d = distance(c, p.atMs);
      if (d > MATCH_WINDOW_MS) continue;
      const price = p.amountMdl / c.kwh;
      if (price < PRICE_MIN_MDL || price > PRICE_MAX_MDL) continue;
      pairs.push({ c, p, d });
    }
  }
  pairs.sort((a, b) => a.d - b.d);
  const out = new Map<string, ChargePaymentMatch>();
  const usedPayments = new Set<string>();
  for (const { c, p } of pairs) {
    if (out.has(c.id) || usedPayments.has(p.id)) continue;
    usedPayments.add(p.id);
    const kwh = c.kwh as number;
    out.set(c.id, {
      paymentId: p.id,
      priceKwhMdl: Math.round((p.amountMdl / kwh) * 1000) / 1000,
      amountOriginal: p.amountOriginal,
      currency: p.currency,
      priceOriginal: Math.round((p.amountOriginal / kwh) * 1000) / 1000,
    });
  }
  return out;
}
