import crypto from "crypto";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getExchangeRateToEur } from "@/lib/services/zenmoney";

const ALLOWED_CATEGORIES = new Set([
  "FUEL",
  "EV_CHARGING",
  "SERVICE",
  "REPAIR",
  "INSURANCE",
  "TAX",
  "TOLL",
  "WASH",
  "PARTS",
  "OTHER",
]);

function verifyBearer(request: Request): boolean {
  const expected = (process.env.INTEGRATIONS_API_TOKEN || "").trim();
  if (!expected) return false;
  const auth = request.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  const given = auth.slice(7).trim();
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Generic Expense Integration Webhook (POST /api/integrations/expenses).
 * Allows external personal finance tools (Firefly III, Actual Budget, Home Assistant, ZenMoney bridge)
 * to push fuel/charging/maintenance transactions without direct SQLite access.
 */
export async function POST(request: Request) {
  if (!verifyBearer(request)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const items = Array.isArray(body?.items) ? body.items : [body];
    if (items.length === 0 || items.length > 100) {
      return NextResponse.json(
        { success: false, error: "Provide 1..100 expense items" },
        { status: 400 }
      );
    }

    let created = 0;
    let updated = 0;
    for (const raw of items) {
      const amount = Number(raw?.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
        return NextResponse.json({ success: false, error: "Invalid amount" }, { status: 400 });
      }
      const dateObj = raw?.date ? new Date(String(raw.date)) : new Date();
      if (Number.isNaN(dateObj.getTime())) {
        return NextResponse.json({ success: false, error: "Invalid date" }, { status: 400 });
      }
      const category = ALLOWED_CATEGORIES.has(String(raw?.category || "").toUpperCase())
        ? String(raw.category).toUpperCase()
        : "OTHER";
      const currency = String(raw?.currency || "EUR")
        .toUpperCase()
        .replace(/[^A-Z]/g, "")
        .slice(0, 3) || "EUR";
      const description = String(raw?.description || category).trim().slice(0, 240);
      const vendor = raw?.vendor ? String(raw.vendor).trim().slice(0, 120) : null;
      const externalId = raw?.externalId ? String(raw.externalId).trim().slice(0, 120) : null;
      const notes = raw?.notes ? String(raw.notes).trim().slice(0, 500) : null;
      const dateStr = dateObj.toISOString().slice(0, 10);

      let rateEcb = 1.0;
      let amountEur = amount;
      if (currency !== "EUR") {
        rateEcb = await getExchangeRateToEur(currency, dateStr);
        amountEur = Number((amount / (rateEcb || 1)).toFixed(2));
      }

      if (externalId) {
        const existing = await prisma.expense.findFirst({ where: { zenmoneyId: externalId } });
        if (existing) {
          await prisma.expense.update({
            where: { id: existing.id },
            data: {
              date: dateObj,
              category,
              description,
              amountOriginal: amount,
              currencyOriginal: currency,
              amountEur,
              exchangeRateEcb: rateEcb,
              vendor,
              notes,
            },
          });
          updated++;
          continue;
        }
      }

      await prisma.expense.create({
        data: {
          zenmoneyId: externalId,
          date: dateObj,
          category,
          description,
          amountOriginal: amount,
          currencyOriginal: currency,
          amountEur,
          exchangeRateEcb: rateEcb,
          vendor,
          paymentStatus: "PAID",
          location: raw?.location ? String(raw.location).slice(0, 16) : "LOCAL",
          notes,
        },
      });
      created++;
    }

    return NextResponse.json({ success: true, created, updated });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Invalid payload" },
      { status: 400 }
    );
  }
}
