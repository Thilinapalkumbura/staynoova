"use client";

/**
 * The sidebar button on a hotel page. Without dates it says "Choose dates", scrolls to the rooms
 * and opens the check-in date picker, because rooms can only be booked once dates are chosen.
 * Without JavaScript it is still a plain link to #rooms.
 */
export function SeeRoomsButton({ hasDates }: { hasDates: boolean }) {
  function onClick(e: React.MouseEvent<HTMLAnchorElement>) {
    const rooms = document.getElementById("rooms");
    if (!rooms) return;
    e.preventDefault();
    rooms.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", "#rooms");
    if (hasDates) return;
    const checkIn = document.getElementById("check-in") as HTMLInputElement | null;
    if (!checkIn) return;
    checkIn.focus({ preventScroll: true });
    try {
      checkIn.showPicker();
    } catch {
      // Some browsers don't support showPicker; the field is focused, which is enough.
    }
  }

  return (
    <a href="#rooms" onClick={onClick} className="mt-4 block rounded-lg bg-rose-600 px-4 py-3 text-center font-semibold text-white hover:bg-rose-700">
      {hasDates ? "See rooms" : "Choose dates"}
    </a>
  );
}
