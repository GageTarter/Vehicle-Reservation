/**
 * Feature 10 — Reservation Status Management
 * Spec: features/feature-10-reservation-status-management.md
 */
import { jest } from "@jest/globals";
import jwt from "jsonwebtoken";

const send = jest.fn(async (payload) => payload);

jest.unstable_mockModule("../app/services/mailer.js", () => ({
  send,
  sendEmail: jest.fn(async ({ to, subject, text }) => send({ to, subject, body: text })),
}));

const { default: request } = await import("supertest");
const { default: app } = await import("../server.js");
const db = (await import("../app/models/index.js")).default;
const authConfig = (await import("../app/config/auth.config.js")).default;
const { kitVehicleFields, syncTestDatabase } = await import("./helpers.js");
const { destinationFields } = await import("./catalogueFixtures.js");

let sequence = 0;

async function createUserWithSession(role, email) {
  sequence += 1;
  const user = await db.user.create({
    googleId: `google-sub-${role}-${sequence}`,
    email: email || `${role}-${sequence}@example.com`,
    fName: "Test",
    lName: "User",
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

async function createDriver() {
  sequence += 1;
  return db.driver.create({
    name: `Driver ${sequence}`,
    lastName: "Approved",
    driverID: `DRV-${sequence}`,
    licenseState: "OK",
    licenseExp: "2027-09-23",
    approvedDate: "2024-01-15",
    area: "Athletics",
    status: "Approved",
  });
}

async function createDestination() {
  sequence += 1;
  return db.destination.create(
    destinationFields({ stamp: String(sequence), name: `City ${sequence}` }),
  );
}

function tripBody(driverId, destinationId, overrides = {}) {
  return {
    driverId,
    destinationId,
    startAt: "2026-11-20T14:00:00.000Z",
    endAt: "2026-11-22T18:00:00.000Z",
    passengerCount: 4,
    ...overrides,
  };
}

describe("Feature 10 — Reservation Status Management", () => {
  beforeEach(async () => {
    sequence = 0;
    send.mockClear();
    await syncTestDatabase();
  });

  describe("US-10.1 — Email on status change", () => {
    it("Creating a request emails requested status", async () => {
      const { token } = await createUserWithSession("user", "jane@example.com");
      const driver = await createDriver();
      const destination = await createDestination();

      const response = await request(app)
        .post("/vehicles/reservations")
        .set("Authorization", `Bearer ${token}`)
        .send(tripBody(driver.id, destination.id));

      expect(response.status).toBe(201);
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0][0].to).toBe("jane@example.com");
      expect(send.mock.calls[0][0].subject).toBe("Reservation status updated");
      expect(send.mock.calls[0][0].body).toContain("requested");
    });

    it("Assigning a vehicle emails reserved status", async () => {
      const admin = await createUserWithSession("admin");
      const requestor = await createUserWithSession("user", "rider@example.com");
      const driver = await createDriver();
      const destination = await createDestination();
      const reservation = await db.reservation.create({
        ...tripBody(driver.id, destination.id),
        requestorUserId: requestor.user.id,
        status: "requested",
      });
      const vehicle = await db.vehicle.create(kitVehicleFields({ userId: admin.user.id, name: "Van A" }));
      send.mockClear();

      const response = await request(app)
        .put(`/vehicles/reservations/${reservation.id}/assignment`)
        .set("Authorization", `Bearer ${admin.token}`)
        .send({ vehicleId: vehicle.id });

      expect(response.status).toBe(200);
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          subject: "Reservation status updated",
          body: expect.stringContaining("reserved"),
        }),
      );
    });

    it("Marking awaiting vehicle emails that status", async () => {
      const admin = await createUserWithSession("admin");
      const requestor = await createUserWithSession("user");
      const driver = await createDriver();
      const destination = await createDestination();
      const reservation = await db.reservation.create({
        ...tripBody(driver.id, destination.id),
        requestorUserId: requestor.user.id,
        status: "requested",
      });
      send.mockClear();

      const response = await request(app)
        .put(`/vehicles/reservations/${reservation.id}/assignment`)
        .set("Authorization", `Bearer ${admin.token}`)
        .send({ vehicleId: null });

      expect(response.status).toBe(200);
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.stringContaining("awaiting_vehicle"),
        }),
      );
    });
  });

  describe("US-10.2 — Day-before pickup instructions", () => {
    it("Admin sends pre-trip notices the day before a reserved trip", async () => {
      const admin = await createUserWithSession("admin");
      const requestor = await createUserWithSession("user", "rider@example.com");
      const driver = await createDriver();
      const destination = await createDestination();
      const vehicle = await db.vehicle.create(kitVehicleFields({ userId: admin.user.id, name: "Van B" }));
      const reservation = await db.reservation.create({
        ...tripBody(driver.id, destination.id, {
          startAt: "2026-11-20T14:00:00.000Z",
          endAt: "2026-11-20T18:00:00.000Z",
        }),
        requestorUserId: requestor.user.id,
        status: "reserved",
        vehicleId: vehicle.id,
        preTripEmailSentAt: null,
      });
      send.mockClear();

      const response = await request(app)
        .post("/vehicles/reservations/pre-trip-notices")
        .set("Authorization", `Bearer ${admin.token}`)
        .send({ now: "2026-11-19T12:00:00.000Z" });

      expect(response.status).toBe(200);
      expect(response.body.sent).toBe(1);
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          to: "rider@example.com",
          subject: expect.stringContaining("Pickup and return instructions"),
        }),
      );
      await reservation.reload();
      expect(reservation.preTripEmailSentAt).not.toBeNull();
    });

    it("Pre-trip notice is not sent twice", async () => {
      const admin = await createUserWithSession("admin");
      const requestor = await createUserWithSession("user");
      const driver = await createDriver();
      const destination = await createDestination();
      await db.reservation.create({
        ...tripBody(driver.id, destination.id, {
          startAt: "2026-11-20T14:00:00.000Z",
          endAt: "2026-11-20T18:00:00.000Z",
        }),
        requestorUserId: requestor.user.id,
        status: "reserved",
        preTripEmailSentAt: new Date("2026-11-19T08:00:00.000Z"),
      });
      send.mockClear();

      const response = await request(app)
        .post("/vehicles/reservations/pre-trip-notices")
        .set("Authorization", `Bearer ${admin.token}`)
        .send({ now: "2026-11-19T12:00:00.000Z" });

      expect(response.status).toBe(200);
      expect(response.body.sent).toBe(0);
      expect(send).not.toHaveBeenCalled();
    });

    it("Requestor cannot send pre-trip notices", async () => {
      const requestor = await createUserWithSession("user");

      const response = await request(app)
        .post("/vehicles/reservations/pre-trip-notices")
        .set("Authorization", `Bearer ${requestor.token}`)
        .send({});

      expect(response.status).toBe(403);
    });
  });

  describe("US-10.4 — Admin chooses who gets pickup notices", () => {
    const NOW = "2026-11-19T12:00:00.000Z";

    async function dueTrip({
      email,
      name = "Van C",
      status = "reserved",
      startAt = "2026-11-20T14:00:00.000Z",
      endAt = "2026-11-20T18:00:00.000Z",
      sentAt = null,
    } = {}) {
      const admin = await createUserWithSession("admin");
      const requestor = await createUserWithSession("user", email);
      await requestor.user.update({ fName: "Riley", lName: `Rider${sequence}` });
      const driver = await createDriver();
      const destination = await createDestination();
      const vehicle = await db.vehicle.create(kitVehicleFields({ userId: admin.user.id, name, area_id: 1 }));
      const reservation = await db.reservation.create({
        ...tripBody(driver.id, destination.id, { startAt, endAt, partyName: "Debate team" }),
        requestorUserId: requestor.user.id,
        status,
        vehicleId: vehicle.id,
        preTripEmailSentAt: sentAt,
      });
      return { admin, requestor, vehicle, destination, reservation };
    }

    it("Preview lists each due trip with requestor, vehicle, destination and times", async () => {
      const trip = await dueTrip({ email: "riley@example.com" });
      await dueTrip({ startAt: "2026-11-22T14:00:00.000Z" });
      await dueTrip({ status: "requested" });
      await dueTrip({ sentAt: new Date("2026-11-19T08:00:00.000Z") });

      const response = await request(app)
        .get("/vehicles/reservations/pre-trip-notices")
        .query({ now: NOW })
        .set("Authorization", `Bearer ${trip.admin.token}`);

      expect(response.status).toBe(200);
      expect(response.body.notices).toHaveLength(1);
      expect(response.body.notices[0]).toMatchObject({
        reservationId: trip.reservation.id,
        requestorName: expect.stringContaining("Riley"),
        requestorEmail: "riley@example.com",
        partyName: "Debate team",
        vehicleName: "Van C",
        destinationName: trip.destination.name,
        startAt: "2026-11-20T14:00:00.000Z",
        endAt: "2026-11-20T18:00:00.000Z",
      });
      expect(response.body.tripDate).toBe("2026-11-20");
      expect(response.body.timeZone).toBe("America/Chicago");
      expect(response.body.windowStart).toBe("2026-11-20T06:00:00.000Z");
    });

    it("Late evening on campus still treats the next campus day as tomorrow", async () => {
      // 11:04 pm Dec 8 in Oklahoma is already Dec 9 in UTC.
      const tomorrow = await dueTrip({ startAt: "2026-12-09T20:00:00.000Z", endAt: "2026-12-09T23:00:00.000Z" });
      await dueTrip({ startAt: "2026-12-10T20:00:00.000Z", endAt: "2026-12-10T23:00:00.000Z" });

      const response = await request(app)
        .get("/vehicles/reservations/pre-trip-notices")
        .query({ now: "2026-12-09T05:04:00.000Z" })
        .set("Authorization", `Bearer ${tomorrow.admin.token}`);

      expect(response.status).toBe(200);
      expect(response.body.tripDate).toBe("2026-12-09");
      expect(response.body.notices.map((notice) => notice.reservationId)).toEqual([tomorrow.reservation.id]);
    });

    it("Sends only the trips the admin selected and says who received them", async () => {
      const chosen = await dueTrip({ email: "chosen@example.com", name: "Van D" });
      const other = await dueTrip({ email: "other@example.com" });
      send.mockClear();

      const response = await request(app)
        .post("/vehicles/reservations/pre-trip-notices")
        .set("Authorization", `Bearer ${chosen.admin.token}`)
        .send({ now: NOW, reservationIds: [chosen.reservation.id] });

      expect(response.status).toBe(200);
      expect(response.body.sent).toBe(1);
      expect(response.body.notices).toEqual([
        expect.objectContaining({
          reservationId: chosen.reservation.id,
          to: "chosen@example.com",
          requestorName: expect.stringContaining("Riley"),
          vehicleName: "Van D",
          destinationName: chosen.destination.name,
        }),
      ]);
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0][0].to).toBe("chosen@example.com");
      await other.reservation.reload();
      expect(other.reservation.preTripEmailSentAt).toBeNull();
    });

    it("Email names the vehicle, destination, times, area instructions and contact, and is recorded", async () => {
      const trip = await dueTrip({ email: "riley@example.com", name: "Van E" });
      await db.areaInstruction.create({
        area_id: 1,
        pickup_instructions: "Keys are at the Athletics front desk.",
        return_instructions: "Park in lot B and refuel.",
        contact_information: "Athletics office, 405-555-0100",
      });
      send.mockClear();

      await request(app)
        .post("/vehicles/reservations/pre-trip-notices")
        .set("Authorization", `Bearer ${trip.admin.token}`)
        .send({ now: NOW, reservationIds: [trip.reservation.id] });

      const body = send.mock.calls[0][0].body;
      expect(body).toContain("Van E");
      expect(body).toContain(trip.destination.name);
      expect(body).toContain("Debate team");
      expect(body).toContain("2026-11-20T14:00:00.000Z");
      expect(body).toContain("Keys are at the Athletics front desk.");
      expect(body).toContain("Park in lot B and refuel.");
      expect(body).toContain("Athletics office, 405-555-0100");

      const history = await db.emailNotification.findAll({ where: { reservation_id: trip.reservation.id } });
      expect(history.map((row) => row.notification_type)).toContain("Pickup and Return Instructions");
    });

    it("A selected trip that is not due is skipped with a reason", async () => {
      const trip = await dueTrip({ startAt: "2026-11-25T14:00:00.000Z" });
      send.mockClear();

      const response = await request(app)
        .post("/vehicles/reservations/pre-trip-notices")
        .set("Authorization", `Bearer ${trip.admin.token}`)
        .send({ now: NOW, reservationIds: [trip.reservation.id] });

      expect(response.status).toBe(200);
      expect(response.body.sent).toBe(0);
      expect(response.body.skipped).toEqual([{ reservationId: trip.reservation.id, reason: "not_due" }]);
      expect(send).not.toHaveBeenCalled();
    });

    it("Rejects a reservationIds value that is not a list of ids", async () => {
      const admin = await createUserWithSession("admin");

      for (const reservationIds of ["5", [0], ["abc"], [1.5]]) {
        const response = await request(app)
          .post("/vehicles/reservations/pre-trip-notices")
          .set("Authorization", `Bearer ${admin.token}`)
          .send({ reservationIds });

        expect(response.status).toBe(400);
      }
    });

    it("Requestor cannot preview pickup notices", async () => {
      const requestor = await createUserWithSession("user");

      const response = await request(app)
        .get("/vehicles/reservations/pre-trip-notices")
        .set("Authorization", `Bearer ${requestor.token}`);

      expect(response.status).toBe(403);
    });
  });

  describe("US-10.3 — Do not email when status is unchanged", () => {
    it("Re-assigning the same reserved vehicle does not send a second status email", async () => {
      const admin = await createUserWithSession("admin");
      const requestor = await createUserWithSession("user");
      const driver = await createDriver();
      const destination = await createDestination();
      const vehicle = await db.vehicle.create(kitVehicleFields({ userId: admin.user.id, name: "Van 7" }));
      const reservation = await db.reservation.create({
        ...tripBody(driver.id, destination.id),
        requestorUserId: requestor.user.id,
        status: "reserved",
        vehicleId: vehicle.id,
      });
      send.mockClear();

      const response = await request(app)
        .put(`/vehicles/reservations/${reservation.id}/assignment`)
        .set("Authorization", `Bearer ${admin.token}`)
        .send({ vehicleId: vehicle.id });

      expect(response.status).toBe(200);
      expect(response.body.status).toBe("reserved");
      expect(send).not.toHaveBeenCalled();
    });
  });
});
