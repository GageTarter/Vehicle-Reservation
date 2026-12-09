import { Op } from "sequelize";
import db from "../models/index.js";
import { CANCELLED } from "./notificationService.js";

/** Statuses a trip has before checkout. Edits and cancellation are allowed only here. */
export const OPEN_STATUSES = ["requested", "awaiting_vehicle", "reserved", "Assigned"];

const HOLDS_VEHICLE = ["reserved", "Assigned"];

export function isAdmin(user) {
  return user?.role === "admin";
}

/** Returns an error ({ status, message }) when `user` may not edit `row`, otherwise null. */
export function editRefusal(user, row) {
  if (isAdmin(user)) {
    return OPEN_STATUSES.includes(row.status)
      ? null
      : { status: 400, message: "Trips cannot be edited after checkout or cancellation." };
  }

  if (row.requestorUserId !== user?.id) {
    return { status: 404, message: `Reservation with id=${row.id} not found.` };
  }

  return row.status === "requested"
    ? null
    : { status: 400, message: "Only requested reservations can be updated." };
}

/** Returns an error ({ status, message }) when `user` may not cancel `row`, otherwise null. */
export function cancelRefusal(user, row) {
  if (!isAdmin(user) && row.requestorUserId !== user?.id) {
    return { status: 404, message: `Reservation with id=${row.id} not found.` };
  }

  return OPEN_STATUSES.includes(row.status)
    ? null
    : { status: 400, message: "Only trips that have not been checked out can be cancelled." };
}

/**
 * When an edit moves a trip that holds a vehicle onto times the vehicle is already booked,
 * returns the vehicle (to release); otherwise null.
 */
export async function vehicleToRelease(row, { startAt, endAt }) {
  if (!row.vehicleId || !HOLDS_VEHICLE.includes(row.status)) {
    return null;
  }

  const clash = await db.reservation.findOne({
    where: {
      vehicleId: row.vehicleId,
      status: { [Op.in]: HOLDS_VEHICLE },
      id: { [Op.ne]: row.id },
      startAt: { [Op.lt]: endAt },
      endAt: { [Op.gt]: startAt },
    },
  });

  return clash ? db.vehicle.findByPk(row.vehicleId) : null;
}

export { CANCELLED };
