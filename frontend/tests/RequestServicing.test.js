/**
 * Feature 9 — Vehicle Assignment and Availability
 * Spec: features/feature-9-vehicle-assignment-and-availability.md
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { flushPromises } from "@vue/test-utils";
import RequestServicing from "../src/views/RequestServicing.vue";
import Utils from "../src/config/utils.js";
import reservationServices from "../src/services/reservationServices.js";
import vehicleServices from "../src/services/vehicleServices.js";
import { mountWithPlugins } from "./testUtils.js";

vi.mock("../src/services/reservationServices.js", () => ({
  default: {
    list: vi.fn(),
    assign: vi.fn(),
    sendPreTripNotices: vi.fn(),
    previewPreTripNotices: vi.fn(),
  },
}));

vi.mock("../src/services/vehicleServices.js", () => ({
  default: {
    getAll: vi.fn(),
  },
}));

describe("Feature 9 — Vehicle Assignment and Availability", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    Utils.setStore("user", {
      userId: 1,
      email: "admin@example.com",
      fName: "Ada",
      lName: "Admin",
      role: "admin",
      token: "session-token",
    });
    vehicleServices.getAll.mockResolvedValue({ data: [] });
  });

  describe("US-9.4 — Need-vehicle queue", () => {
    it("Need Vehicle view empty state", async () => {
      reservationServices.list.mockResolvedValue({ data: [] });
      const { wrapper } = await mountWithPlugins(RequestServicing, { attachTo: document.body });
      await flushPromises();

      expect(document.body.textContent).toContain("No requests need a vehicle.");
      expect(reservationServices.list).toHaveBeenCalledWith({ status: "awaiting_vehicle" });
      wrapper.unmount();
    });
  });

  describe("Feature 10 — Admin chooses who gets pickup notices", () => {
    const riley = {
      reservationId: 7,
      requestorName: "Riley Rider",
      requestorEmail: "riley@example.com",
      partyName: "Debate team",
      vehicleName: "Van C",
      destinationName: "Tulsa",
      startAt: "2026-11-20T14:00:00.000Z",
      endAt: "2026-11-20T18:00:00.000Z",
      problem: null,
    };
    const sam = { ...riley, reservationId: 8, requestorName: "Sam Lee", requestorEmail: "sam@example.com", vehicleName: "Van D" };
    const noEmail = { ...riley, reservationId: 9, requestorName: "Pat Doe", requestorEmail: null, problem: "No email on file" };

    function bodyText() {
      return document.body.textContent;
    }

    function buttonNamed(label) {
      return [...document.body.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(label));
    }

    function checkboxFor(id) {
      return document.body.querySelector(`[data-reservation-id="${id}"] input[type="checkbox"]`);
    }

    async function openDialog(notices, window = {}) {
      document.body.innerHTML = "";
      reservationServices.list.mockResolvedValue({ data: [] });
      reservationServices.previewPreTripNotices.mockResolvedValue({
        data: {
          tripDate: "2026-11-20",
          timeZone: "America/Chicago",
          windowStart: "2026-11-20T06:00:00.000Z",
          windowEnd: "2026-11-21T06:00:00.000Z",
          notices,
          ...window,
        },
      });
      const { wrapper } = await mountWithPlugins(RequestServicing, { attachTo: document.body });
      await flushPromises();
      buttonNamed("Send pickup notices").click();
      await flushPromises();
      return wrapper;
    }

    async function sendSelected(result) {
      reservationServices.sendPreTripNotices.mockResolvedValue({ data: result });
      buttonNamed("Send to").click();
      await flushPromises();
    }

    it("lists each due trip with requestor, email, vehicle and destination", async () => {
      const wrapper = await openDialog([riley]);

      expect(reservationServices.previewPreTripNotices).toHaveBeenCalledTimes(1);
      expect(bodyText()).toContain("Riley Rider");
      expect(bodyText()).toContain("riley@example.com");
      expect(bodyText()).toContain("Van C");
      expect(bodyText()).toContain("Tulsa");
      expect(bodyText()).toContain("Debate team");
      expect(reservationServices.sendPreTripNotices).not.toHaveBeenCalled();
      wrapper.unmount();
    });

    it("names tomorrow by the campus date, not the UTC date", async () => {
      const wrapper = await openDialog([], {
        tripDate: "2026-12-09",
        windowStart: "2026-12-09T06:00:00.000Z",
        windowEnd: "2026-12-10T06:00:00.000Z",
      });

      expect(bodyText()).toContain("Wednesday, December 9");
      expect(bodyText()).not.toContain("UTC");
      wrapper.unmount();
    });

    it("explains when no trip is due and does not allow sending", async () => {
      const wrapper = await openDialog([]);

      expect(bodyText()).toContain("No reserved trips start tomorrow");
      expect(buttonNamed("Send to")).toBeUndefined();
      wrapper.unmount();
    });

    it("sends only the trips the admin left selected", async () => {
      const wrapper = await openDialog([riley, sam]);
      checkboxFor(8).click();
      await flushPromises();

      await sendSelected({ sent: 1, notices: [{ ...riley, to: riley.requestorEmail }], skipped: [] });

      expect(reservationServices.sendPreTripNotices).toHaveBeenCalledWith({ reservationIds: [7] });
      wrapper.unmount();
    });

    it("names the person, email and vehicle when one notice is sent", async () => {
      const wrapper = await openDialog([riley]);

      await sendSelected({ sent: 1, notices: [{ ...riley, to: riley.requestorEmail }], skipped: [] });

      expect(bodyText()).toContain("Pickup notice sent to Riley Rider (riley@example.com) for Van C.");
      wrapper.unmount();
    });

    it("names every recipient when several notices are sent", async () => {
      const wrapper = await openDialog([riley, sam]);

      await sendSelected({
        sent: 2,
        notices: [{ ...riley, to: riley.requestorEmail }, { ...sam, to: sam.requestorEmail }],
        skipped: [],
      });

      expect(reservationServices.sendPreTripNotices).toHaveBeenCalledWith({ reservationIds: [7, 8] });
      expect(bodyText()).toContain("Sent 2 pickup notices: Riley Rider (Van C), Sam Lee (Van D).");
      wrapper.unmount();
    });

    it("shows why a trip cannot be sent and leaves it out", async () => {
      const wrapper = await openDialog([riley, noEmail]);

      expect(bodyText()).toContain("No email on file");
      expect(checkboxFor(9).disabled).toBe(true);

      await sendSelected({ sent: 1, notices: [{ ...riley, to: riley.requestorEmail }], skipped: [] });

      expect(reservationServices.sendPreTripNotices).toHaveBeenCalledWith({ reservationIds: [7] });
      wrapper.unmount();
    });

    it("reports a selected trip the server skipped", async () => {
      const wrapper = await openDialog([riley, sam]);

      await sendSelected({
        sent: 1,
        notices: [{ ...riley, to: riley.requestorEmail }],
        skipped: [{ reservationId: 8, reason: "already_sent" }],
      });

      expect(bodyText()).toContain("Pickup notice sent to Riley Rider (riley@example.com) for Van C.");
      expect(bodyText()).toContain("Not sent: Sam Lee (already sent).");
      wrapper.unmount();
    });
  });
});
