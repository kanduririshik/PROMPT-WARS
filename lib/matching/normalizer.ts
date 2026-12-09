const CATEGORY_SYNONYMS: Record<string, string> = {
  // Electronics & Audio
  earbud: 'audio_electronics',
  earbuds: 'audio_electronics',
  'wireless earbuds': 'audio_electronics',
  'earbud charging case': 'audio_electronics',
  'earbuds charging case': 'audio_electronics',
  'charging case': 'audio_electronics',
  airpods: 'audio_electronics',
  headphones: 'audio_electronics',
  headset: 'audio_electronics',
  earphones: 'audio_electronics',
  audio: 'audio_electronics',
  'electronics accessories': 'electronics',
  electronics: 'electronics',
  phone: 'mobile_device',
  smartphone: 'mobile_device',
  'mobile phone': 'mobile_device',
  iphone: 'mobile_device',
  android: 'mobile_device',
  tablet: 'mobile_device',
  ipad: 'mobile_device',
  laptop: 'computer',
  notebook_pc: 'computer',
  macbook: 'computer',
  charger: 'charger_cable',
  'laptop charger': 'charger_cable',
  'phone charger': 'charger_cable',
  adapter: 'charger_cable',
  'power bank': 'charger_cable',
  cable: 'charger_cable',
  watch: 'watch_wearable',
  smartwatch: 'watch_wearable',
  wristwatch: 'watch_wearable',

  // Drinkware
  'water bottle': 'drinkware',
  bottle: 'drinkware',
  flask: 'drinkware',
  thermos: 'drinkware',
  tumbler: 'drinkware',
  mug: 'drinkware',
  drinkware: 'drinkware',

  // Wallets & IDs
  wallet: 'wallet_cardholder',
  purse: 'wallet_cardholder',
  cardholder: 'wallet_cardholder',
  'card holder': 'wallet_cardholder',
  'id card': 'identity_card',
  'student id': 'identity_card',
  'access card': 'identity_card',
  badge: 'identity_card',
  'identification card': 'identity_card',

  // Stationery & Books
  book: 'books_stationery',
  textbook: 'books_stationery',
  notebook: 'books_stationery',
  journal: 'books_stationery',
  diary: 'books_stationery',
  folder: 'books_stationery',
  binder: 'books_stationery',
  stationery: 'books_stationery',
  pen: 'books_stationery',
  calculator: 'calculator',

  // Bags
  backpack: 'bags',
  bag: 'bags',
  'laptop bag': 'bags',
  tote: 'bags',
  satchel: 'bags',
  pouch: 'bags',

  // Keys & Accessories
  keys: 'keys',
  key: 'keys',
  keychain: 'keys',
  glasses: 'eyewear',
  eyeglasses: 'eyewear',
  sunglasses: 'eyewear',
  spectacles: 'eyewear',
  umbrella: 'umbrella',
  jacket: 'clothing',
  hoodie: 'clothing',
  sweater: 'clothing',
  cap: 'clothing',
  hat: 'clothing',
  clothing: 'clothing',
  'personal accessory': 'personal_accessory',
  'personal item': 'personal_accessory',
  'personal belonging': 'personal_accessory',
  accessories: 'personal_accessory',
  accessory: 'personal_accessory',
};

const COMPATIBLE_CATEGORY_GROUPS: Record<string, string[]> = {
  audio_electronics: ['electronics', 'personal_accessory'],
  electronics: ['audio_electronics', 'mobile_device', 'charger_cable', 'watch_wearable', 'computer', 'calculator', 'personal_accessory'],
  mobile_device: ['electronics', 'personal_accessory'],
  charger_cable: ['electronics'],
  watch_wearable: ['electronics', 'personal_accessory'],
  computer: ['electronics'],
  wallet_cardholder: ['identity_card', 'personal_accessory'],
  identity_card: ['wallet_cardholder', 'personal_accessory'],
  eyewear: ['personal_accessory'],
  keys: ['personal_accessory'],
  bags: ['personal_accessory'],
  personal_accessory: [
    'audio_electronics',
    'electronics',
    'mobile_device',
    'watch_wearable',
    'wallet_cardholder',
    'identity_card',
    'eyewear',
    'keys',
    'bags',
  ],
};

const COLOR_SYNONYMS: Record<string, string> = {
  black: 'black',
  'matte black': 'black',
  'jet black': 'black',
  charcoal: 'black',
  onyx: 'black',
  dark: 'black',
  blue: 'blue',
  navy: 'blue',
  'navy blue': 'blue',
  'dark blue': 'blue',
  'light blue': 'blue',
  'sky blue': 'blue',
  cobalt: 'blue',
  royal: 'blue',
  red: 'red',
  crimson: 'red',
  maroon: 'red',
  scarlet: 'red',
  burgundy: 'red',
  green: 'green',
  olive: 'green',
  emerald: 'green',
  mint: 'green',
  teal: 'teal',
  cyan: 'teal',
  white: 'white',
  ivory: 'white',
  cream: 'white',
  'off white': 'white',
  gray: 'gray',
  grey: 'gray',
  'dark gray': 'gray',
  'dark grey': 'gray',
  'light gray': 'gray',
  'light grey': 'gray',
  'space gray': 'gray',
  graphite: 'gray',
  silver: 'gray',
  metallic: 'gray',
  slate: 'gray',
  brown: 'brown',
  tan: 'brown',
  beige: 'brown',
  khaki: 'brown',
  yellow: 'yellow',
  gold: 'yellow',
  amber: 'yellow',
  orange: 'orange',
  purple: 'purple',
  violet: 'purple',
  lavender: 'purple',
  pink: 'pink',
  rose: 'pink',
  'rose gold': 'pink',
};

const TOKEN_SYNONYMS: Record<string, string> = {
  scuff: 'scratch',
  scuffed: 'scratch',
  scratches: 'scratch',
  scratched: 'scratch',
  abrasion: 'scratch',
  scrape: 'scratch',
  scraped: 'scratch',
  dent: 'damaged',
  dented: 'damaged',
  torn: 'damaged',
  ripped: 'damaged',
  cracked: 'damaged',
  broken: 'damaged',
  damage: 'damaged',
  damaged: 'damaged',
  earbud: 'earbuds',
  earphone: 'earbuds',
  earphones: 'earbuds',
  airpod: 'earbuds',
  airpods: 'earbuds',
  wireless: 'bluetooth',
  flask: 'bottle',
  thermos: 'bottle',
  tumbler: 'bottle',
  rucksack: 'backpack',
  bagpack: 'backpack',
  spectacles: 'glasses',
  eyeglasses: 'glasses',
  cellphone: 'phone',
  smartphone: 'phone',
  mobile: 'phone',
  grey: 'gray',
  silver: 'gray',
  navy: 'blue',
  crimson: 'red',
  band: 'strap',
  loop: 'strap',
  wristband: 'strap',
  cord: 'cable',
  pouch: 'sleeve',
  cover: 'sleeve',
};

const STOPWORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'of',
  'on',
  'in',
  'at',
  'with',
  'to',
  'for',
  'is',
  'was',
  'it',
  'its',
  'my',
  'this',
  'that',
  'near',
  'by',
  'from',
  'item',
  'object',
  'found',
  'lost',
]);

export const CAMPUS_LOCATION_ZONES: Array<{ zone: string; keywords: string[] }> = [
  {
    zone: 'library',
    keywords: ['library', 'reading room', 'study hall', 'book return', 'library entrance', 'reference desk'],
  },
  {
    zone: 'student_center',
    keywords: ['student center', 'student union', 'cafeteria', 'canteen', 'food court', 'dining hall', 'lounge'],
  },
  {
    zone: 'academic_block',
    keywords: ['academic block', 'lecture hall', 'auditorium', 'classroom', 'lab', 'science building', 'engineering'],
  },
  {
    zone: 'sports_complex',
    keywords: ['gym', 'sports', 'playground', 'court', 'stadium', 'fitness', 'field'],
  },
  {
    zone: 'residence_hostel',
    keywords: ['hostel', 'dorm', 'dormitory', 'residence hall', 'residential'],
  },
  {
    zone: 'campus_transit',
    keywords: ['gate', 'parking', 'bus stop', 'shuttle', 'main entrance', 'security desk', 'reception'],
  },
];

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCategory(rawCategory: string | null | undefined, itemName?: string | null): string {
  const candidates = [rawCategory, itemName].filter(Boolean).map((s) => normalizeText(s!));
  for (const candidate of candidates) {
    if (CATEGORY_SYNONYMS[candidate]) {
      return CATEGORY_SYNONYMS[candidate];
    }
    for (const [key, canonical] of Object.entries(CATEGORY_SYNONYMS)) {
      if (candidate.includes(key)) {
        return canonical;
      }
    }
  }
  return candidates[0] || 'other';
}

export function areCategoriesCompatible(catA: string, catB: string): boolean {
  if (catA === catB) return true;
  if (catA === 'other' || catB === 'other') return true;
  const relatedA = COMPATIBLE_CATEGORY_GROUPS[catA] ?? [];
  const relatedB = COMPATIBLE_CATEGORY_GROUPS[catB] ?? [];
  return relatedA.includes(catB) || relatedB.includes(catA);
}

export function normalizeColor(rawColor: string | null | undefined): string {
  if (!rawColor) return '';
  const cleaned = normalizeText(rawColor);
  if (!cleaned || cleaned === 'unknown' || cleaned === 'none') return '';
  if (COLOR_SYNONYMS[cleaned]) return COLOR_SYNONYMS[cleaned];
  for (const [key, canonical] of Object.entries(COLOR_SYNONYMS)) {
    if (cleaned.includes(key)) {
      return canonical;
    }
  }
  return cleaned;
}

export function normalizeBrand(rawBrand: string | null | undefined): string | null {
  if (!rawBrand) return null;
  const cleaned = normalizeText(rawBrand);
  if (
    !cleaned ||
    cleaned === 'unknown' ||
    cleaned === 'unbranded' ||
    cleaned === 'generic' ||
    cleaned === 'none' ||
    cleaned === 'n a'
  ) {
    return null;
  }
  return cleaned;
}

export function tokenizeWithSynonyms(input: string): string[] {
  const cleaned = normalizeText(input);
  if (!cleaned) return [];
  const tokens = cleaned.split(' ').filter((t) => t.length > 1 && !STOPWORDS.has(t));
  return Array.from(new Set(tokens.map((t) => TOKEN_SYNONYMS[t] ?? t)));
}

export function normalizeLocation(location: string): {
  normalized: string;
  zone: string | null;
  tokens: string[];
} {
  const normalized = normalizeText(location);
  let detectedZone: string | null = null;
  for (const entry of CAMPUS_LOCATION_ZONES) {
    if (entry.keywords.some((kw) => normalized.includes(kw))) {
      detectedZone = entry.zone;
      break;
    }
  }
  const tokens = tokenizeWithSynonyms(normalized);
  return { normalized, zone: detectedZone, tokens };
}
