import { toDay } from "@/lib/format";

/** Hotel search form (GET /hotels). Server component, works without JavaScript. */
export function SearchBar({
  q = "",
  country = "",
  checkIn,
  checkOut,
  guests,
  countries,
  size = "md",
}: {
  q?: string;
  country?: string;
  checkIn?: Date | null;
  checkOut?: Date | null;
  guests?: number | null;
  countries: { slug: string; name: string }[];
  size?: "md" | "lg";
}) {
  const today = toDay(new Date());
  const field = "rounded-xl px-4 py-2 hover:bg-gray-50";
  return (
    <form
      action="/hotels"
      className={`grid grid-cols-2 gap-1 rounded-2xl border border-gray-200 bg-white p-2 shadow-lg md:grid-cols-[1.3fr_1fr_1fr_1fr_0.8fr_auto] ${
        size === "lg" ? "md:p-3" : ""
      }`}
    >
      <label className={`${field} col-span-2 md:col-span-1`}>
        <span className="block text-xs font-semibold">Where</span>
        <input name="q" defaultValue={q} placeholder="City, hotel or place" className="w-full bg-transparent text-sm outline-none" />
      </label>
      <label className={`${field} col-span-2 md:col-span-1`}>
        <span className="block text-xs font-semibold">Country</span>
        <select name="country" defaultValue={country} className="w-full bg-transparent text-sm outline-none">
          <option value="">Any country</option>
          {countries.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        <span className="block text-xs font-semibold">Check in</span>
        <input type="date" name="checkIn" min={today} defaultValue={checkIn ? toDay(checkIn) : ""} className="w-full bg-transparent text-sm outline-none" />
      </label>
      <label className={field}>
        <span className="block text-xs font-semibold">Check out</span>
        <input type="date" name="checkOut" min={today} defaultValue={checkOut ? toDay(checkOut) : ""} className="w-full bg-transparent text-sm outline-none" />
      </label>
      <label className={`${field} col-span-2 md:col-span-1`}>
        <span className="block text-xs font-semibold">Guests</span>
        <input type="number" name="guests" min={1} max={50} defaultValue={guests ?? 2} className="w-full bg-transparent text-sm outline-none" />
      </label>
      <button type="submit" className="col-span-2 rounded-xl bg-rose-600 px-6 py-3 font-semibold text-white hover:bg-rose-700 md:col-span-1">
        Search
      </button>
    </form>
  );
}
