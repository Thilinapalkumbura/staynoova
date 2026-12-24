import { prisma } from "./db";
import { sendEmail } from "./email";
import { bookingRef, fmtDate, money, plural } from "./format";

// Email notifications. Called from server actions via `after()`, so they run once the
// response is sent and never slow down or break the action itself.

const safe = (fn: () => Promise<unknown>) => fn().catch((e) => console.error("[notify]", e));

export const notifyWelcome = (user: { name: string; email: string }) =>
  safe(() =>
    sendEmail(user.email, {
      subject: "Welcome to Staynoova",
      heading: `Welcome, ${user.name}!`,
      lines: [
        "Your account is ready. Browse hotels country by country, or let us plan the whole trip with one of our ready-made tours.",
        "Have a hotel? You can list it from the host dashboard and start receiving booking requests.",
      ],
      cta: { label: "Start exploring", path: "/" },
    }),
  );

async function loadBooking(id: string) {
  return prisma.booking.findUnique({
    where: { id },
    include: {
      user: { select: { name: true, email: true } },
      room: { select: { name: true } },
      listing: { select: { title: true, city: true, checkInTime: true, host: { select: { name: true, email: true } } } },
    },
  });
}
type LoadedBooking = NonNullable<Awaited<ReturnType<typeof loadBooking>>>;

const bookingDetails = (b: LoadedBooking): [string, string][] => [
  ["Hotel", `${b.listing.title}, ${b.listing.city}`],
  ["Room", `${b.rooms} × ${b.room.name}`],
  ["Check-in", `${fmtDate(b.checkIn)} (from ${b.listing.checkInTime})`],
  ["Check-out", fmtDate(b.checkOut)],
  ["Guests", String(b.guests)],
  ["Total", money(b.totalPrice)],
  ["Reference", bookingRef(b.id)],
];

/** New hotel request: confirmation to the guest, action needed for the host. */
export const notifyBookingRequested = (bookingId: string) =>
  safe(async () => {
    const b = await loadBooking(bookingId);
    if (!b) return;
    const details = bookingDetails(b);
    await Promise.all([
      sendEmail(b.user.email, {
        subject: `Request sent: ${b.listing.title}`,
        heading: "We've sent your booking request",
        lines: [
          `Hi ${b.user.name}, your request has been sent to ${b.listing.title}. Your rooms are held while the hotel confirms.`,
          "We'll email you as soon as the hotel responds.",
        ],
        details,
        cta: { label: "View your booking", path: `/trips/${b.id}` },
      }),
      sendEmail(b.listing.host.email, {
        subject: `New booking request from ${b.user.name}`,
        heading: "You have a new booking request",
        lines: [`${b.user.name} would like to stay at ${b.listing.title}. Please confirm or decline the request.`],
        details: [["Guest", `${b.user.name} (${b.user.email})`], ...details],
        cta: { label: "Review request", path: `/trips/${b.id}` },
      }),
    ]);
  });

/**
 * Status change on a hotel booking. `status` is the status the action set (not re-read later,
 * so a quick follow-up change can't alter this email). `by` decides who gets notified.
 */
export const notifyBookingStatus = (bookingId: string, by: "guest" | "hotel" | "admin", status: string) =>
  safe(async () => {
    const loaded = await loadBooking(bookingId);
    if (!loaded) return;
    const b = { ...loaded, status };
    const details = bookingDetails(b);
    const path = `/trips/${b.id}`;

    if (b.status === "confirmed") {
      await sendEmail(b.user.email, {
        subject: `Confirmed: ${b.listing.title}, ${fmtDate(b.checkIn)}`,
        heading: "Your stay is confirmed 🎉",
        lines: [`Good news, ${b.user.name}! ${b.listing.title} has confirmed your booking.`],
        details,
        cta: { label: "View booking", path },
      });
    } else if (b.status === "expired") {
      await Promise.all([
        sendEmail(b.user.email, {
          subject: `Request expired: ${b.listing.title}`,
          heading: "Your booking request expired",
          lines: [
            `Sorry, ${b.user.name} — ${b.listing.title} didn't answer your request in time, so it has expired and the rooms were released.`,
            "You can send a new request or try another hotel.",
          ],
          details,
          cta: { label: "Find another hotel", path: `/hotels?q=${encodeURIComponent(b.listing.city)}` },
        }),
        sendEmail(b.listing.host.email, {
          subject: `Request expired: ${bookingRef(b.id)}`,
          heading: "A booking request expired",
          lines: [`The request from ${b.user.name} for ${b.listing.title} wasn't answered in time and has expired.`],
          details,
          cta: { label: "Open host dashboard", path: "/host" },
        }),
      ]);
    } else if (b.status === "rejected") {
      await sendEmail(b.user.email, {
        subject: `Request declined: ${b.listing.title}`,
        heading: "Your booking request was declined",
        lines: [
          `Sorry, ${b.user.name} — ${b.listing.title} can't accept your request for these dates.`,
          "Other hotels nearby may still have rooms available.",
        ],
        details,
        cta: { label: "Find another hotel", path: `/hotels?q=${encodeURIComponent(b.listing.city)}` },
      });
    } else if (b.status === "cancelled") {
      if (by === "guest") {
        await sendEmail(b.listing.host.email, {
          subject: `Booking cancelled by guest: ${bookingRef(b.id)}`,
          heading: "A guest cancelled their booking",
          lines: [`${b.user.name} cancelled their booking at ${b.listing.title}. The rooms are available again.`],
          details,
          cta: { label: "Open host dashboard", path: "/host" },
        });
      } else {
        await sendEmail(b.user.email, {
          subject: `Booking cancelled: ${b.listing.title}`,
          heading: "Your booking was cancelled",
          lines: [`Hi ${b.user.name}, your booking at ${b.listing.title} has been cancelled by the ${by === "admin" ? "Staynoova team" : "hotel"}.`],
          details,
          cta: { label: "View booking", path },
        });
      }
    }
  });

async function loadTourRequest(id: string) {
  return prisma.tourBooking.findUnique({
    where: { id },
    include: {
      user: { select: { name: true, email: true } },
      itinerary: { select: { title: true, slug: true, _count: { select: { days: true } } } },
    },
  });
}
type LoadedTour = NonNullable<Awaited<ReturnType<typeof loadTourRequest>>>;

const tourDetails = (t: LoadedTour): [string, string][] => [
  ["Tour", t.itinerary.title],
  ["Start date", fmtDate(t.startDate)],
  ["Length", plural(t.itinerary._count.days, "day")],
  ["Travelers", String(t.travelers)],
  ["Total", money(t.totalPrice)],
  ["Reference", bookingRef(t.id)],
];

/** New tour request: confirmation to the customer, notice to every admin. */
export const notifyTourRequested = (requestId: string) =>
  safe(async () => {
    const t = await loadTourRequest(requestId);
    if (!t) return;
    const admins = await prisma.user.findMany({ where: { role: "admin" }, select: { email: true } });
    const details = tourDetails(t);
    await Promise.all([
      sendEmail(t.user.email, {
        subject: `Tour request received: ${t.itinerary.title}`,
        heading: "We've received your tour request",
        lines: [`Thanks, ${t.user.name}! Our team will check availability and confirm your tour shortly.`],
        details,
        cta: { label: "View my trips", path: "/trips#tours" },
      }),
      ...admins.map((a) =>
        sendEmail(a.email, {
          subject: `New tour request: ${t.itinerary.title}`,
          heading: "New tour request",
          lines: [`${t.user.name} (${t.user.email}) requested ${t.itinerary.title}.`, ...(t.note ? [`Message: “${t.note}”`] : [])],
          details,
          cta: { label: "Review tour requests", path: "/admin/tour-requests?status=pending" },
        }),
      ),
    ]);
  });

export const notifyTourStatus = (requestId: string, by: "customer" | "admin", status: string) =>
  safe(async () => {
    const loaded = await loadTourRequest(requestId);
    if (!loaded) return;
    const t = { ...loaded, status };
    const details = tourDetails(t);
    if (t.status === "confirmed") {
      await sendEmail(t.user.email, {
        subject: `Tour confirmed: ${t.itinerary.title}`,
        heading: "Your tour is confirmed 🎉",
        lines: [`Great news, ${t.user.name}! Your ${t.itinerary.title} tour is confirmed. We'll be in touch with the final details.`],
        details,
        cta: { label: "View tour", path: `/tours/${t.itinerary.slug}` },
      });
    } else if (t.status === "rejected") {
      await sendEmail(t.user.email, {
        subject: `Tour request declined: ${t.itinerary.title}`,
        heading: "We couldn't confirm your tour",
        lines: [`Sorry, ${t.user.name} — we can't run ${t.itinerary.title} on your chosen date. Try another date or one of our other tours.`],
        details,
        cta: { label: "Browse tours", path: "/tours" },
      });
    } else if (t.status === "cancelled") {
      if (by === "customer") {
        const admins = await prisma.user.findMany({ where: { role: "admin" }, select: { email: true } });
        await Promise.all(
          admins.map((a) =>
            sendEmail(a.email, {
              subject: `Tour request cancelled: ${bookingRef(t.id)}`,
              heading: "A customer cancelled their tour request",
              lines: [`${t.user.name} cancelled their ${t.itinerary.title} request.`],
              details,
              cta: { label: "Open tour requests", path: "/admin/tour-requests" },
            }),
          ),
        );
      } else {
        await sendEmail(t.user.email, {
          subject: `Tour cancelled: ${t.itinerary.title}`,
          heading: "Your tour was cancelled",
          lines: [`Hi ${t.user.name}, your ${t.itinerary.title} tour has been cancelled by the Staynoova team. Please contact us if you have questions.`],
          details,
        });
      }
    }
  });

export const sendVerificationEmail = (user: { name: string; email: string }, token: string) =>
  safe(() =>
    sendEmail(user.email, {
      subject: "Confirm your email address",
      heading: "Please confirm your email",
      lines: [`Hi ${user.name}, please confirm this is your email address so you can send booking requests. The link is valid for 48 hours.`],
      cta: { label: "Confirm email", path: `/verify-email?token=${encodeURIComponent(token)}` },
    }),
  );

export const sendPasswordResetEmail = (user: { name: string; email: string }, token: string) =>
  safe(() =>
    sendEmail(user.email, {
      subject: "Reset your Staynoova password",
      heading: "Reset your password",
      lines: [
        `Hi ${user.name}, we received a request to reset your password. The link is valid for 1 hour.`,
        "If you didn't ask for this, you can ignore this email — your password won't change.",
      ],
      cta: { label: "Choose a new password", path: `/reset-password?token=${encodeURIComponent(token)}` },
    }),
  );

/** New booking message: guest → hotel host, hotel/admin → guest. */
export const notifyNewMessage = (messageId: string) =>
  safe(async () => {
    const m = await prisma.message.findUnique({
      where: { id: messageId },
      include: {
        sender: { select: { id: true, name: true } },
        booking: {
          include: {
            user: { select: { id: true, name: true, email: true } },
            listing: { select: { title: true, host: { select: { name: true, email: true } } } },
          },
        },
      },
    });
    if (!m) return;
    const fromGuest = m.senderId === m.booking.user.id;
    const to = fromGuest ? m.booking.listing.host : m.booking.user;
    const from = fromGuest ? m.sender.name : m.booking.listing.title;
    await sendEmail(to.email, {
      subject: `New message from ${from} (${bookingRef(m.bookingId)})`,
      heading: `${from} sent you a message`,
      lines: [m.body.length > 600 ? `${m.body.slice(0, 600)}…` : m.body],
      details: [
        ["Booking", `${m.booking.listing.title} · ${fmtDate(m.booking.checkIn)}`],
        ["Reference", bookingRef(m.bookingId)],
      ],
      cta: { label: "Reply", path: `/trips/${m.bookingId}#messages` },
    });
  });

export const sendInviteEmail = (user: { name: string; email: string; role: string }, token: string, invitedBy: string) =>
  safe(() =>
    sendEmail(user.email, {
      subject: user.role === "admin" ? "You've been made a Staynoova admin" : "You're invited to Staynoova",
      heading: `Welcome to Staynoova, ${user.name}`,
      lines: [
        `${invitedBy} created a Staynoova account for you${user.role === "admin" ? " with admin access" : ""}.`,
        "Choose a password to finish setting it up. The link is valid for 7 days.",
      ],
      details: [["Email", user.email]],
      cta: { label: "Set your password", path: `/reset-password?token=${encodeURIComponent(token)}` },
    }),
  );
