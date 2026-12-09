/**
 * Feature 8 — Cancel reservations, and admins edit trips until checkout
 * Spec: features/feature-8-vehicle-reservation-requests.md (US-8.5, US-8.6)
 */
import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../server.js";
import db from "../app/models/index.js";
import authConfig from "../app/config/auth.config.js";
import { kitVehicleFields, syncTestDatabase } from "./helpers.js";
import { destinationFields } from "./catalogueFixtures.js";

let sequence = 0;

async function signIn(role) {
  sequence += 1;
  const user = await db.user.create({
    googleId: `google-sub-${role}-${sequence}`,
    email: `${role}-${sequence}@example.com`,
    fName: "Test",
    lName: `User${sequence}`,
    role,
  });
  const token = jwt.sign({ id: user.id }, authConfig.secret, { expiresIn: 86400 });
  await db.session.create({
    token,
    email: user.email,
    expirationDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
    userId: user.id,
  });
  return { user, token };
}

async function tripFor(owner, overrides = {}) {
  sequence += 1;
  const driver = await db.driver.create({
    name: `Driver ${sequence}`,
    lastName: "Approved",
    driverID: `DRV-${sequence}`,
    licenseState: "OK",
    licenseExp: "2027-09-23",
    approvedDate: "2024-01-15",
    area: "Athletics",
    status: "Approved",
  });
  const destination = await db.destination.create(
    destinationFields({ stamp: String(sequence), name: `City ${sequence}` }),
  );
  return db.reservation.create({
    requestorUserId: owner.user.id,
    driverId: driver.id,
    destinationId: destination.id,
    startAt: new Date("2026-12-20T15:00:00.000Z"),
    endAt: new Date("2026-12-20T20:00:00.000Z"),
    passengerCount: 3,
    status: "requested",
    ...overrides,
  });
}

function editBody(trip, overrides = {}) {
  return {
    driverId: trip.driverId,
    destinationId: trip.destinationId,
    startAt: trip.startAt.toISOString(),
    endAt: trip.endAt.toISOString(),
    passengerCount: trip.passengerCount,
    ...overrides,
  };
}

function cancel(token, id) {
  return request(app).post(`/vehicles/reservations/${id}/cancel`).set("Authorization", `Bearer ${token}`);
}

function edit(token, id, body) {
  return request(app).put(`/vehicles/reservations/${id}`).set("Authorization", `Bearer ${token}`).send(body);
}

describe("Feature 8 — Cancel and edit reservations", () => {
  beforeEach(async () => {
    sequence = 0;
    await syncTestDatabase();
  });

  describe("US-8.5 — Cancel a reservation", () => {
    it("Requestor cancels their own requested trip", async () => {
      const owner = await signIn("user");
      const trip = await tripFor(owner);

      const response = await cancel(owner.token, trip.id);

      expect(response.status).toBe(200);
      expect(response.body.status).toBe("Cancelled");
      await trip.reload();
      expect(trip.status).toBe("Cancelled");
    });

    it("Cancelling a reserved trip frees its vehicle for the same time", async () => {
      const admin = await signIn("admin");
      const owner = await signIn("user");
      const vehicle = await db.vehicle.create(kitVehicleFields({ userId: admin.user.id, name: "Van F" }));
      const reserved = await tripFor(owner, { status: "reserved", vehicleId: vehicle.id });
      const waiting = await tripFor(owner);

      expect((await cancel(owner.token, reserved.id)).status).toBe(200);
      const assign = await request(app)
        .put(`/vehicles/reservations/${waiting.id}/assignment`)
        .set("Authorization", `Bearer ${admin.token}`)
        .send({ vehicleId: vehicle.id });

      expect(assign.status).toBe(200);
      expect(assign.body.status).toBe("reserved");
    });

    it("Requestor cannot cancel someone else's trip", async () => {
      const owner = await signIn("user");
      const stranger = await signIn("user");
      const trip = await tripFor(owner);

      const response = await cancel(stranger.token, trip.id);

      expect(response.status).toBe(404);
      await trip.reload();
      expect(trip.status).toBe("requested");
    });

    it("Admin cancels any requestor's trip", async () => {
      const admin = await signIn("admin");
      const owner = await signIn("user");
      const trip = await tripFor(owner, { status: "awaiting_vehicle" });

      const response = await cancel(admin.token, trip.id);

      expect(response.status).toBe(200);
      expect(response.body.status).toBe("Cancelled");
    });

    it.each(["Checked Out", "Returned", "Cancelled"])("A %s trip cannot be cancelled", async (status) => {
      const admin = await signIn("admin");
      const owner = await signIn("user");
      const trip = await tripFor(owner, { status });

      const response = await cancel(admin.token, trip.id);

      expect(response.status).toBe(400);
      expect(response.body.message).toBe("Only trips that have not been checked out can be cancelled.");
    });

    it("A cancelled trip gets no pickup notice and leaves the calendar", async () => {
      const admin = await signIn("admin");
      const owner = await signIn("user");
      const vehicle = await db.vehicle.create(kitVehicleFields({ userId: admin.user.id }));
      const trip = await tripFor(owner, { status: "reserved", vehicleId: vehicle.id });
      await cancel(owner.token, trip.id);

      const notices = await request(app)
        .get("/vehicles/reservations/pre-trip-notices")
        .query({ now: "2026-12-19T15:00:00.000Z" })
        .set("Authorization", `Bearer ${admin.token}`);
      const calendar = await request(app)
        .get("/vehicles/reservations/calendar")
        .query({ weekStart: "2026-12-14" })
        .set("Authorization", `Bearer ${admin.token}`);

      expect(notices.body.notices).toEqual([]);
      expect(calendar.body.map((row) => row.id)).not.toContain(trip.id);
    });
  });

  describe("US-8.6 — Admins edit trips until checkout", () => {
    it("Admin edits a reserved trip and it keeps its vehicle when the vehicle is still free", async () => {
      const admin = await signIn("admin");
      const owner = await signIn("user");
      const vehicle = await db.vehicle.create(kitVehicleFields({ userId: admin.user.id, name: "Van G" }));
      const trip = await tripFor(owner, { status: "reserved", vehicleId: vehicle.id });

      const response = await edit(admin.token, trip.id, editBody(trip, { passengerCount: 5 }));

      expect(response.status).toBe(200);
      expect(response.body.passengerCount).toBe(5);
      expect(response.body.status).toBe("reserved");
      expect(response.body.vehicleId).toBe(vehicle.id);
      expect(response.body.vehicleReleased).toBeNull();
    });

    it("New dates that clash with another booking release the vehicle and return the trip to Requested", async () => {
      const admin = await signIn("admin");
      const owner = await signIn("user");
      const vehicle = await db.vehicle.create(kitVehicleFields({ userId: admin.user.id, name: "Van H" }));
      const trip = await tripFor(owner, { status: "reserved", vehicleId: vehicle.id });
      await tripFor(owner, {
        status: "reserved",
        vehicleId: vehicle.id,
        startAt: new Date("2026-12-22T15:00:00.000Z"),
        endAt: new Date("2026-12-22T20:00:00.000Z"),
      });

      const response = await edit(
        admin.token,
        trip.id,
        editBody(trip, { startAt: "2026-12-22T16:00:00.000Z", endAt: "2026-12-22T18:00:00.000Z" }),
      );

      expect(response.status).toBe(200);
      expect(response.body.status).toBe("requested");
      expect(response.body.vehicleId).toBeNull();
      expect(response.body.vehicleReleased).toBe("Van H");
    });

    it("Admin edits another requestor's requested trip", async () => {
      const admin = await signIn("admin");
      const owner = await signIn("user");
      const trip = await tripFor(owner);

      const response = await edit(admin.token, trip.id, editBody(trip, { partyName: "Choir" }));

      expect(response.status).toBe(200);
      expect(response.body.partyName).toBe("Choir");
    });

    it("Admin cannot edit a checked-out trip", async () => {
      const admin = await signIn("admin");
      const owner = await signIn("user");
      const trip = await tripFor(owner, { status: "Checked Out" });

      const response = await edit(admin.token, trip.id, editBody(trip));

      expect(response.status).toBe(400);
      expect(response.body.message).toBe("Trips cannot be edited after checkout or cancellation.");
    });

    it("Requestor still cannot edit their reserved trip", async () => {
      const owner = await signIn("user");
      const trip = await tripFor(owner, { status: "reserved" });

      const response = await edit(owner.token, trip.id, editBody(trip));

      expect(response.status).toBe(400);
      expect(response.body.message).toBe("Only requested reservations can be updated.");
    });
  });
});
