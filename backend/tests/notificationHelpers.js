import request from "supertest";
import jwt from "jsonwebtoken";
import db from "../app/models/index.js";
import authConfig from "../app/config/auth.config.js";
import { setMailTransport, resetMailTransport } from "../app/services/mailer.js";
import { kitVehicleFields } from "./helpers.js";
import { approvedDriverFields, destinationFields } from "./catalogueFixtures.js";

export const sentMail = [];

export function useCapturingMailer() {
  sentMail.length = 0;
  setMailTransport(async (message) => {
    sentMail.push(message);
  });
}

export function useFailingMailer() {
  sentMail.length = 0;
  setMailTransport(async () => {
    throw new Error("Email provider rejected the message.");
  });
}

export function restoreMailer() {
  sentMail.length = 0;
  resetMailTransport();
}

export function authHeader(token) {
  return { Authorization: `Bearer ${token}` };
}

export async function sessionTokenFor(user) {
  const token = jwt.sign({ id: user.id }, authConfig.secret, { expiresIn: 86400 });

  await db.session.create({
    token,
    email: user.email || "session@example.com",
    userId: user.id,
    expirationDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });

  return token;
}

export async function createUser(overrides = {}) {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const role = overrides.role || "requestor";

  return db.user.create({
    googleId: `google-sub-${suffix}`,
    email: `user-${suffix}@example.com`,
    fName: "Test",
    lName: "User",
    role,
    area_id: ["area_admin", "maintenance"].includes(role) ? 1 : null,
    ...overrides,
  });
}

export async function createArea(overrides = {}) {
  return db.area.create({
    name: `Area ${Date.now()}`,
    ...overrides,
  });
}

export async function createVehicle(overrides = {}) {
  let userId = overrides.userId;

  if (userId == null) {
    const owner = await createUser({ role: "admin", area_id: null });
    userId = owner.id;
  }

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  return db.vehicle.create(
    kitVehicleFields({
      name: `Van ${suffix}`,
      vin: `1HGCM82633A${String(suffix).replace(/\D/g, "").slice(-6).padStart(6, "0")}`,
      licensePlateNo: `T${String(suffix).replace(/\D/g, "").slice(-6)}`,
      ...overrides,
      userId,
    })
  );
}

export async function createReservation(overrides = {}) {
  const {
    user_id,
    vehicle_id,
    start_datetime,
    end_datetime,
    destination,
    driverId: driverIdOverride,
    destinationId: destinationIdOverride,
    ...rest
  } = overrides;

  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const driverId =
    driverIdOverride ?? (await db.driver.create(approvedDriverFields({ stamp }))).id;
  const destinationId =
    destinationIdOverride ??
    (
      await db.destination.create(
        destinationFields({ stamp, name: destination || "Athletics event" }),
      )
    ).id;

  return db.reservation.create({
    status: "Assigned",
    startAt: start_datetime ? new Date(start_datetime) : new Date("2026-11-08T15:00:00.000Z"),
    endAt: end_datetime ? new Date(end_datetime) : new Date("2026-11-08T18:00:00.000Z"),
    passengerCount: 2,
    driverId,
    destinationId,
    requestorUserId: user_id,
    vehicleId: vehicle_id ?? null,
    ...rest,
  });
}

export async function createInstructions(overrides = {}) {
  return db.areaInstruction.create({
    pickup_instructions: "Pick up the vehicle from the Athletics parking area.",
    return_instructions: "Return the vehicle to the designated parking space.",
    contact_information: "Contact the Athletics office for assistance.",
    ...overrides,
  });
}

export function patchStatus(app, token, reservationId, status) {
  return request(app)
    .patch(`/vehicleapi/reservations/${reservationId}/status`)
    .set(authHeader(token))
    .send({ status });
}

export function getNotifications(app, token, reservationId) {
  return request(app)
    .get(`/vehicleapi/reservations/${reservationId}/notifications`)
    .set(authHeader(token));
}

export function getInstructions(app, token, areaId) {
  return request(app)
    .get(`/vehicleapi/areas/${areaId}/instructions`)
    .set(authHeader(token));
}

export function putInstructions(app, token, areaId, payload) {
  return request(app)
    .put(`/vehicleapi/areas/${areaId}/instructions`)
    .set(authHeader(token))
    .send(payload);
}

export function runDayBefore(app, token, now) {
  return request(app)
    .post("/vehicleapi/notifications/day-before")
    .set(authHeader(token))
    .send({ now });
}
