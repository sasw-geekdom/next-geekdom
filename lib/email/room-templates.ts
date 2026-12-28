/**
 * ROOM BOOKING EMAILS, on the member emails' brand (./member-templates.ts),
 * editable in Settings → Emails (the room, the time and the links stay in
 * code).
 *
 *   member  booked (a receipt they can find later) · today (the morning-of
 *           reminder, app/api/cron/room-reminders) · canceled BY STAFF
 *
 * A member cancelling their own booking gets no email — they just did it.
 * PURE (no server-only imports).
 */

import { escapeHtml } from "@/lib/email/templates";
import { button, details, editable, eyebrow, firstName, h1, link, muted, p, url, type Email } from "@/lib/email/member-templates";
import { dayLabel, lengthLabel, timeLabel } from "@/lib/rooms/rules";
import { googleCalendarUrl } from "@/lib/rooms/calendar";

interface Vars {
  name: string;
  room: string;
  day: string; // YYYY-MM-DD, Central
  start: string; // ISO
  end: string; // ISO
  minutes: number;
}

const when = (v: Vars) => `${dayLabel(v.day, "long")}, ${timeLabel(v.start)} – ${timeLabel(v.end)}`;
const ROOMS = url("/portal/rooms");
const VARS = (v: Vars) => ({ "first name": firstName(v.name), room: v.room, day: dayLabel(v.day), time: timeLabel(v.start), when: when(v) });

export const bookingConfirmedEmail = editable<Vars>(
  "booking-confirmed",
  {
    fields: {
      subject: "Booked: {room}, {day} at {time}",
      preheader: "{room} is yours {when}.",
      eyebrow: "Member portal · Rooms",
      heading: "{first name}, {room} is yours.",
      intro: "Plans changed? Cancel it in the portal so someone else can use the room.",
      button: "See your bookings",
      calendarLine: "{google calendar link} — or download it for any calendar from your bookings.",
      note: "The room is on the third floor. If someone's in it when your time starts, they should be on their way out.",
    },
    labels: { calendarLine: "Calendar line" },
    tokens: (v) => {
      const g = googleCalendarUrl({ id: "", roomName: v.room, start: v.start, end: v.end });
      return { ...VARS(v), "google calendar link": { html: link(g, "Add it to Google Calendar"), text: `Add it to Google Calendar (${g})` } };
    },
  },
  (t, v) =>
    eyebrow(t.eyebrow) +
    h1(t.heading) +
    details([
      ["Room", v.room],
      ["When", when(v)],
      ["Length", lengthLabel(v.minutes)],
    ]) +
    p(t.intro) +
    button(ROOMS, t.button) +
    p(t.calendarLine) +
    muted(t.note),
);

/** The morning-of reminder — one email listing their bookings today. Two versions: one booking, or several. */
type Today = { name: string; bookings: { room: string; start: string; end: string }[] };
const todayRows = (v: Today) => v.bookings.map((b) => [escapeHtml(b.room), `${timeLabel(b.start)} – ${timeLabel(b.end)}`] as [string, string]);
const todayBody = (t: Record<string, string>, v: Today) => eyebrow(t.eyebrow) + h1(t.heading) + details(todayRows(v)) + p(t.intro) + button(ROOMS, t.button) + muted(t.note);
const todayFields = {
  eyebrow: "Member portal · Rooms",
  intro: "Not going to make it? Cancel it so someone else can use the room. Running long? Add time while the room is free after it.",
  button: "See your bookings",
  note: "The rooms are on the third floor.",
};

const bookingTodayOneEmail = editable<Today>(
  "booking-today",
  {
    fields: { subject: "Today: {room} at {time}", preheader: "{room} is yours today, {time} – {end time}.", ...todayFields, heading: "{first name}, {room} is yours today." },
    tokens: (v) => ({ "first name": firstName(v.name), room: v.bookings[0]?.room ?? "", time: v.bookings[0] ? timeLabel(v.bookings[0].start) : "", "end time": v.bookings[0] ? timeLabel(v.bookings[0].end) : "" }),
  },
  todayBody,
);

const bookingTodayManyEmail = editable<Today>(
  "booking-today-several",
  {
    fields: { subject: "Today: {count} room bookings", preheader: "Your conference rooms today.", ...todayFields, heading: "{first name}, your rooms today." },
    tokens: (v) => ({ "first name": firstName(v.name), count: String(v.bookings.length) }),
  },
  todayBody,
);

export function bookingTodayEmail(v: Today): Email {
  return v.bookings.length === 1 ? bookingTodayOneEmail(v) : bookingTodayManyEmail(v);
}

export const bookingCanceledByStaffEmail = editable<Vars & { reason: string }>(
  "booking-canceled-by-staff",
  {
    fields: {
      subject: "Your booking of {room} was canceled",
      preheader: "The Geekdom team canceled your booking for {when}.",
      eyebrow: "Member portal · Rooms",
      heading: "{first name}, we had to cancel your booking.",
      noReason: "The Geekdom team needed the room. We're sorry for the change.",
      intro: "The time is free again, so you can book another time or another room.",
      button: "Book another time",
    },
    labels: { noReason: "When staff give no reason" },
    tokens: VARS,
  },
  (t, v) =>
    eyebrow(t.eyebrow) +
    h1(t.heading) +
    details([
      ["Room", v.room],
      ["When", when(v)],
    ]) +
    (v.reason ? p(escapeHtml(v.reason)) : p(t.noReason)) +
    p(t.intro) +
    button(ROOMS, t.button),
);
