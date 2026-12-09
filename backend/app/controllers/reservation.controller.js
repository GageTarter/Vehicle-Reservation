// TODO: split by concern
import { Op, col, fn, where } from "sequelize";
import db from "../models/index.js";
import { UNSAFE_ISSUE_TYPES } from "../issues/issueTypes.js";
import logger from "../config/logger.js";
import { getAccessibleReservationOrNull } from "../authorization/reservationAccess.js";
import { notifyStatusChange } from "../services/reservationMail.js";
import { CANCELLED, cancelRefusal, editRefusal, vehicleToRelease } from "../services/reservationChanges.js";

const Reservation = db.reservation;
const Driver = db.driver;
const Destination = db.destination;
const Vehicle = db.vehicle;

const exports = {};

function driverLabel(driver) {
  if (!driver) {
    return null;
  }

  const name = `${driver.name || ""} ${driver.lastName || ""}`.trim();
  return name || null;
}

function reservationPayload(row, extras = {}) {
  return {
    id: row.id,
    requestorUserId: row.requestorUserId,
    partyName: row.partyName,
    driverId: row.driverId,
    driverName: extras.driverName ?? driverLabel(row.driver) ?? null,
    destinationId: row.destinationId,
    startAt: row.startAt,
    endAt: row.endAt,
    passengerCount: row.passengerCount,
    noteType: row.noteType,
    noteText: row.noteText,
    status: row.status,
    vehicleId: row.vehicleId,
    vehicleName: extras.vehicleName ?? row.vehicle?.name ?? null,
    areaId: extras.areaId ?? row.vehicle?.area_id ?? null,
    areaName: extras.areaName ?? null,
    driverArea: extras.driverArea ?? row.driver?.area ?? null,
    returnDatetime: row.return_datetime ?? null,
    returnHistory: row.return_history ?? null,
    preTripEmailSentAt: row.preTripEmailSentAt ?? null,
    pickupInstructions: extras.instruction?.pickup_instructions ?? null,
    returnInstructions: extras.instruction?.return_instructions ?? null,
    instructionContact: extras.instruction?.contact_information || null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function instructionFor(row) {
  const areaId = row.vehicle?.area_id ?? (row.vehicleId ? (await Vehicle.findByPk(row.vehicleId))?.area_id : null);

  if (areaId == null) {
    return null;
  }

  return db.areaInstruction.findOne({ where: { area_id: areaId } });
}

async function present(row) {
  const driver = row.driver || (row.driverId ? await Driver.findByPk(row.driverId) : null);
  const vehicle = row.vehicle || (row.vehicleId ? await Vehicle.findByPk(row.vehicleId) : null);
  const areaId = vehicle?.area_id ?? null;
  let area = null;
  let instruction = null;

  try {
    area = areaId != null ? await db.area.findByPk(areaId) : null;
    instruction = await instructionFor({ vehicle, vehicleId: row.vehicleId });
  } catch (error) {
    logger.error(`Failed to load reservation area details: ${error.message}`);
  }

  if (!row.vehicle && vehicle) {
    row.vehicle = vehicle;
  }

  return reservationPayload(row, {
    driverName: driverLabel(driver),
    driverArea: driver?.area || null,
    vehicleName: vehicle?.name ?? null,
    areaId,
    areaName: area?.name || null,
    instruction,
  });
}

function optionalText(value, max, label) {
  if (value == null || value === "") {
    return { value: null };
  }

  if (typeof value !== "string") {
    return { error: `${label} must be text.` };
  }

  const trimmed = value.trim();

  if (!trimmed) {
    return { value: null };
  }

  if (trimmed.length > max) {
    return { error: `${label} must be ${max} characters or fewer.` };
  }

  return { value: trimmed };
}

function parsePositiveInt(value) {
  const number = Number(value);

  if (!Number.isInteger(number) || number < 1) {
    return null;
  }

  return number;
}

async function readTrip(body) {
  const driverId = parsePositiveInt(body?.driverId);
  const driver = driverId ? await Driver.findByPk(driverId) : null;

  if (!driver || String(driver.status ?? "").toLowerCase() !== "approved") {
    return { error: { status: 400, message: "Driver must be on the approved drivers list." } };
  }

  const destinationId = parsePositiveInt(body?.destinationId);
  const destination = destinationId ? await Destination.findByPk(destinationId) : null;

  if (!destination) {
    return { error: { status: 400, message: "Destination is required." } };
  }

  const startAt = new Date(body?.startAt);
  const endAt = new Date(body?.endAt);

  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
    return { error: { status: 400, message: "End must be after start." } };
  }

  const passengerCount = parsePositiveInt(body?.passengerCount);

  if (!passengerCount) {
    return { error: { status: 400, message: "Number of people must be at least 1." } };
  }

  const partyName = optionalText(body?.partyName, 100, "Party name");
  const noteType = optionalText(body?.noteType, 50, "Note type");
  const noteText = optionalText(body?.noteText, 2000, "Note");
  const textError = partyName.error || noteType.error || noteText.error;

  if (textError) {
    return { error: { status: 400, message: textError } };
  }

  return {
    value: {
      driverId,
      destinationId,
      startAt,
      endAt,
      passengerCount,
      partyName: partyName.value,
      noteType: noteType.value,
      noteText: noteText.value,
    },
  };
}

function reservationId(req, res) {
  const id = parseInt(req.params.id, 10);

  if (Number.isNaN(id)) {
    res.status(400).send({ message: "Reservation id must be a number." });
    return null;
  }

  return id;
}

exports.findAll = async (req, res) => {
  const where = req.user.role === "admin" ? {} : { requestorUserId: req.user.id };

  if (typeof req.query.status === "string" && req.query.status) {
    where.status = req.query.status;
  }

  try {
    const rows = await Reservation.findAll({
      where,
      include: [
        { model: Vehicle, required: false },
        { model: Driver, required: false },
      ],
      order: [
        ["startAt", "ASC"],
        ["id", "ASC"],
      ],
    });

    return res.status(200).send(await Promise.all(rows.map(present)));
  } catch (error) {
    logger.error(`Failed to list reservations: ${error.message}`);
    return res.status(500).send({ message: `Unable to load reservations. ${error.message}` });
  }
};

exports.findOne = async (req, res) => {
  const id = reservationId(req, res);

  if (id == null) {
    return undefined;
  }

  try {
    const row = await getAccessibleReservationOrNull(req, id);

    if (!row) {
      return res.status(404).send({ message: `Reservation with id=${id} not found.` });
    }

    return res.status(200).send(await present(row));
  } catch (error) {
    logger.error(`Failed to load reservation: ${error.message}`);
    return res.status(500).send({ message: "Unable to load the reservation." });
  }
};

exports.create = async (req, res) => {
  const trip = await readTrip(req.body);

  if (trip.error) {
    return res.status(trip.error.status).send({ message: trip.error.message });
  }

  try {
    const row = await Reservation.create({
      ...trip.value,
      requestorUserId: req.user.id,
      status: "requested",
      vehicleId: null,
    });

    await notifyStatusChange(row);
    return res.status(201).send(await present(row));
  } catch (err) {
    logger.error(err.message);
    return res.status(500).send({ message: "Unable to save the reservation." });
  }
};

exports.update = async (req, res) => {
  const id = reservationId(req, res);

  if (id == null) {
    return undefined;
  }

  const row = await getAccessibleReservationOrNull(req, id);

  if (!row) {
    return res.status(404).send({ message: `Reservation with id=${id} not found.` });
  }

  const refusal = editRefusal(req.user, row);

  if (refusal) {
    return res.status(refusal.status).send({ message: refusal.message });
  }

  const trip = await readTrip(req.body);

  if (trip.error) {
    return res.status(trip.error.status).send({ message: trip.error.message });
  }

  try {
    const previousStatus = row.status;
    // New times that clash with another booking of the vehicle put the trip back in the queue.
    const released = await vehicleToRelease(row, trip.value);
    const changes = released ? { ...trip.value, vehicleId: null, status: "requested" } : trip.value;

    await row.update(changes);
    if (row.status !== previousStatus) {
      await notifyStatusChange(row);
    }
    return res.status(200).send({ ...(await present(row)), vehicleReleased: released?.name ?? null });
  } catch (err) {
    logger.error(err.message);
    return res.status(500).send({ message: "Unable to save the reservation." });
  }
};

exports.cancel = async (req, res) => {
  const id = reservationId(req, res);

  if (id == null) {
    return undefined;
  }

  const row = await getAccessibleReservationOrNull(req, id);

  if (!row) {
    return res.status(404).send({ message: `Reservation with id=${id} not found.` });
  }

  const refusal = cancelRefusal(req.user, row);

  if (refusal) {
    return res.status(refusal.status).send({ message: refusal.message });
  }

  try {
    await row.update({ status: CANCELLED });
    await notifyStatusChange(row);
    return res.status(200).send(await present(row));
  } catch (err) {
    logger.error(err.message);
    return res.status(500).send({ message: "Unable to cancel the reservation." });
  }
};

exports.assign = async (req, res) => {
  if (req.user?.role !== "admin" && req.user?.role !== "area_admin") {
    return res.status(403).send({ message: "Forbidden! Admin access required." });
  }

  if (!Object.prototype.hasOwnProperty.call(req.body ?? {}, "vehicleId")) {
    return res.status(400).send({ message: "vehicleId is required." });
  }

  const id = reservationId(req, res);

  if (id == null) {
    return undefined;
  }

  let row = await getAccessibleReservationOrNull(req, id);

  if (req.user.role === "area_admin") {
    row = await Reservation.findByPk(id, { include: [{ model: Vehicle, required: false }] });
    if (row && (row.status !== "awaiting_vehicle" || row.vehicle?.area_id !== req.user.area_id)) {
      return res.status(403).send({
        message: "You can only assign a replacement for a vehicle returned to your area.",
      });
    }
  }

  if (!row) {
    return res.status(404).send({ message: `Reservation with id=${id} not found.` });
  }

  const previousStatus = row.status;

  if (row.status === "Checked Out" || row.status === "Returned") {
    return res.status(409).send({
      message: "A checked-out reservation cannot be assigned another vehicle.",
    });
  }

  if (req.body.vehicleId === null) {
    await row.update({ status: "awaiting_vehicle", vehicleId: null });
    if (previousStatus !== "awaiting_vehicle") {
      await notifyStatusChange(row);
    }
    return res.status(200).send(await present(row));
  }

  const vehicleId = Number(req.body.vehicleId);

  if (!Number.isInteger(vehicleId)) {
    return res.status(400).send({ message: "vehicleId must be a number or null." });
  }

  const vehicle = await Vehicle.findByPk(vehicleId);

  if (!vehicle) {
    return res.status(404).send({ message: `Vehicle with id=${vehicleId} not found.` });
  }

  if (req.user.role === "area_admin" && vehicle.area_id !== req.user.area_id) {
    return res.status(403).send({ message: "You cannot assign a vehicle outside your area." });
  }

  const needsMaintenance = await db.vehicleIssue.findOne({
    where: { vehicle_id: vehicleId, issue_type: { [Op.in]: UNSAFE_ISSUE_TYPES }, status: "Open" },
  });

  if (needsMaintenance || (row.status === "awaiting_vehicle" && vehicleId === row.vehicleId)) {
    return res.status(409).send({
      message: "Assign a different vehicle. This one needs maintenance.",
    });
  }

  const conflict = await Reservation.findOne({
    where: {
      vehicleId,
      status: "reserved",
      id: { [Op.ne]: row.id },
      startAt: { [Op.lt]: row.endAt },
      endAt: { [Op.gt]: row.startAt },
    },
  });

  if (conflict) {
    return res.status(409).send({ message: "Vehicle is not available for this time." });
  }

  await row.update({ status: "reserved", vehicleId });
  if (previousStatus !== "reserved") {
    await notifyStatusChange(row);
  }
  return res.status(200).send(await present(row));
};

exports.calendar = async (req, res) => {
  const weekStartRaw = req.query.weekStart;
  const mondayMessage = { message: "weekStart must be a Monday (YYYY-MM-DD)." };

  if (typeof weekStartRaw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(weekStartRaw)) {
    return res.status(400).send(mondayMessage);
  }

  const [year, month, day] = weekStartRaw.split("-").map((part) => Number(part));
  const weekStart = new Date(Date.UTC(year, month - 1, day));

  if (
    weekStart.getUTCFullYear() !== year ||
    weekStart.getUTCMonth() !== month - 1 ||
    weekStart.getUTCDate() !== day ||
    weekStart.getUTCDay() !== 1
  ) {
    return res.status(400).send(mondayMessage);
  }

  const weekEnd = new Date(Date.UTC(year, month - 1, day + 7));

  try {
    const rows = await Reservation.findAll({
      where: {
        startAt: { [Op.lt]: weekEnd },
        endAt: { [Op.gt]: weekStart },
        status: { [Op.ne]: CANCELLED },
      },
      order: [
        ["startAt", "ASC"],
        ["id", "ASC"],
      ],
    });

    return res.status(200).send(await Promise.all(rows.map(present)));
  } catch (error) {
    logger.error(`Failed to load the calendar: ${error.message}`);
    return res.status(500).send({ message: "Unable to load the calendar." });
  }
};

exports.listDrivers = async (_req, res) => {
  try {
    const rows = await Driver.findAll({
      where: where(fn("LOWER", col("status")), "approved"),
      order: [["name", "ASC"]],
    });

    return res.status(200).send(rows.map((row) => ({ id: row.id, name: row.name, status: row.status })));
  } catch (error) {
    logger.error(`Failed to list drivers: ${error.message}`);
    return res.status(500).send({ message: "Unable to load drivers." });
  }
};

exports.listDestinations = async (_req, res) => {
  try {
    const rows = await Destination.findAll({ order: [["name", "ASC"]] });

    return res.status(200).send(rows.map((row) => ({ id: row.id, name: row.name })));
  } catch (error) {
    logger.error(`Failed to list destinations: ${error.message}`);
    return res.status(500).send({ message: `Unable to load destinations. ${error.message}` });
  }
};

export default exports;
