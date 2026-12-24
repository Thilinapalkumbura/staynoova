export const CATEGORIES = [
  "Resort",
  "Boutique",
  "City hotel",
  "Beach hotel",
  "Eco lodge",
  "Heritage",
  "Guesthouse",
  "Villa",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_ICONS: Record<Category, string> = {
  Resort: "🌴",
  Boutique: "✨",
  "City hotel": "🏙️",
  "Beach hotel": "🏖️",
  "Eco lodge": "🌿",
  Heritage: "🏛️",
  Guesthouse: "🏡",
  Villa: "🏊",
};

export const AMENITIES = [
  "Free Wifi",
  "Swimming pool",
  "Spa",
  "Restaurant",
  "Bar",
  "Breakfast included",
  "Free parking",
  "Airport shuttle",
  "Fitness center",
  "Air conditioning",
  "Room service",
  "Family rooms",
  "Sea view",
  "Pet friendly",
  "24-hour front desk",
] as const;
export type Amenity = (typeof AMENITIES)[number];

export const isCategory = (v: unknown): v is Category =>
  typeof v === "string" && (CATEGORIES as readonly string[]).includes(v);

export const isAmenity = (v: unknown): v is Amenity =>
  typeof v === "string" && (AMENITIES as readonly string[]).includes(v);

export const MAX_NIGHTS = 60;
export const MAX_ROOMS_PER_BOOKING = 10;
export const MAX_TRAVELERS = 20;

/** Booking statuses. Pending and confirmed bookings both hold rooms. */
export const ACTIVE_STATUSES = ["pending", "confirmed"];
