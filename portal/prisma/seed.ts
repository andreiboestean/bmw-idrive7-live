import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding clean demo BMW X5 G05 PHEV database...");

  const vin = process.env.VEHICLE_VIN || "WBA00000000000000";
  const licensePlate = process.env.VEHICLE_PLATE || "X5 45E";

  await prisma.vehicleProfile.upsert({
    where: { id: "primary" },
    update: {
      vin,
      licensePlate,
      model: process.env.VEHICLE_MODEL || "BMW X5 xDrive45e",
      platform: process.env.VEHICLE_PLATFORM || "G05",
      year: 2021,
      paintCode: "A90",
      engineCode: "B58B30M1",
      transmissionCode: "GA8P75HZ",
      transferCase: "ATC 13-1",
      powerTotalHp: 394,
      torqueTotalNm: 600,
      batteryGrossKwh: 24.0,
      batteryNetKwh: 21.6,
      currentOdometer: 45000,
      lastIstepVersion: "S18A-22-07-550",
    },
    create: {
      id: "primary",
      vin,
      licensePlate,
      model: process.env.VEHICLE_MODEL || "BMW X5 xDrive45e",
      platform: process.env.VEHICLE_PLATFORM || "G05",
      year: 2021,
      paintCode: "A90",
      engineCode: "B58B30M1",
      transmissionCode: "GA8P75HZ",
      transferCase: "ATC 13-1",
      powerTotalHp: 394,
      torqueTotalNm: 600,
      batteryGrossKwh: 24.0,
      batteryNetKwh: 21.6,
      currentOdometer: 45000,
      lastIstepVersion: "S18A-22-07-550",
    },
  });

  const existingRecords = await prisma.maintenanceRecord.count();
  if (existingRecords === 0) {
    await prisma.maintenanceRecord.create({
      data: {
        date: new Date("2026-01-15T10:00:00Z"),
        odometer: 45000,
        title: "Demo: Engine Oil & Filters Service (B58)",
        category: "SERVICE",
        description:
          "Synthetic demo record: 6.5L BMW LL-04 5W-30 oil, OEM oil filter, cabin activated-carbon microfilter, and general inspection.",
        partsCostMdl: 0,
        laborCostMdl: 0,
        totalCostMdl: 0,
        totalCostEur: 320.0,
        exchangeRateEcb: 1.0,
        provider: "BMW Service",
        replacedParts: {
          create: [
            {
              partNumber: "11428583898",
              nameRo: "Filtru ulei motor OE (B58)",
              nameRu: "Масляный фильтр двигателя OE (B58)",
              category: "ENGINE",
              oemBrand: "BMW OE",
              unitPriceMdl: 0,
              quantity: 1,
            },
          ],
        },
      },
    });
  }

  console.log("Demo seed complete.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
