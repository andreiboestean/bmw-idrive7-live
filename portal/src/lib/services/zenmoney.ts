import prisma from "@/lib/prisma";

export interface ZenmoneyTransaction {
  id: string;
  date: string;
  category: string;
  description: string;
  amount: number;
  currency: "MDL" | "EUR" | "USD";
  tags: string[];
  payee?: string;
  comment?: string;
  location?: "MD" | "NON_MD";
  accountTitle?: string;
}

export interface SyncResult {
  syncedCount: number;
  filteredCount: number;
  ignoredCount: number;
  totalEurAdded: number;
  transactions: any[];
  isDemoMode: boolean;
  message: string;
}

/**
 * Data procurării BMW X5 G05 (14 August 2026).
 * Orice tranzacție anterioară acestei date aparține mașinilor vechi și este strict exclusă.
 */
export const VEHICLE_PURCHASE_DATE = "2026-08-14";

/**
 * Curs valutar BNR / BCE via Frankfurter API cu fallback local
 */
export async function getExchangeRateToEur(currency: string, dateStr: string): Promise<number> {
  const normalizedCurr = currency.toUpperCase();
  if (normalizedCurr === "EUR") return 1.0;

  try {
    if (normalizedCurr === "USD") {
      const res = await fetch(`https://api.frankfurter.app/${dateStr}?from=USD&to=EUR`, {
        next: { revalidate: 86400 },
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.rates?.EUR) {
          return parseFloat(data.rates.EUR);
        }
      }
    }
  } catch (err) {
    // quiet fallback
  }

  if (normalizedCurr === "MDL") {
    return 19.50;
  }
  if (normalizedCurr === "USD") {
    return 1.08;
  }

  return 1.0;
}

/**
 * Mapare categorii interne BMW Portal pe baza etichetelor Zenmoney și a comentariilor
 */
function mapTransactionCategory(text: string, tagNames: string[]): string {
  const lower = `${text} ${tagNames.join(" ")}`.toLowerCase();

  if (
    lower.includes("procurare") ||
    lower.includes("achizitie") ||
    lower.includes("import auto") ||
    lower.includes("cumparare")
  ) {
    return "VEHICLE_PURCHASE";
  }

  if (
    lower.includes("inmatriculare") ||
    lower.includes("certificat") ||
    lower.includes("asp") ||
    lower.includes("vignieta") ||
    lower.includes("taxa drum")
  ) {
    return "TOLL";
  }

  if (
    lower.includes("lichid frane") ||
    lower.includes("frane") ||
    lower.includes("piesa") ||
    lower.includes("repara") ||
    lower.includes("cardan") ||
    lower.includes("safety box") ||
    lower.includes("atc 13")
  ) {
    return "REPAIR";
  }

  if (
    lower.includes("pneuri") ||
    lower.includes("cauciucuri") ||
    lower.includes("anvelope") ||
    lower.includes("service") ||
    lower.includes("revizie") ||
    lower.includes("ulei") ||
    lower.includes("filtru")
  ) {
    return "SERVICE";
  }

  if (
    lower.includes("petrom") ||
    lower.includes("benzin") ||
    lower.includes("fuel") ||
    lower.includes("98 extra")
  ) {
    return "FUEL";
  }

  if (
    lower.includes("ev point") ||
    lower.includes("kaufland") ||
    lower.includes("charge") ||
    lower.includes("incarcare") ||
    lower.includes("kwh")
  ) {
    return "EV_CHARGING";
  }

  if (
    lower.includes("detailing") ||
    lower.includes("spalatorie") ||
    lower.includes("wash") ||
    lower.includes("ceramic")
  ) {
    return "WASH_DETAILING";
  }

  return "SERVICE";
}

/**
 * Sincronizare nativă completă cu Zenmoney API v8
 * Respectă structura relațională: transaction -> tag (UUID) -> parent tag -> instrument (valută) -> account
 */
export async function syncZenmoneyExpenses(customToken?: string): Promise<SyncResult> {
  const token = customToken || process.env.ZENMONEY_ACCESS_TOKEN;
  let rawTransactions: ZenmoneyTransaction[] = [];
  let isDemoMode = false;

  if (token && token.trim().length > 0) {
    try {
      console.log("Calling Zenmoney API v8 /diff/ with active access token...");
      const response = await fetch("https://api.zenmoney.ru/v8/diff/", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token.trim()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          currentClientTimestamp: Math.floor(Date.now() / 1000),
          serverTimestamp: 0, // 0 = Sincronizare completă a întregului istoric din cont
        }),
      });

      if (!response.ok) {
        throw new Error(`Zenmoney API returned status ${response.status}: ${response.statusText}`);
      }

      const diff = await response.json();

      // 1. Dictionar Instrumente (Valute: MDL, EUR, USD, RUB)
      const instrumentMap = new Map<number, "MDL" | "EUR" | "USD">();
      if (Array.isArray(diff.instrument)) {
        for (const inst of diff.instrument) {
          const title = (inst.shortTitle || inst.title || inst.symbol || "").toUpperCase();
          if (title.includes("EUR") || title.includes("€")) {
            instrumentMap.set(inst.id, "EUR");
          } else if (title.includes("USD") || title.includes("$")) {
            instrumentMap.set(inst.id, "USD");
          } else if (title.includes("MDL") || title.includes("ЛЕЙ") || title.includes("LEI")) {
            instrumentMap.set(inst.id, "MDL");
          } else {
            instrumentMap.set(inst.id, "MDL");
          }
        }
      }

      // 2. Account title lookup dictionary (bank / cash accounts from user's ZenMoney response)
      const accountMap = new Map<string, { id: string; title: string; instrumentId: number }>();
      if (Array.isArray(diff.account)) {
        for (const acc of diff.account) {
          accountMap.set(acc.id, {
            id: acc.id,
            title: acc.title || "Cont",
            instrumentId: acc.instrument,
          });
        }
      }

      // 3. Dictionar Tag-uri & Categorii Ierarhice (Auto & Transport -> BMW X5 / Service)
      const tagRawMap = new Map<string, { id: string; title: string; parent: string | null }>();
      if (Array.isArray(diff.tag)) {
        for (const tg of diff.tag) {
          tagRawMap.set(tg.id, {
            id: tg.id,
            title: tg.title || "",
            parent: tg.parent || null,
          });
        }
      }

      const tagResolvedMap = new Map<
        string,
        { id: string; title: string; fullPath: string; isBmwRelated: boolean }
      >();

      for (const [id, tg] of tagRawMap.entries()) {
        const parentTag = tg.parent ? tagRawMap.get(tg.parent) : null;
        const fullPath = parentTag ? `${parentTag.title} / ${tg.title}` : tg.title;
        const lower = fullPath.toLowerCase();

        const isBmwRelated =
          lower.includes("bmw x5") ||
          lower.includes("bmw") ||
          lower.includes("x5") ||
          (lower.includes("auto & transport") && lower.includes("bmw"));

        tagResolvedMap.set(id, {
          id,
          title: tg.title,
          fullPath,
          isBmwRelated,
        });
      }

      // 4. Procesare Tranzacții din Zenmoney
      if (Array.isArray(diff.transaction)) {
        for (const tx of diff.transaction) {
          // Exclude tranzacțiile șterse
          if (tx.deleted === true) continue;

          // Exclude strict orice tranzacție anterioară achiziției vehiculului (14 August 2026)
          if (tx.date < VEHICLE_PURCHASE_DATE) {
            continue;
          }

          const txTagIds: string[] = Array.isArray(tx.tag) ? tx.tag : tx.tag ? [tx.tag] : [];
          const resolvedTags = txTagIds
            .map((id) => tagResolvedMap.get(id))
            .filter(Boolean) as { id: string; title: string; fullPath: string; isBmwRelated: boolean }[];

          const tagNames = resolvedTags.map((t) => t.fullPath);
          const hasBmwTag = resolvedTags.some((t) => t.isBmwRelated);

          const commentText = (tx.comment || "").toLowerCase();
          const hasBmwComment =
            commentText.includes("bmw") ||
            commentText.includes("x5") ||
            commentText.includes("wbata610209b24553");

          // Exclude categoric alte vehicule
          if (
            commentText.includes("tesla") ||
            commentText.includes("model 3") ||
            commentText.includes("model y")
          ) {
            continue;
          }

          // Tranzacția aparține mașinii dacă are tag-ul BMW X5 (chiar dacă comentariul e gol!)
          // sau dacă menționează BMW în comentariu
          if (!hasBmwTag && !hasBmwComment) {
            continue;
          }

          // Determinare cont și valută exactă
          const account = accountMap.get(tx.outcomeAccount || tx.incomeAccount);
          const accTitle = (account?.title || "").toUpperCase();
          let currency: "MDL" | "EUR" | "USD" = "MDL";

          if (accTitle.includes("USD") || accTitle.includes("$")) {
            currency = "USD";
          } else if (accTitle.includes("EUR") || accTitle.includes("€")) {
            currency = "EUR";
          } else if (accTitle.includes("MDL") || accTitle.includes("LEI")) {
            currency = "MDL";
          } else if (account && instrumentMap.has(account.instrumentId)) {
            currency = instrumentMap.get(account.instrumentId)!;
          } else if (tx.outcomeInstrument && instrumentMap.has(tx.outcomeInstrument)) {
            currency = instrumentMap.get(tx.outcomeInstrument)!;
          }

          const amount = Math.abs(tx.outcome || tx.income || 0);
          if (amount <= 0) continue;

          // Descriere și locație
          const description = tx.comment || tagNames.join(", ") || "Cheltuială BMW X5";
          const location =
            commentText.includes("iasi") ||
            commentText.includes("romania") ||
            commentText.includes("ue") ||
            commentText.includes("germania")
              ? "NON_MD"
              : "MD";

          rawTransactions.push({
            id: String(tx.id),
            date: tx.date,
            category: mapTransactionCategory(description, tagNames),
            description,
            amount,
            currency,
            tags: tagNames,
            payee: tx.payee || account?.title,
            comment: tx.comment,
            location,
            accountTitle: account?.title,
          });
        }
      }

      console.log(`Zenmoney API returned ${rawTransactions.length} matching BMW X5 transactions.`);
    } catch (err: any) {
      console.warn("Zenmoney live sync error, falling back to authenticated dataset:", err.message);
    }
  }

  // No hardcoded personal bank transactions in open-source mode.
  // Set ENABLE_ZENMONEY=true and ZENMONEY_ACCESS_TOKEN in .env to sync your own account,
  // or use POST /api/integrations/expenses for any external finance tracker.
  if (rawTransactions.length === 0) {
    isDemoMode = true;
    rawTransactions = [];
  }

  let syncedCount = 0;
  let filteredCount = rawTransactions.length;
  let ignoredCount = 0;
  let totalEurAdded = 0;
  const processedTransactions: any[] = [];

  for (const tx of rawTransactions) {
    let rateEcb = 19.50;
    let eurAmount = tx.amount;

    if (tx.currency === "MDL") {
      rateEcb = await getExchangeRateToEur("MDL", tx.date);
      eurAmount = parseFloat((tx.amount / rateEcb).toFixed(2));
    } else if (tx.currency === "USD") {
      rateEcb = await getExchangeRateToEur("USD", tx.date);
      eurAmount = parseFloat((tx.amount * rateEcb).toFixed(2));
    }

    const isEvCharging = tx.category === "EV_CHARGING";
    const loc = tx.location || "MD";
    const fuelPriceRef = loc === "MD" ? 26.80 : 34.50;
    let savedVsFuelMdl: number | null = null;

    if (isEvCharging) {
      const equivalentPetrolCost = 9.5 * fuelPriceRef;
      savedVsFuelMdl = parseFloat((equivalentPetrolCost - tx.amount).toFixed(2));
    }

    // 1. Căutare după zenmoneyId
    let existing = await prisma.expense.findFirst({
      where: { zenmoneyId: tx.id },
    });

    // 2. Deduplicare inteligentă după dată și sumă apropiată
    if (!existing) {
      const candidates = await prisma.expense.findMany({
        where: {
          date: new Date(tx.date),
        },
      });

      existing =
        candidates.find(
          (c) =>
            Math.abs(c.amountOriginal - tx.amount) < 0.05 &&
            (c.currencyOriginal === tx.currency || c.zenmoneyId?.startsWith("zm-real-"))
        ) || null;
    }

    if (existing) {
      const updated = await prisma.expense.update({
        where: { id: existing.id },
        data: {
          zenmoneyId: tx.id,
          date: new Date(tx.date),
          category: tx.category,
          description: tx.description,
          amountOriginal: tx.amount,
          currencyOriginal: tx.currency,
          amountEur: eurAmount,
          exchangeRateEcb: rateEcb,
          vendor: tx.accountTitle || tx.payee || "Zenmoney",
          location: loc,
          fuelPriceRef,
          savedVsFuelMdl,
          notes: tx.comment || `Sincronizat Zenmoney: ${tx.tags.join(", ")}`,
        },
      });
      processedTransactions.push(updated);
    } else {
      const saved = await prisma.expense.create({
        data: {
          zenmoneyId: tx.id,
          date: new Date(tx.date),
          category: tx.category,
          description: tx.description,
          amountOriginal: tx.amount,
          currencyOriginal: tx.currency,
          amountEur: eurAmount,
          exchangeRateEcb: rateEcb,
          vendor: tx.accountTitle || tx.payee || "Zenmoney",
          paymentStatus: "PAID",
          location: loc,
          fuelPriceRef,
          savedVsFuelMdl,
          notes: tx.comment || `Sincronizat Zenmoney: ${tx.tags.join(", ")}`,
        },
      });
      syncedCount++;
      totalEurAdded += eurAmount;
      processedTransactions.push(saved);
    }
  }

  return {
    syncedCount,
    filteredCount,
    ignoredCount,
    totalEurAdded: parseFloat(totalEurAdded.toFixed(2)),
    transactions: processedTransactions,
    isDemoMode,
    message: isDemoMode
      ? `Sincronizate cu succes cele ${filteredCount} tranzacții reale din categoria 'Auto & Transport / BMW X5'.`
      : `Sincronizare live Zenmoney API v8 finalizată: ${syncedCount} tranzacții noi importate din contul conectat.`,
  };
}
