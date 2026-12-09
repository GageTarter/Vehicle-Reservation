/**
 * Feature 10 / 16 — "tomorrow" for pickup notices is the next calendar day on campus (Oklahoma).
 */
import { campusDate, campusTomorrow } from "../app/config/campusTime.js";

const ZONE = "America/Chicago";

describe("Campus time — tomorrow for pickup notices", () => {
  it("late evening on campus is still today, even when UTC has rolled over", () => {
    // 11:04 pm Tuesday Dec 8 in Oklahoma = 05:04 Wednesday Dec 9 in UTC.
    const window = campusTomorrow("2026-12-09T05:04:00.000Z", ZONE);

    expect(window.date).toBe("2026-12-09");
    expect(window.start.toISOString()).toBe("2026-12-09T06:00:00.000Z");
    expect(window.end.toISOString()).toBe("2026-12-10T06:00:00.000Z");
  });

  it("morning on campus picks the next day", () => {
    const window = campusTomorrow("2026-11-19T12:00:00.000Z", ZONE);

    expect(window.date).toBe("2026-11-20");
    expect(window.start.toISOString()).toBe("2026-11-20T06:00:00.000Z");
  });

  it("handles the spring daylight-saving change (23-hour day)", () => {
    const window = campusTomorrow("2026-03-07T18:00:00.000Z", ZONE);

    expect(window.date).toBe("2026-03-08");
    expect(window.start.toISOString()).toBe("2026-03-08T06:00:00.000Z");
    expect(window.end.toISOString()).toBe("2026-03-09T05:00:00.000Z");
  });

  it("handles the autumn daylight-saving change (25-hour day)", () => {
    const window = campusTomorrow("2026-10-31T18:00:00.000Z", ZONE);

    expect(window.date).toBe("2026-11-01");
    expect(window.start.toISOString()).toBe("2026-11-01T05:00:00.000Z");
    expect(window.end.toISOString()).toBe("2026-11-02T06:00:00.000Z");
  });

  it("gives the campus calendar date of an instant", () => {
    expect(campusDate("2026-12-09T05:04:00.000Z", ZONE)).toBe("2026-12-08");
    expect(campusDate("2026-12-09T18:00:00.000Z", ZONE)).toBe("2026-12-09");
  });

  it("uses America/Chicago when no zone is configured", () => {
    const saved = process.env.APP_TIMEZONE;
    delete process.env.APP_TIMEZONE;

    expect(campusTomorrow("2026-12-09T05:04:00.000Z").date).toBe("2026-12-09");

    if (saved !== undefined) {
      process.env.APP_TIMEZONE = saved;
    }
  });
});
