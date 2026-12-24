import { PrismaClient, type Itinerary, type Listing, type Room } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

// Deterministic pseudo-random so every seed gives the same data
let s = 42;
const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const img = (seed: string, n = 1) =>
  Array.from({ length: n }, (_, k) => `https://picsum.photos/seed/${seed}-${k}/1200/800`);

const COUNTRIES: { name: string; description: string; cities: string[] }[] = [
  {
    name: "Sri Lanka",
    description:
      "Golden beaches, misty tea country, ancient cities and wildlife safaris — all on one island small enough to explore in a week or two.",
    cities: ["Colombo", "Kandy", "Ella", "Galle", "Sigiriya"],
  },
  {
    name: "Japan",
    description: "Neon cities, quiet temples, hot springs and some of the best food on earth.",
    cities: ["Tokyo", "Kyoto", "Osaka", "Hakone"],
  },
  {
    name: "Italy",
    description: "Art, history, coastlines and long dinners — from Rome's ruins to the lakes of the north.",
    cities: ["Rome", "Florence", "Venice", "Lake Como"],
  },
  {
    name: "Indonesia",
    description: "Thousands of islands with rice terraces, volcanoes, reefs and Bali's laid-back beach towns.",
    cities: ["Ubud", "Seminyak", "Yogyakarta"],
  },
  {
    name: "Portugal",
    description: "Sunny Atlantic coast, tiled old towns, port wine cellars and great value city breaks.",
    cities: ["Lisbon", "Porto", "Lagos"],
  },
  {
    name: "Iceland",
    description: "Glaciers, waterfalls, black-sand beaches and the northern lights.",
    cities: ["Reykjavik", "Vik", "Akureyri"],
  },
];

// Approximate city-centre coordinates; each hotel is placed a little around them.
const CITY_COORDS: Record<string, [number, number]> = {
  Colombo: [6.9271, 79.8612], Kandy: [7.2906, 80.6337], Ella: [6.8667, 81.0466], Galle: [6.0329, 80.2168], Sigiriya: [7.957, 80.7603],
  Tokyo: [35.6762, 139.6503], Kyoto: [35.0116, 135.7681], Osaka: [34.6937, 135.5023], Hakone: [35.2324, 139.1069],
  Rome: [41.9028, 12.4964], Florence: [43.7696, 11.2558], Venice: [45.4408, 12.3155], "Lake Como": [45.9855, 9.2615],
  Ubud: [-8.5069, 115.2625], Seminyak: [-8.6913, 115.1682], Yogyakarta: [-7.7956, 110.3695],
  Lisbon: [38.7223, -9.1393], Porto: [41.1579, -8.6291], Lagos: [37.1028, -8.673],
  Reykjavik: [64.1466, -21.9426], Vik: [63.4186, -19.006], Akureyri: [65.6885, -18.1262],
};

const CATEGORIES = ["Resort", "Boutique", "City hotel", "Beach hotel", "Eco lodge", "Heritage", "Guesthouse", "Villa"];
const NAMES = ["Grand", "Royal", "Serene", "Palm", "Harbour", "Hilltop", "Garden", "Lagoon", "Heritage", "Azure", "Cedar", "Summit"];
const SUFFIX = ["Hotel", "Resort", "Retreat", "Lodge", "Suites", "Inn"];
const AMENITIES = [
  "Free Wifi", "Swimming pool", "Spa", "Restaurant", "Bar", "Breakfast included", "Free parking",
  "Airport shuttle", "Fitness center", "Air conditioning", "Room service", "Family rooms",
  "Sea view", "Pet friendly", "24-hour front desk",
];
const ROOM_TYPES: { name: string; capacity: number; beds: string; mult: number }[] = [
  { name: "Standard Double", capacity: 2, beds: "1 double bed", mult: 1 },
  { name: "Deluxe Twin", capacity: 2, beds: "2 single beds", mult: 1.3 },
  { name: "Deluxe King", capacity: 2, beds: "1 king bed", mult: 1.5 },
  { name: "Family Room", capacity: 4, beds: "1 king bed, 2 single beds", mult: 1.9 },
  { name: "Junior Suite", capacity: 3, beds: "1 king bed, 1 sofa bed", mult: 2.4 },
];
const COMMENTS = [
  "Absolutely loved our stay. Spotless rooms and friendly staff.",
  "Great location and a really helpful front desk. Would book again.",
  "Peaceful, comfortable and the breakfast was excellent.",
  "The view from our room was worth it alone. Beds were super comfy.",
  "Lovely hotel, check-in was quick and everything was clean.",
  "Good value for money. A few small things could be improved but overall great.",
];

const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

/** The seed wipes every table, so only allow it on a local database unless explicitly forced. */
function assertSafeToSeed() {
  const url = process.env.DATABASE_URL ?? "";
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    /* not a URL */
  }
  const local = ["localhost", "127.0.0.1"].includes(host);
  if ((!local || process.env.NODE_ENV === "production") && process.env.ALLOW_DEMO_SEED !== "yes") {
    throw new Error(
      `Refusing to seed: this deletes ALL data and the database (${host || "unknown host"}) is not local. ` +
        "Never seed production. To seed a non-local test database anyway, set ALLOW_DEMO_SEED=yes.",
    );
  }
}

async function main() {
  assertSafeToSeed();
  await prisma.hotelStaff.deleteMany();
  await prisma.message.deleteMany();
  await prisma.authToken.deleteMany();
  await prisma.account.deleteMany();
  await prisma.emailLog.deleteMany();
  await prisma.roomRate.deleteMany();
  await prisma.roomBlock.deleteMany();
  await prisma.tourBooking.deleteMany();
  await prisma.itineraryDay.deleteMany();
  await prisma.itinerary.deleteMany();
  await prisma.favorite.deleteMany();
  await prisma.review.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.room.deleteMany();
  await prisma.listing.deleteMany();
  await prisma.country.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash("password123", 10);
  await prisma.user.create({ data: { name: "Site Admin", email: "admin@staynoova.test", passwordHash, role: "admin", emailVerified: new Date() } });
  const hosts = await Promise.all(
    ["Amara Perera", "Kenji Sato", "Lucia Costa", "Noah Williams"].map((name, i) =>
      prisma.user.create({ data: { name, email: `host${i + 1}@staynoova.test`, passwordHash, emailVerified: new Date() } }),
    ),
  );
  const guests = await Promise.all(
    ["Demo Guest", "Priya N.", "Tom B.", "Elena R.", "Sam K."].map((name, i) =>
      prisma.user.create({
        data: { name, email: i === 0 ? "guest@staynoova.test" : `guest${i}@staynoova.test`, passwordHash, emailVerified: new Date() },
      }),
    ),
  );

  // Countries, hotels and rooms
  const hotelsByCity = new Map<string, Listing>();
  const allHotels: (Listing & { rooms: Room[] })[] = [];
  let h = 0;
  for (const c of COUNTRIES) {
    const country = await prisma.country.create({
      data: { name: c.name, slug: slugify(c.name), description: c.description, image: img(`country-${slugify(c.name)}`)[0] },
    });
    for (const city of c.cities) {
      const category = pick(CATEGORIES);
      const stars = int(3, 5);
      const base = int(40, 160) + stars * 20;
      const amenities = [...AMENITIES].sort(() => rand() - 0.5).slice(0, int(6, 11));
      const roomTypes = [...ROOM_TYPES].sort(() => rand() - 0.5).slice(0, int(2, 4)).sort((a, b) => a.mult - b.mult);
      const hotel = await prisma.listing.create({
        data: {
          title: `${pick(NAMES)} ${city} ${pick(SUFFIX)}`,
          description:
            `A ${stars}-star ${category.toLowerCase()} in ${city}, ${c.name}. ` +
            `Comfortable rooms, a warm welcome and an easy base for exploring the city and its surroundings. ` +
            `Guests love the location and the breakfast.`,
          city,
          countryId: country.id,
          category,
          stars,
          address: `${int(1, 250)} ${pick(["Main", "Lake", "Temple", "Harbour", "Station"])} Road, ${city}`,
          hostId: hosts[h % hosts.length].id,
          cancellationPolicy: (["flexible", "moderate", "strict"] as const)[h % 3],
          latitude: CITY_COORDS[city] ? CITY_COORDS[city][0] + (rand() - 0.5) * 0.02 : null,
          longitude: CITY_COORDS[city] ? CITY_COORDS[city][1] + (rand() - 0.5) * 0.02 : null,
          images: JSON.stringify(img(`hotel-${h}`, 5)),
          amenities: JSON.stringify(amenities),
          rooms: {
            create: roomTypes.map((r, k) => ({
              name: r.name,
              description: `${r.beds}, private bathroom, air conditioning and free Wifi.`,
              pricePerNight: Math.round(base * r.mult),
              capacity: r.capacity,
              beds: r.beds,
              quantity: int(1, 6),
              images: JSON.stringify(img(`room-${h}-${k}`, 2)),
            })),
          },
        },
        include: { rooms: true },
      });
      hotelsByCity.set(city, hotel);
      allHotels.push(hotel);
      h++;

      for (let r = 0; r < int(0, 5); r++) {
        await prisma.review.create({
          data: { listingId: hotel.id, userId: guests[1 + (r % 4)].id, rating: int(4, 5), comment: pick(COMMENTS) },
        });
      }
    }
  }

  // Staff: a Staynoova team member, and reception staff at host1's first hotel.
  await prisma.user.create({ data: { name: "Sam Support", email: "staff@staynoova.test", passwordHash, role: "staff", emailVerified: new Date() } });
  const reception = await prisma.user.create({
    data: { name: "Rani Reception", email: "reception@staynoova.test", passwordHash, emailVerified: new Date() },
  });
  const receptionHotel = allHotels.find((x) => x.hostId === hosts[0].id)!;
  await prisma.hotelStaff.create({ data: { listingId: receptionHotel.id, userId: reception.id } });

  // Itineraries
  const countryId = async (name: string) => (await prisma.country.findUniqueOrThrow({ where: { name } })).id;
  const tours: {
    title: string;
    country: string;
    price: number;
    summary: string;
    highlights: string[];
    days: [string, string, string][]; // [city, title, description]
  }[] = [
    {
      title: "Classic Sri Lanka in 7 Days",
      country: "Sri Lanka",
      price: 890,
      summary: "Ancient cities, tea country train ride and the southern coast in one week.",
      highlights: ["Climb Sigiriya Rock Fortress", "Temple of the Tooth in Kandy", "Scenic train to Ella", "Galle Fort at sunset"],
      days: [
        ["Colombo", "Arrival in Colombo", "Meet your driver at the airport, transfer to the hotel and enjoy an evening walk at Galle Face Green."],
        ["Sigiriya", "Sigiriya Rock Fortress", "Drive to the Cultural Triangle and climb the 5th-century rock fortress."],
        ["Kandy", "Dambulla & Kandy", "Visit the Dambulla cave temples, then continue to Kandy for the evening puja at the Temple of the Tooth."],
        ["Ella", "Train to Ella", "Take one of the world's most scenic train rides through tea plantations to Ella."],
        ["Ella", "Little Adam's Peak & Nine Arch Bridge", "Morning hike with views over the valley, then see the famous Nine Arch Bridge."],
        ["Galle", "South coast", "Drive down to the coast and explore the Dutch fort town of Galle."],
        ["Colombo", "Departure", "Transfer back to Colombo airport for your flight home."],
      ],
    },
    {
      title: "Japan Highlights: Tokyo to Kyoto",
      country: "Japan",
      price: 1650,
      summary: "Modern Tokyo, Mt Fuji views from Hakone and the temples of Kyoto, with bullet train travel.",
      highlights: ["Shibuya & Asakusa", "Hot springs in Hakone", "Fushimi Inari shrine", "Osaka street food"],
      days: [
        ["Tokyo", "Welcome to Tokyo", "Arrive and settle in. Evening in Shinjuku."],
        ["Tokyo", "Tokyo old and new", "Asakusa temple, Ueno, then Shibuya crossing and Harajuku."],
        ["Hakone", "Hakone & Mt Fuji", "Lake Ashi cruise and ropeway with Fuji views. Overnight with onsen."],
        ["Kyoto", "Bullet train to Kyoto", "Ride the shinkansen to Kyoto and stroll Gion in the evening."],
        ["Kyoto", "Temples and shrines", "Fushimi Inari, Kiyomizu-dera and the Arashiyama bamboo grove."],
        ["Osaka", "Osaka food tour", "Day trip to Osaka for Dotonbori street food, then depart."],
      ],
    },
    {
      title: "Italian Art Cities",
      country: "Italy",
      price: 1290,
      summary: "Rome, Florence and Venice by fast train — the essential first trip to Italy.",
      highlights: ["Colosseum & Roman Forum", "Uffizi Gallery", "Gondola in Venice"],
      days: [
        ["Rome", "Arrive in Rome", "Check in and enjoy an evening walk to the Trevi Fountain."],
        ["Rome", "Ancient Rome", "Guided visit of the Colosseum, Forum and Palatine Hill."],
        ["Florence", "Train to Florence", "Fast train to Florence; afternoon at the Duomo."],
        ["Florence", "Renaissance Florence", "Uffizi Gallery and sunset at Piazzale Michelangelo."],
        ["Venice", "Venice", "Train to Venice, gondola ride and departure the next morning."],
      ],
    },
    {
      title: "Bali Culture & Beaches",
      country: "Indonesia",
      price: 740,
      summary: "Rice terraces and temples in Ubud, then sunsets on the beach in Seminyak.",
      highlights: ["Tegallalang rice terraces", "Sacred Monkey Forest", "Uluwatu temple at sunset"],
      days: [
        ["Ubud", "Arrive in Ubud", "Transfer to Ubud in the green heart of Bali."],
        ["Ubud", "Rice terraces", "Morning at Tegallalang terraces and a Balinese cooking class."],
        ["Ubud", "Temples & waterfalls", "Tirta Empul water temple and Tegenungan waterfall."],
        ["Seminyak", "To the coast", "Move to Seminyak; afternoon on the beach."],
        ["Seminyak", "Uluwatu sunset", "Clifftop Uluwatu temple and Kecak fire dance, then depart."],
      ],
    },
    {
      title: "Iceland Ring of Fire & Ice",
      country: "Iceland",
      price: 1480,
      summary: "Golden Circle, south coast waterfalls and glacier lagoons in four days.",
      highlights: ["Golden Circle", "Seljalandsfoss & Skógafoss", "Black-sand beach at Vik"],
      days: [
        ["Reykjavik", "Reykjavik", "Arrive and explore the capital's harbour and Hallgrímskirkja."],
        ["Reykjavik", "Golden Circle", "Þingvellir, Geysir and Gullfoss waterfall."],
        ["Vik", "South coast", "Waterfalls, glacier walk and the black-sand beach at Reynisfjara."],
        ["Reykjavik", "Return & departure", "Drive back to Reykjavik, with a stop at a geothermal lagoon."],
      ],
    },
  ];
  const itineraries: Itinerary[] = [];
  for (const [i, t] of tours.entries()) {
    itineraries.push(
      await prisma.itinerary.create({
        data: {
          title: t.title,
          slug: slugify(t.title),
          countryId: await countryId(t.country),
          summary: t.summary,
          description: `${t.summary} This trip includes hand-picked hotels, private transfers between stops and a local guide on the main sightseeing days. Prices are per person, based on two people sharing.`,
          pricePerPerson: t.price,
          images: JSON.stringify(img(`tour-${i}`, 4)),
          highlights: JSON.stringify(t.highlights),
          included: JSON.stringify(["Hotel nights with breakfast", "Private transfers", "Local guide on sightseeing days", "Entrance fees listed in the plan"]),
          days: {
            create: t.days.map(([city, title, description], d) => ({
              day: d + 1,
              city,
              title,
              description,
              listingId: d === t.days.length - 1 && t.days.length > 4 ? null : (hotelsByCity.get(city)?.id ?? null),
            })),
          },
        },
      }),
    );
  }

  // Bookings relative to today (dates are UTC midnight, like the app stores them).
  const day = (offset: number) => {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + offset);
    return d;
  };
  const book = (hotel: (typeof allHotels)[number], roomIdx: number, userId: string, from: number, nights: number, status: string) => {
    const room = hotel.rooms[roomIdx % hotel.rooms.length];
    return prisma.booking.create({
      data: {
        listingId: hotel.id, roomId: room.id, userId, checkIn: day(from), checkOut: day(from + nights),
        rooms: 1, guests: Math.min(2, room.capacity), totalPrice: room.pricePerNight * nights, status,
        expiresAt: status === "pending" ? new Date(Date.now() + 40 * 3_600_000) : null,
      },
    });
  };
  // Demo guest: a completed stay (reviewable), a confirmed upcoming stay and a pending request.
  await book(allHotels[0], 0, guests[0].id, -20, 3, "confirmed");
  await book(allHotels[6], 1, guests[0].id, 14, 4, "confirmed");
  await book(allHotels[9], 0, guests[0].id, 40, 2, "pending");
  // Other guests: a mix so hosts and admin have requests to handle.
  for (let i = 0; i < allHotels.length; i += 2) {
    await book(allHotels[i], i, guests[1 + (i % 4)].id, int(3, 30), int(2, 5), i % 4 === 0 ? "pending" : "confirmed");
    if (i % 3 === 0) await book(allHotels[i + 1], 0, guests[1 + ((i + 1) % 4)].id, -int(30, 60), int(2, 6), "confirmed");
  }

  // Seasonal prices: high season over the year-end holidays (+40%), and a blocked renovation period.
  const year = new Date().getUTCFullYear();
  for (const hotel of allHotels.slice(0, 8)) {
    for (const room of hotel.rooms) {
      await prisma.roomRate.create({
        data: {
          roomId: room.id,
          label: "Holiday season",
          startDate: new Date(Date.UTC(year, 11, 20)),
          endDate: new Date(Date.UTC(year + 1, 0, 6)),
          pricePerNight: Math.round(room.pricePerNight * 1.4),
        },
      });
    }
  }
  await prisma.roomBlock.create({
    data: { roomId: allHotels[2].rooms[0].id, startDate: day(25), endDate: day(32), rooms: allHotels[2].rooms[0].quantity, note: "Renovation" },
  });

  // Fixed departures for the first tour (every 2 weeks), groups of 10.
  await prisma.itinerary.update({
    where: { id: itineraries[0].id },
    data: { maxGroupSize: 10, departures: JSON.stringify([21, 35, 49, 63, 77].map((d) => day(d).toISOString().slice(0, 10))) },
  });

  // A short conversation on the demo guest's upcoming stay.
  const upcoming = await prisma.booking.findFirst({ where: { userId: guests[0].id, status: "confirmed", checkIn: { gt: new Date() } }, include: { listing: true } });
  if (upcoming) {
    await prisma.message.create({ data: { bookingId: upcoming.id, senderId: guests[0].id, body: "Hi! Could we check in a bit earlier, around 11am?" } });
    await prisma.message.create({ data: { bookingId: upcoming.id, senderId: upcoming.listing.hostId, body: "Of course — we'll have your room ready by 11. See you soon!" } });
  }

  // Tour requests
  const tour = (it: (typeof itineraries)[number], userId: string, from: number, travelers: number, status: string) =>
    prisma.tourBooking.create({
      data: { itineraryId: it.id, userId, startDate: day(from), travelers, totalPrice: it.pricePerPerson * travelers, status },
    });
  await tour(itineraries[0], guests[0].id, 63, 2, "pending");
  await tour(itineraries[1], guests[1].id, 30, 2, "confirmed");
  await tour(itineraries[2], guests[2].id, 45, 4, "pending");

  console.log(
    "Seeded. Log in as admin@, staff@, guest@, host1@ or reception@staynoova.test (password: password123). " +
      `Reception works at ${receptionHotel.title}.`,
  );
}

main().finally(() => prisma.$disconnect());
