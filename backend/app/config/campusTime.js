/**
 * Calendar days on campus. Oklahoma Christian is in Central time, so "tomorrow" for
 * pickup notices is the next Central-time day, not the next UTC day. Override with APP_TIMEZONE.
 */
const DEFAULT_ZONE = "America/Chicago";

function zone(timeZone) {
  return timeZone || process.env.APP_TIMEZONE || DEFAULT_ZONE;
}

function parts(instant, timeZone) {
  const values = {};
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  for (const { type, value } of formatter.formatToParts(instant)) {
    values[type] = Number(value);
  }
  return values;
}

/** How far the zone's wall clock is ahead of UTC at `instant`, in milliseconds. */
function offsetAt(instant, timeZone) {
  const p = parts(instant, timeZone);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wallAsUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The UTC instant of midnight starting the given calendar day in the zone. */
function midnight(year, monthIndex, day, timeZone) {
  const wall = Date.UTC(year, monthIndex, day);
  const guess = new Date(wall - offsetAt(new Date(wall), timeZone));
  return new Date(wall - offsetAt(guess, timeZone));
}

/** The campus calendar date (YYYY-MM-DD) of an instant. */
export function campusDate(nowInput = new Date(), timeZone) {
  const p = parts(new Date(nowInput), zone(timeZone));
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Tomorrow on campus: its date, and the UTC instants where it starts and ends. */
export function campusTomorrow(nowInput = new Date(), timeZone) {
  const tz = zone(timeZone);
  const today = parts(new Date(nowInput), tz);
  const start = midnight(today.year, today.month - 1, today.day + 1, tz);
  const end = midnight(today.year, today.month - 1, today.day + 2, tz);
  return { date: campusDate(start, tz), start, end, timeZone: tz };
}
