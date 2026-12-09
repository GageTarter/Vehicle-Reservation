import db from "../models/index.js";
import logger from "../config/logger.js";
import { send } from "./mailer.js";

const User = db.user;
const Destination = db.destination;

export async function notifyStatusChange(reservation) {
  try {
    const requestor = await User.findByPk(reservation.requestorUserId);

    if (!requestor?.email) {
      logger.error(`Status email skipped: requestor ${reservation.requestorUserId} has no email.`);
      return;
    }

    const destination = await Destination.findByPk(reservation.destinationId);
    const destinationName = destination?.name || `Destination ${reservation.destinationId}`;
    const startAt = new Date(reservation.startAt).toISOString();

    await send({
      to: requestor.email,
      subject: "Reservation status updated",
      body: `Status: ${reservation.status}. Destination: ${destinationName}. Start: ${startAt}.`,
    });

    try {
      await db.emailNotification.create({
        reservation_id: reservation.id,
        recipient_email: requestor.email,
        notification_type: "Status Change",
        sent_date: new Date(),
      });
    } catch (recordErr) {
      logger.error(`Status email history was not saved: ${recordErr.message}`);
    }
  } catch (err) {
    logger.error(`Status email failed: ${err.message}`);
  }
}
