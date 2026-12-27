/**
 * Centralized open-source runtime configuration read from environment variables.
 * No personal VIN, license plate, email, domain, or home coordinates are hardcoded.
 */
export type AppRegion = "generic" | "md";

export const APP_CONFIG = {
  vehicleModel: process.env.NEXT_PUBLIC_VEHICLE_MODEL || process.env.VEHICLE_MODEL || "BMW X5 xDrive45e",
  vehiclePlatform: process.env.NEXT_PUBLIC_VEHICLE_PLATFORM || process.env.VEHICLE_PLATFORM || "G05 PHEV",
  vehicleVin: process.env.VEHICLE_VIN || "WBA00000000000000",
  vehiclePlate: process.env.NEXT_PUBLIC_VEHICLE_PLATE || process.env.VEHICLE_PLATE || "",
  region: (process.env.APP_REGION === "md" ? "md" : "generic") as AppRegion,
  currency: process.env.APP_CURRENCY || (process.env.APP_REGION === "md" ? "MDL" : "EUR"),
  timezone: process.env.APP_TZ || "UTC",
  enableZenmoney: process.env.ENABLE_ZENMONEY === "true",
  allowedEmail: (process.env.CLOUDFLARE_ACCESS_ALLOWED_EMAIL || process.env.ALLOWED_EMAIL || "").trim(),
  frameAncestors: (process.env.FRAME_ANCESTORS || "'self'").trim(),
  customNavScript: (process.env.NEXT_PUBLIC_CUSTOM_NAV_SCRIPT || "").trim(),
  defaultDealer: process.env.DEFAULT_SERVICE_PROVIDER || "BMW Service",
};
