import db from "../models/index.js";
import { UNSAFE_ISSUE_TYPES } from "../issues/issueTypes.js";
import logger from "../config/logger.js";
import { notifyStatusChange } from "../services/reservationMail.js";
import {
  canMarkReturned,
  isAreaAdmin,
  isRequestor,
  isSystemAdmin,
} from "../authorization/kitRoles.js";

const Reservation = db.reservation;
const Vehicle = db.vehicle;
const User = db.user;
const Issue = db.vehicleIssue;
const { Op } = db.Sequelize;

async function hasOpenMaintenanceIssue(reservation) {
  const vehicleId = reservation.vehicle_id ?? reservation.vehicleId;
  const issue = await Issue.findOne({
    where: {
      issue_type: { [Op.in]: UNSAFE_ISSUE_TYPES },
      status: "Open",
      [Op.or]: [
        { reservation_id: reservation.id },
        ...(vehicleId ? [{ vehicle_id: vehicleId }] : []),
      ],
    },
  });

  return Boolean(issue);
}

function historyStamp(date) {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (part) => String(part).padStart(2, "0");

  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} · ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function returnHistoryLine(reservation, returnedAt) {
  const vehicleId = reservation.vehicle_id ?? reservation.vehicleId;
  const issues = await Issue.findAll({
    where: {
      issue_type: { [Op.in]: UNSAFE_ISSUE_TYPES },
      status: "Open",
      [Op.or]: [
        { reservation_id: reservation.id },
        ...(vehicleId ? [{ vehicle_id: vehicleId }] : []),
      ],
    },
    order: [["issue_id", "ASC"]],
  });
  const reasons = issues.map((issue) => `${issue.issue_type}: ${issue.description}`);
  const vehicleName = reservation.vehicle?.name || (vehicleId ? `Vehicle ${vehicleId}` : "Vehicle");
  const vehicleLabel = vehicleId ? `${vehicleName} · ID ${vehicleId}` : vehicleName;
  const reason = reasons.length ? reasons.join("; ") : "Unsafe to drive";

  return `${historyStamp(returnedAt)} — ${vehicleLabel} — ${reason}`;
}

const controller = {};

function toReservationJson(reservation) {
  const vehicle = reservation.vehicle;

  return {
    reservation_id: reservation.id,
    requester_id: reservation.requester_id,
    vehicle_id: reservation.vehicle_id,
    vehicle_name: vehicle?.name ?? null,
    requester_name: reservation.user
      ? `${reservation.user.fName} ${reservation.user.lName}`.trim()
      : null,
    status: reservation.status,
    start_datetime: reservation.start_datetime,
    end_datetime: reservation.end_datetime,
    checkout_datetime: reservation.checkout_datetime,
    return_datetime: reservation.return_datetime,
    return_history: reservation.return_history ?? null,
  };
}

function canAccessReservation(user, reservation) {
  if (isSystemAdmin(user)) {
    return true;
  }

  if (isAreaAdmin(user)) {
    return reservation.vehicle?.area_id === user.area_id;
  }

  return isRequestor(user) && reservation.requester_id === user.id;
}

async function loadReservation(id) {
  return Reservation.findByPk(id, {
    include: [
      { model: Vehicle, required: false },
      { model: User, required: false },
    ],
  });
}

controller.findOne = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);

    if (Number.isNaN(id)) {
      return res.status(400).send({ message: "A valid reservation id is required." });
    }

    const reservation = await loadReservation(id);

    if (!reservation) {
      return res.status(404).send({ message: `Reservation with id=${id} not found.` });
    }

    if (!canAccessReservation(req.user, reservation)) {
      return res.status(403).send({ message: "You cannot access this reservation." });
    }

    const payload = toReservationJson(reservation);
    payload.maintenanceIssue = await hasOpenMaintenanceIssue(reservation);
    return res.status(200).send({ reservation: payload });
  } catch (error) {
    logger.error(`Failed to load checkout information: ${error.message}`);
    return res.status(500).send({ message: "Unable to load checkout information." });
  }
};

controller.checkout = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);

    if (Number.isNaN(id)) {
      return res.status(400).send({ message: "A valid reservation id is required." });
    }

    const reservation = await loadReservation(id);

    if (!reservation) {
      return res.status(404).send({ message: `Reservation with id=${id} not found.` });
    }

    if (reservation.requester_id !== req.user.id) {
      return res.status(403).send({ message: "You cannot check out another user's reservation." });
    }

    if (!reservation.vehicle_id) {
      return res.status(409).send({
        message: "A vehicle must be assigned before checkout.",
      });
    }

    if (reservation.status === "Checked Out") {
      return res.status(409).send({ message: "This reservation is already checked out." });
    }

    if (reservation.status !== "Assigned" && reservation.status !== "reserved") {
      return res.status(409).send({ message: "Only an assigned reservation can be checked out." });
    }

    const checkoutDatetime = new Date();
    await reservation.update({
      status: "Checked Out",
      checkout_datetime: checkoutDatetime,
    });
    await notifyStatusChange(reservation);

    return res.status(200).send({
      message: "Vehicle checkout recorded successfully.",
      reservation: toReservationJson(reservation),
    });
  } catch (error) {
    logger.error(`Failed to record vehicle checkout: ${error.message}`);
    return res.status(500).send({ message: "Unable to record vehicle checkout." });
  }
};

async function replacementVehicles(reservation) {
  const areaId = reservation.vehicle?.area_id;

  if (!areaId) {
    return [];
  }

  const vehicles = await Vehicle.findAll({ where: { area_id: areaId }, order: [["name", "ASC"]] });

  if (vehicles.length === 0) {
    return [];
  }

  const openIssues = await Issue.findAll({
    where: {
      issue_type: { [Op.in]: UNSAFE_ISSUE_TYPES },
      status: "Open",
      vehicle_id: { [Op.in]: vehicles.map((vehicle) => vehicle.id) },
    },
  });
  const blocked = new Set(openIssues.map((issue) => issue.vehicle_id));
  const currentId = reservation.vehicle_id ?? reservation.vehicleId;

  return vehicles
    .filter((vehicle) => vehicle.id !== currentId && !blocked.has(vehicle.id))
    .map((vehicle) => ({ id: vehicle.id, name: vehicle.name }));
}

controller.returnVehicle = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);

    if (Number.isNaN(id)) {
      return res.status(400).send({ message: "A valid reservation id is required." });
    }

    const reservation = await loadReservation(id);

    if (!reservation) {
      return res.status(404).send({ message: `Reservation with id=${id} not found.` });
    }

    if (!canAccessReservation(req.user, reservation)) {
      return res.status(403).send({ message: "You cannot return a vehicle outside your area." });
    }

    if (reservation.status === "Returned") {
      return res.status(409).send({ message: "This reservation is already returned." });
    }

    if (reservation.status !== "Checked Out") {
      return res.status(409).send({
        message: "A vehicle must be checked out before it can be returned.",
      });
    }

    const maintenanceReturn =
      isRequestor(req.user) &&
      reservation.requester_id === req.user.id &&
      (await hasOpenMaintenanceIssue(reservation));

    if (!canMarkReturned(req.user) && !maintenanceReturn) {
      return res.status(403).send({
        message: "You are not allowed to mark a vehicle as returned.",
      });
    }

    if (maintenanceReturn) {
      const returnedAt = new Date();
      const line = await returnHistoryLine(reservation, returnedAt);
      const returnHistory = reservation.return_history
        ? `${reservation.return_history}\n${line}`
        : line;

      await reservation.update({
        status: "awaiting_vehicle",
        return_datetime: returnedAt,
        return_history: returnHistory,
      });
      await notifyStatusChange(reservation);
      const refreshed = await loadReservation(id);
      const payload = toReservationJson(refreshed);
      payload.replacementVehicles = await replacementVehicles(refreshed);
      return res.status(200).send({
        message: "Vehicle returned. The trip is back with the assigning area for a replacement.",
        reservation: payload,
      });
    }

    await reservation.update({
      status: "Returned",
      return_datetime: new Date(),
    });
    await notifyStatusChange(reservation);

    return res.status(200).send({
      message: "Vehicle return recorded successfully.",
      reservation: toReservationJson(reservation),
    });
  } catch (error) {
    logger.error(`Failed to record vehicle return: ${error.message}`);
    return res.status(500).send({ message: "Unable to record vehicle return." });
  }
};

controller.findStatus = async (req, res) => {
  try {
    if (!canMarkReturned(req.user)) {
      return res.status(403).send({
        message: "You are not allowed to view checkout and return statuses.",
      });
    }

    const reservations = await Reservation.findAll({
      include: [
        { model: Vehicle, required: false },
        { model: User, required: false },
      ],
      order: [["id", "ASC"]],
    });

    const visible = reservations.filter((reservation) =>
      canAccessReservation(req.user, reservation)
    );
    const payload = [];

    for (const reservation of visible) {
      const json = toReservationJson(reservation);
      if (reservation.status === "awaiting_vehicle") {
        json.replacementVehicles = await replacementVehicles(reservation);
      }
      payload.push(json);
    }

    return res.status(200).send(payload);
  } catch (error) {
    logger.error(`Failed to list checkout statuses: ${error.message}`);
    return res.status(500).send({ message: "Unable to load checkout and return statuses." });
  }
};

export default controller;
