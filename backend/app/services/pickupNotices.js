import { Op } from "sequelize";
import db from "../models/index.js";
import logger from "../config/logger.js";
import { sendEmail } from "./mailer.js";
import {
  PICKUP_INSTRUCTIONS,
  alreadySent,
  buildDayBeforeEmail,
  recordNotification,
} from "./notificationService.js";

/** Pickup notices go out for trips that start on the next UTC calendar day. */
export function tomorrowWindow(nowInput) {
  const now = nowInput ? new Date(nowInput) : new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 2));
  return { start, end };
}

function fullName(user) {
  return `${user?.fName || ""} ${user?.lName || ""}`.trim() || null;
}

function iso(value) {
  return value ? new Date(value).toISOString() : null;
}

function problemFor(row) {
  if (!row.user?.email) {
    return "No email on file";
  }
  if (!row.vehicle) {
    return "No vehicle assigned";
  }
  return null;
}

function describe(row) {
  return {
    reservationId: row.id,
    requestorName: fullName(row.user) || `Requestor ${row.requestorUserId}`,
    requestorEmail: row.user?.email || null,
    partyName: row.partyName || null,
    vehicleName: row.vehicle?.name || null,
    destinationName: row.destination?.name || null,
    startAt: iso(row.startAt),
    endAt: iso(row.endAt),
  };
}

async function dueReservations({ start, end }, reservationIds) {
  const where = {
    status: "reserved",
    preTripEmailSentAt: null,
    startAt: { [Op.gte]: start, [Op.lt]: end },
  };

  if (reservationIds) {
    where.id = { [Op.in]: reservationIds };
  }

  return db.reservation.findAll({
    where,
    include: [{ model: db.user }, { model: db.vehicle }, { model: db.destination }],
    order: [["startAt", "ASC"]],
  });
}

/** Trips an admin can send a pickup notice for right now, with who and what each one is for. */
export async function listDuePickupNotices(nowInput) {
  const window = tomorrowWindow(nowInput);
  const rows = await dueReservations(window);
  const notices = [];

  for (const row of rows) {
    if (await alreadySent(row.id, PICKUP_INSTRUCTIONS)) {
      continue;
    }
    notices.push({ ...describe(row), problem: problemFor(row) });
  }

  return { windowStart: iso(window.start), windowEnd: iso(window.end), notices };
}

async function sendOne(row) {
  if (await alreadySent(row.id, PICKUP_INSTRUCTIONS)) {
    return { skipped: "already_sent" };
  }

  if (problemFor(row)) {
    return { skipped: row.user?.email ? "no_vehicle" : "no_email" };
  }

  const instructions = await db.areaInstruction.findOne({ where: { area_id: row.vehicle.area_id } });
  const message = buildDayBeforeEmail(row, instructions);

  try {
    await sendEmail(message);
  } catch (err) {
    logger.error(`Pickup notice failed for reservation ${row.id}: ${err.message}`);
    return { skipped: "delivery_failed" };
  }

  await row.update({ preTripEmailSentAt: new Date() });
  try {
    await recordNotification({
      reservationId: row.id,
      recipientEmail: message.to,
      notificationType: PICKUP_INSTRUCTIONS,
    });
  } catch (err) {
    logger.error(`Pickup notice history was not saved for reservation ${row.id}: ${err.message}`);
  }

  return { notice: { ...describe(row), to: message.to } };
}

/**
 * Send pickup notices for the selected due trips (every due trip when no ids are given).
 * Returns who received a notice and why any selected trip was skipped.
 */
export async function sendPickupNotices({ now, reservationIds } = {}) {
  const rows = await dueReservations(tomorrowWindow(now), reservationIds);
  const dueIds = new Set(rows.map((row) => row.id));
  const notices = [];
  const skipped = (reservationIds || [])
    .filter((id) => !dueIds.has(id))
    .map((reservationId) => ({ reservationId, reason: "not_due" }));

  for (const row of rows) {
    const result = await sendOne(row);
    if (result.notice) {
      notices.push(result.notice);
    } else {
      skipped.push({ reservationId: row.id, reason: result.skipped });
    }
  }

  return { sent: notices.length, notices, skipped };
}
