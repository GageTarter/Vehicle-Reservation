/**
 * Feature 8 — Cancel reservations, and admins edit trips until checkout
 * Spec: features/feature-8-vehicle-reservation-requests.md (US-8.5, US-8.6)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { flushPromises } from "@vue/test-utils";
import Requests from "../src/views/Requests.vue";
import Utils from "../src/config/utils.js";
import reservationServices from "../src/services/reservationServices.js";
import { mountWithPlugins } from "./testUtils.js";

vi.mock("../src/services/reservationServices.js", () => ({
  default: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    cancel: vi.fn(),
    assign: vi.fn(),
    listDrivers: vi.fn(),
    listDestinations: vi.fn(),
  },
}));

vi.mock("../src/services/vehicleServices.js", () => ({
  default: { getAll: vi.fn(async () => ({ data: [] })) },
}));

vi.mock("../src/services/checkoutServices.js", () => ({
  default: { getCheckoutReturn: vi.fn(async () => ({ data: {} })) },
}));

const requestor = { userId: 1, email: "manzi@example.com", fName: "Manzi", role: "user", token: "t" };
const admin = { userId: 9, email: "admin@example.com", fName: "Ada", role: "admin", token: "t" };

function trip(overrides = {}) {
  return {
    id: 6,
    requestorUserId: 1,
    partyName: "Manzi",
    driverId: 4,
    destinationId: 2,
    startAt: "2026-12-20T15:00:00.000Z",
    endAt: "2026-12-20T20:00:00.000Z",
    passengerCount: 2,
    status: "requested",
    vehicleId: null,
    ...overrides,
  };
}

function control(label) {
  return [...document.body.querySelectorAll("button")].find(
    (item) => item.getAttribute("aria-label") === label || item.textContent.trim() === label,
  );
}

async function showTrips(user, rows) {
  document.body.innerHTML = "";
  Utils.setStore("user", user);
  reservationServices.list.mockResolvedValue({ data: rows });
  const { wrapper } = await mountWithPlugins(Requests, { attachTo: document.body });
  await flushPromises();
  return wrapper;
}

describe("Feature 8 — Cancel and edit reservations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    reservationServices.listDrivers.mockResolvedValue({ data: [{ id: 4, name: "John Doe" }] });
    reservationServices.listDestinations.mockResolvedValue({ data: [{ id: 2, name: "Prince Engineering Center" }] });
  });

  describe("US-8.5 — Cancel a reservation", () => {
    it.each(["requested", "awaiting_vehicle", "reserved"])("a requestor can cancel their %s trip", async (status) => {
      const wrapper = await showTrips(requestor, [trip({ status })]);

      expect(control("Cancel reservation")).toBeDefined();
      wrapper.unmount();
    });

    it.each(["Checked Out", "Returned", "Cancelled"])("a %s trip offers no cancel", async (status) => {
      const wrapper = await showTrips(admin, [trip({ status })]);

      expect(control("Cancel reservation")).toBeUndefined();
      wrapper.unmount();
    });

    it("asks for confirmation, then cancels and shows the trip as Cancelled", async () => {
      const wrapper = await showTrips(requestor, [trip({ status: "reserved", vehicleName: "2026 Mercedes Benz" })]);
      reservationServices.cancel.mockResolvedValue({ data: trip({ status: "Cancelled" }) });

      control("Cancel reservation").click();
      await flushPromises();
      expect(document.body.textContent).toContain("Cancel reservation 6?");
      expect(document.body.textContent).toContain("2026 Mercedes Benz will be free for other trips.");

      control("Cancel trip").click();
      await flushPromises();

      expect(reservationServices.cancel).toHaveBeenCalledWith(6);
      expect(document.body.textContent).toContain("Cancelled");
      expect(control("Cancel reservation")).toBeUndefined();
      wrapper.unmount();
    });

    it("keeps the trip when the person backs out", async () => {
      const wrapper = await showTrips(requestor, [trip()]);

      control("Cancel reservation").click();
      await flushPromises();
      control("Keep trip").click();
      await flushPromises();

      expect(reservationServices.cancel).not.toHaveBeenCalled();
      wrapper.unmount();
    });
  });

  describe("US-8.6 — Admins edit trips until checkout", () => {
    it("a requestor cannot edit their reserved trip", async () => {
      const wrapper = await showTrips(requestor, [trip({ status: "reserved" })]);

      expect(control("Edit request")).toBeUndefined();
      wrapper.unmount();
    });

    it.each(["requested", "awaiting_vehicle", "reserved"])("an admin can edit a %s trip", async (status) => {
      const wrapper = await showTrips(admin, [trip({ status })]);

      expect(control("Edit request")).toBeDefined();
      wrapper.unmount();
    });

    it("an admin cannot edit a checked-out trip", async () => {
      const wrapper = await showTrips(admin, [trip({ status: "Checked Out" })]);

      expect(control("Edit request")).toBeUndefined();
      wrapper.unmount();
    });

    it("explains when new times released the vehicle", async () => {
      const wrapper = await showTrips(admin, [trip({ status: "reserved", vehicleId: 3, vehicleName: "Van H" })]);
      reservationServices.update.mockResolvedValue({
        data: { ...trip({ status: "requested" }), vehicleReleased: "Van H" },
      });

      control("Edit request").click();
      await flushPromises();
      control("Save").click();
      await flushPromises();

      expect(reservationServices.update).toHaveBeenCalledWith(6, expect.any(Object));
      expect(document.body.textContent).toContain(
        "Van H is already booked at the new time, so it was released. The trip is back to Requested.",
      );
      wrapper.unmount();
    });
  });
});
