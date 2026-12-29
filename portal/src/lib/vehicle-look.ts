export interface VehicleLook {
  plate: string;
  plateCountry: string;
  color: string;
  wheels: string;
}

export interface BmwColorOption {
  id: string;
  code: string;
  swatch: string;
  swatch2: string;
  name: { ro: string; ru: string; en: string };
  /** Light/dark hint for swatch checkmark contrast */
  mode: "native" | "light" | "dark" | "tint";
  /** Pre-rendered 1100x551 photorealistic studio car image aligned to /x5-hero.png */
  heroUrl: string;
}

export interface BmwWheelOption {
  id: string;
  style: string;
  size: string;
  name: { ro: string; ru: string; en: string };
  finish: "bicolor" | "black" | "silver" | "cerium";
  /** Transparent 1100x551 studio wheel overlay PNG aligned to /x5-hero.png (null = native 741M on base image) */
  overlayUrl: string | null;
  /** Real BMW OEM wheel circular studio thumbnail for the Settings selector */
  thumbUrl: string;
}

/** Asset cache-buster for standalone iOS PWA / CDN caches */
export const VEHICLE_LOOK_ASSET_V = "107";

const vUrl = (p: string) => `${p}?v=${VEHICLE_LOOK_ASSET_V}`;

export const BMW_COLORS: BmwColorOption[] = [
  {
    id: "sophisto_grey",
    code: "A90",
    swatch: "#3E454E",
    swatch2: "#242A32",
    name: { ro: "Sophisto Grey", ru: "Sophisto Grey (серый)", en: "Sophisto Grey" },
    mode: "native",
    heroUrl: vUrl("/x5-hero.png"),
  },
  {
    id: "black_sapphire",
    code: "475",
    swatch: "#14171D",
    swatch2: "#040507",
    name: { ro: "Black Sapphire", ru: "Black Sapphire (чёрный)", en: "Black Sapphire" },
    mode: "dark",
    heroUrl: vUrl("/cars/black_sapphire.webp"),
  },
  {
    id: "carbon_black",
    code: "416",
    swatch: "#0E182B",
    swatch2: "#040812",
    name: { ro: "Carbon Black", ru: "Carbon Black (тёмно-синий)", en: "Carbon Black" },
    mode: "tint",
    heroUrl: vUrl("/cars/carbon_black.webp"),
  },
  {
    id: "alpine_white",
    code: "300",
    swatch: "#F8FAFC",
    swatch2: "#DFE5EE",
    name: { ro: "Alpine White", ru: "Alpine White (белый)", en: "Alpine White" },
    mode: "light",
    heroUrl: vUrl("/cars/alpine_white.webp"),
  },
  {
    id: "mineral_white",
    code: "A96",
    swatch: "#F2F0EB",
    swatch2: "#D5D2CA",
    name: { ro: "Mineral White", ru: "Mineral White (перламутр)", en: "Mineral White" },
    mode: "light",
    heroUrl: vUrl("/cars/mineral_white.webp"),
  },
  {
    id: "arctic_grey",
    code: "C27",
    swatch: "#5D6C7C",
    swatch2: "#35404C",
    name: { ro: "Arctic Grey", ru: "Arctic Grey (стальной)", en: "Arctic Grey" },
    mode: "tint",
    heroUrl: vUrl("/cars/arctic_grey.webp"),
  },
  {
    id: "dravit_grey",
    code: "C36",
    swatch: "#57554F",
    swatch2: "#312F2A",
    name: { ro: "Dravit Grey", ru: "Dravit Grey (графит)", en: "Dravit Grey" },
    mode: "tint",
    heroUrl: vUrl("/cars/dravit_grey.webp"),
  },
  {
    id: "phytonic_blue",
    code: "C1M",
    swatch: "#1559A6",
    swatch2: "#0A2D5C",
    name: { ro: "Phytonic Blue", ru: "Phytonic Blue (синий)", en: "Phytonic Blue" },
    mode: "tint",
    heroUrl: vUrl("/cars/phytonic_blue.webp"),
  },
  {
    id: "tanzanite_blue",
    code: "C3Z",
    swatch: "#102759",
    swatch2: "#06102B",
    name: { ro: "Tanzanite Blue II", ru: "Tanzanite Blue (глубокий синий)", en: "Tanzanite Blue II" },
    mode: "tint",
    heroUrl: vUrl("/cars/tanzanite_blue.webp"),
  },
  {
    id: "manhattan_green",
    code: "C3D",
    swatch: "#424C3C",
    swatch2: "#21281E",
    name: { ro: "Manhattan Green", ru: "Manhattan Green (оливковый)", en: "Manhattan Green" },
    mode: "tint",
    heroUrl: vUrl("/cars/manhattan_green.webp"),
  },
  {
    id: "ametrin",
    code: "X1B",
    swatch: "#621A2F",
    swatch2: "#2E0915",
    name: { ro: "Ametrin Metallic", ru: "Ametrin (бордовый)", en: "Ametrin Metallic" },
    mode: "tint",
    heroUrl: vUrl("/cars/ametrin.webp"),
  },
];

export const BMW_WHEELS: BmwWheelOption[] = [
  {
    id: "741m_bicolor",
    style: "741M",
    size: '21″',
    name: { ro: '741M 21″ Bicolor', ru: '741M 21″ Двухцветные', en: '741M 21″ Bicolor' },
    finish: "bicolor",
    overlayUrl: null,
    thumbUrl: vUrl("/wheels/thumbs/741m_bicolor.png"),
  },
  {
    id: "741m_black",
    style: "741M",
    size: '21″',
    name: { ro: '741M 21″ Jet Black', ru: '741M 21″ Чёрные', en: '741M 21″ Jet Black' },
    finish: "black",
    overlayUrl: vUrl("/wheels/741m_black.png"),
    thumbUrl: vUrl("/wheels/thumbs/741m_black.png"),
  },
  {
    id: "742m_black",
    style: "742M",
    size: '22″',
    name: { ro: '742M 22″ Jet Black', ru: '742M 22″ Чёрные M', en: '742M 22″ Jet Black' },
    finish: "black",
    overlayUrl: vUrl("/wheels/742m_black.png"),
    thumbUrl: vUrl("/wheels/thumbs/742m_black.png"),
  },
  {
    id: "742m_bicolor",
    style: "742M",
    size: '22″',
    name: { ro: '742M 22″ Bicolor', ru: '742M 22″ Двухцветные', en: '742M 22″ Bicolor' },
    finish: "bicolor",
    overlayUrl: vUrl("/wheels/742m_bicolor.png"),
    thumbUrl: vUrl("/wheels/thumbs/742m_bicolor.png"),
  },
  {
    id: "740m_bicolor",
    style: "740M",
    size: '20″',
    name: { ro: '740M 20″ Star-Spoke', ru: '740M 20″ Звезда M', en: '740M 20″ Star-Spoke' },
    finish: "bicolor",
    overlayUrl: vUrl("/wheels/740m_bicolor.png"),
    thumbUrl: vUrl("/wheels/thumbs/740m_bicolor.png"),
  },
  {
    id: "747m_cerium",
    style: "747M",
    size: '22″',
    name: { ro: '747M 22″ Cerium Grey', ru: '747M 22″ Титан Cerium', en: '747M 22″ Cerium Grey' },
    finish: "cerium",
    overlayUrl: vUrl("/wheels/747m_cerium.png"),
    thumbUrl: vUrl("/wheels/thumbs/747m_cerium.png"),
  },
];

export const PLATE_COUNTRIES = ["", "MD", "RO", "EU", "DE", "UA", "GB"] as const;

export const DEFAULT_VEHICLE_LOOK: VehicleLook = {
  plate: "",
  plateCountry: "",
  color: "sophisto_grey",
  wheels: "741m_bicolor",
};

const COLOR_IDS = new Set(BMW_COLORS.map((c) => c.id));
const WHEEL_IDS = new Set(BMW_WHEELS.map((w) => w.id));
const COUNTRY_IDS = new Set<string>(PLATE_COUNTRIES);

export function sanitizeVehicleLook(raw: unknown, fallback: VehicleLook = DEFAULT_VEHICLE_LOOK): VehicleLook {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const r = raw as Record<string, unknown>;
  let plate = fallback.plate;
  if (typeof r.plate === "string") {
    plate = r.plate
      .toUpperCase()
      .replace(/[^A-Z0-9\u0410-\u042F\u0401 \-\.]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 14);
  }
  const plateCountry =
    typeof r.plateCountry === "string" && COUNTRY_IDS.has(r.plateCountry.toUpperCase())
      ? r.plateCountry.toUpperCase()
      : fallback.plateCountry;
  const color = typeof r.color === "string" && COLOR_IDS.has(r.color) ? r.color : fallback.color;
  const wheels = typeof r.wheels === "string" && WHEEL_IDS.has(r.wheels) ? r.wheels : fallback.wheels;
  return { plate, plateCountry, color, wheels };
}

export function getColorOption(id: string): BmwColorOption {
  return BMW_COLORS.find((c) => c.id === id) || BMW_COLORS[0];
}

export function getWheelOption(id: string): BmwWheelOption {
  return BMW_WHEELS.find((w) => w.id === id) || BMW_WHEELS[0];
}
