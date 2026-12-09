import db from "../models/index.js";
import { sendEmail } from "./mailer.js";
import logger from "../config/logger.js";

export const STATUS_CHANGE = "Status Change";
export const PICKUP_INSTRUCTIONS = "Pickup and Return Instructions";
export const CANCELLED = "Cancelled";

function formatDate(value) {
  if (!value) {
    return "";
  }

  const date = value instanceof Date ? value : new Date(value);
  return date.toISOString();
}

function requestorName(user) {
  return `${user?.fName || ""} ${user?.lName || ""}`.trim() || "Requestor";
}

function ymd(value) {
  const date = value instanceof Date ? value : new Date(value);
  return date.toISOString().slice(0, 10);
}

export function isDayBeforeDue(startDatetime, now = new Date()) {
  const start = startDatetime instanceof Date ? startDatetime : new Date(startDatetime);
  const due = new Date(start);
  due.setUTCDate(due.getUTCDate() - 1);
  return ymd(due) === ymd(now);
}

export async function recordNotification({ reservationId, recipientEmail, notificationType }) {
  return db.emailNotification.create({
    reservation_id: reservationId,
    recipient_email: recipientEmail,
    notification_type: notificationType,
    sent_date: new Date(),
  });
}

function destinationName(reservation) {
  return (
    reservation.destination?.name ||
    reservation.destinationName ||
    (typeof reservation.destination === "string" ? reservation.destination : "") ||
    "None"
  );
}

export function buildStatusChangeEmail(reservation) {
  const user = reservation.user;
  const vehicle = reservation.vehicle;

  return {
    to: user?.email,
    subject: `Reservation ${reservation.id} status: ${reservation.status}`,
    text: [
      `Reservation ID: ${reservation.id}`,
      `Requestor: ${requestorName(user)}`,
      `Status: ${reservation.status}`,
      `Assigned vehicle: ${vehicle?.name || "None"}`,
      `Start: ${formatDate(reservation.start_datetime || reservation.startAt)}`,
      `End: ${formatDate(reservation.end_datetime || reservation.endAt)}`,
      `Destination: ${destinationName(reservation)}`,
    ].join("\n"),
  };
}

export function buildDayBeforeEmail(reservation, instructions) {
  const user = reservation.user;
  const vehicle = reservation.vehicle;

  return {
    to: user?.email,
    subject: `Pickup and return instructions for reservation ${reservation.id}`,
    text: [
      `Requestor: ${requestorName(user)}`,
      `Reservation ID: ${reservation.id}`,
      `Party: ${reservation.partyName || "None"}`,
      `Assigned vehicle: ${vehicle?.name || "None"}`,
      `Destination: ${destinationName(reservation)}`,
      `Start: ${formatDate(reservation.start_datetime || reservation.startAt)}`,
      `End: ${formatDate(reservation.end_datetime || reservation.endAt)}`,
      `Pickup instructions: ${instructions?.pickup_instructions || ""}`,
      `Return instructions: ${instructions?.return_instructions || ""}`,
      `Contact information: ${instructions?.contact_information || ""}`,
    ].join("\n"),
  };
}

export async function loadReservation(reservationId) {
  return db.reservation.findByPk(reservationId, {
    include: [{ model: db.user }, { model: db.vehicle }, { model: db.destination }],
  });
}

export async function sendStatusChangeNotification(reservation) {
  const message = buildStatusChangeEmail(reservation);

  if (!message.to?.trim()) {
    const error = new Error("A valid recipient email is required.");
    error.code = "MISSING_RECIPIENT";
    throw error;
  }

  await sendEmail(message);
  return recordNotification({
    reservationId: reservation.id,
    recipientEmail: message.to,
    notificationType: STATUS_CHANGE,
  });
}

export async function alreadySent(reservationId, notificationType) {
  const existing = await db.emailNotification.findOne({
    where: { reservation_id: reservationId, notification_type: notificationType },
  });
  return Boolean(existing);
}

export async function sendDayBeforeNotification(reservation) {
  if (reservation.status === CANCELLED) {
    return { sent: false, reason: "cancelled" };
  }

  if (!reservation.vehicle_id || !reservation.vehicle) {
    return { sent: false, reason: "no_vehicle" };
  }

  if (await alreadySent(reservation.id, PICKUP_INSTRUCTIONS)) {
    return { sent: false, reason: "duplicate" };
  }

  const instructions = await db.areaInstruction.findOne({
    where: { area_id: reservation.vehicle.area_id },
  });

  const message = buildDayBeforeEmail(reservation, instructions);

  if (!message.to) {
    return { sent: false, reason: "missing_recipient" };
  }

  await sendEmail(message);
  const record = await recordNotification({
    reservationId: reservation.id,
    recipientEmail: message.to,
    notificationType: PICKUP_INSTRUCTIONS,
  });

  return { sent: true, notification: record };
}

export async function runDayBeforeNotifications(now = new Date()) {
  const reservations = await db.reservation.findAll({
    include: [{ model: db.user }, { model: db.vehicle }, { model: db.destination }],
  });

  const results = [];

  for (const reservation of reservations) {
    if (!isDayBeforeDue(reservation.start_datetime, now)) {
      continue;
    }

    try {
      results.push(await sendDayBeforeNotification(reservation));
    } catch (error) {
      logger.error(`Day-before email failed for reservation ${reservation.id}: ${error.message}`);
      results.push({ sent: false, reason: "delivery_failure" });
    }
  }

  return results;
}

export async function updateReservationStatus(reservation, nextStatus) {
  const previous = reservation.status;

  if (previous === nextStatus) {
    return { changed: false, reservation };
  }

  reservation.status = nextStatus;
  await reservation.save();

  const reloaded = await loadReservation(reservation.id);

  try {
    await sendStatusChangeNotification(reloaded);
  } catch (error) {
    logger.error(`Status-change email failed for reservation ${reservation.id}: ${error.message}`);
    return { changed: true, reservation: reloaded, emailError: error.message };
  }

  return { changed: true, reservation: reloaded };
}
