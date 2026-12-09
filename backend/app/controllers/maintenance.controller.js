import db from "../models/index.js";
import logger from "../config/logger.js";
import {
  canMaintainVehicle,
  canManageMaintenance,
} from "../authorization/kitRoles.js";
import { UNSAFE_ISSUE_TYPES } from "../issues/issueTypes.js";
import { appendMaintenanceCompletedReturnHistory } from "../services/returnHistoryNotes.js";

const { Op } = db.Sequelize;
const Vehicle = db.vehicle;
const VehicleIssue = db.vehicleIssue;
const MaintenanceRequest = db.maintenanceRequest;
const Reservation = db.reservation;
const RETURNED_STATUSES = ["Returned", "awaiting_vehicle"];

const STATUSES = new Set(["Open", "In Progress", "Completed"]);

const controller = {};

function toJson(request) {
  return {
    maintenance_request_id: request.maintenance_request_id,
    vehicle_id: request.vehicle_id,
    vehicle_name: request.vehicle?.name || null,
    issue_id: request.issue_id ?? null,
    description: request.description,
    status: request.status,
  };
}

controller.findAll = async (req, res) => {
  try {
    if (!canManageMaintenance(req.user)) {
      return res.status(403).send({ message: "You cannot view maintenance requests." });
    }

    const requests = await MaintenanceRequest.findAll({
      include: [{ model: Vehicle, required: true }],
      order: [["maintenance_request_id", "ASC"]],
    });

    const visible = requests.filter((request) => canMaintainVehicle(req.user, request.vehicle));
    return res.status(200).send(visible.map(toJson));
  } catch (error) {
    logger.error(`Failed to list maintenance requests: ${error.message}`);
    return res.status(500).send({ message: "Unable to load maintenance requests." });
  }
};

controller.returnedVehicles = async (req, res) => {
  try {
    if (!canManageMaintenance(req.user)) {
      return res.status(403).send({ message: "You cannot view returned vehicles." });
    }

    const reservations = await Reservation.findAll({
      where: { status: { [Op.in]: RETURNED_STATUSES }, vehicleId: { [Op.not]: null } },
      include: [{ model: Vehicle, required: true }],
      order: [["id", "DESC"]],
    });

    const activeRequests = await MaintenanceRequest.findAll({
      attributes: ["vehicle_id", "issue_id"],
      where: { status: { [Op.in]: ["Open", "In Progress"] } },
    });
    const handledIssueRequests = await MaintenanceRequest.findAll({
      attributes: ["vehicle_id", "issue_id", "status", "description"],
      where: {
        status: { [Op.in]: ["Open", "In Progress", "Completed"] },
      },
    });
    const coveredIssueIds = new Set(
      handledIssueRequests
        .map((request) => request.issue_id)
        .filter((issueId) => issueId != null)
    );
    const vehiclesWithActiveRequest = new Set(
      activeRequests.map((request) => request.vehicle_id)
    );
    const vehiclesWithCompletedPreventive = new Set(
      handledIssueRequests
        .filter(
          (request) =>
            request.status === "Completed" &&
            /Preventive maintenance/i.test(String(request.description || ""))
        )
        .map((request) => request.vehicle_id)
    );
    const seen = new Set();
    const vehicles = [];

    function vehicleMaintenanceCompletedInHistory(history, vehicle) {
      return String(history || "")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .some((line) => {
          if (!/Maintenance completed/i.test(line)) {
            return false;
          }

          // Prefer the vehicle name so another car's "· ID 3" line cannot hide this one.
          if (vehicle.name) {
            return line.includes(vehicle.name);
          }

          return line.includes(`· ID ${vehicle.id}`);
        });
    }

    function addVehicle(vehicle, details) {
      if (!canMaintainVehicle(req.user, vehicle) || seen.has(vehicle.id)) {
        return;
      }

      seen.add(vehicle.id);
      vehicles.push({
        id: vehicle.id,
        name: vehicle.name,
        reservation_id: details.reservation_id ?? null,
        reservation_status: details.reservation_status,
        return_datetime: details.return_datetime ?? null,
        return_history: details.return_history ?? null,
        issue_id: details.issue_id ?? null,
      });
    }

    // Only open work belongs in the queue — Resolved issues and issues that
    // already have a maintenance request must not ask for another repair.
    const issues = await VehicleIssue.findAll({
      where: {
        status: { [Op.in]: ["Open", "In Progress"] },
        issue_type: { [Op.in]: UNSAFE_ISSUE_TYPES },
      },
      include: [{ model: Vehicle, required: true }],
      order: [["issue_id", "DESC"]],
    });

    for (const issue of issues) {
      if (coveredIssueIds.has(issue.issue_id)) {
        continue;
      }

      addVehicle(issue.vehicle, {
        reservation_id: issue.reservation_id,
        reservation_status: "unsafe_issue",
        return_history: `${issue.issue_type}: ${issue.description}`,
        issue_id: issue.issue_id,
      });
    }

    for (const reservation of reservations) {
      const vehicle = reservation.vehicle;
      const isPreventiveReturn = reservation.status === "Returned";

      // Issue returns drop off once work is started. Preventive returns stay
      // visible for admin/maintenance until that vehicle's check is Completed.
      if (!isPreventiveReturn && vehiclesWithActiveRequest.has(vehicle.id)) {
        continue;
      }

      const openIssue = issues.find(
        (issue) =>
          issue.vehicle_id === vehicle.id && !coveredIssueIds.has(issue.issue_id)
      );

      // Preventive / issue work already finished for *this* vehicle on this trip.
      if (
        !openIssue &&
        (vehicleMaintenanceCompletedInHistory(reservation.return_history, vehicle) ||
          (isPreventiveReturn && vehiclesWithCompletedPreventive.has(vehicle.id)))
      ) {
        continue;
      }

      if (isPreventiveReturn && !openIssue) {
        addVehicle(vehicle, {
          reservation_id: reservation.id,
          reservation_status: reservation.status,
          return_datetime: reservation.return_datetime,
          return_history: vehiclesWithActiveRequest.has(vehicle.id)
            ? `Preventive maintenance in progress · ${vehicle.name} · ID ${vehicle.id}`
            : `Preventive maintenance check · ${vehicle.name} · ID ${vehicle.id}`,
          issue_id: null,
        });
        continue;
      }

      addVehicle(vehicle, {
        reservation_id: reservation.id,
        reservation_status: reservation.status,
        return_datetime: reservation.return_datetime,
        return_history: openIssue
          ? `${openIssue.issue_type}: ${openIssue.description}`
          : reservation.return_history,
        issue_id: openIssue?.issue_id ?? null,
      });
    }

    return res.status(200).send(vehicles);
  } catch (error) {
    logger.error(`Failed to list returned vehicles: ${error.message}`);
    return res.status(500).send({ message: "Unable to load returned vehicles." });
  }
};

controller.findOne = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);

    if (Number.isNaN(id)) {
      return res.status(400).send({ message: "A valid maintenance request id is required." });
    }

    const request = await MaintenanceRequest.findByPk(id, {
      include: [{ model: Vehicle, required: true }],
    });

    if (!request) {
      return res.status(404).send({
        message: `Maintenance request with id=${id} not found.`,
      });
    }

    if (!canMaintainVehicle(req.user, request.vehicle)) {
      return res.status(403).send({
        message: "You cannot view maintenance requests outside your area.",
      });
    }

    return res.status(200).send({ maintenance_request: toJson(request) });
  } catch (error) {
    logger.error(`Failed to load maintenance request: ${error.message}`);
    return res.status(500).send({ message: "Unable to load this maintenance request." });
  }
};

controller.create = async (req, res) => {
  try {
    if (!canManageMaintenance(req.user)) {
      return res.status(403).send({ message: "You cannot create a maintenance request." });
    }

    const vehicleId = parseInt(req.body.vehicle_id, 10);
    const description = req.body.description?.trim();
    const issueIdRaw = req.body.issue_id;

    if (Number.isNaN(vehicleId)) {
      return res.status(400).send({ message: "A valid vehicle_id is required." });
    }

    if (!description) {
      return res.status(400).send({ message: "Description is required." });
    }

    const vehicle = await Vehicle.findByPk(vehicleId);

    if (!vehicle) {
      return res.status(404).send({ message: `Vehicle with id=${vehicleId} not found.` });
    }

    if (!canMaintainVehicle(req.user, vehicle)) {
      return res.status(403).send({
        message: "You cannot create a maintenance request for this vehicle.",
      });
    }

    let issueId = null;

    if (issueIdRaw !== undefined && issueIdRaw !== null && issueIdRaw !== "") {
      issueId = parseInt(issueIdRaw, 10);

      if (Number.isNaN(issueId)) {
        return res.status(400).send({ message: "A valid issue_id is required." });
      }

      const issue = await VehicleIssue.findByPk(issueId);

      if (!issue) {
        return res.status(404).send({ message: `Issue with id=${issueId} not found.` });
      }

      if (issue.vehicle_id !== vehicleId) {
        return res.status(409).send({
          message: "The selected issue does not belong to the selected vehicle.",
        });
      }
    } else {
      const openIssues = await VehicleIssue.findAll({
        where: {
          vehicle_id: vehicleId,
          status: { [Op.in]: ["Open", "In Progress"] },
          issue_type: { [Op.in]: UNSAFE_ISSUE_TYPES },
        },
        order: [["issue_id", "DESC"]],
      });

      if (openIssues.length === 1) {
        issueId = openIssues[0].issue_id;
      }
    }

    if (issueId != null) {
      const existingForIssue = await MaintenanceRequest.findOne({
        where: { issue_id: issueId },
      });

      if (existingForIssue) {
        return res.status(409).send({
          message: "A maintenance request already exists for this issue.",
        });
      }
    } else if (/Preventive maintenance/i.test(description)) {
      const existingOpen = await MaintenanceRequest.findOne({
        where: {
          vehicle_id: vehicleId,
          issue_id: null,
          status: { [Op.in]: ["Open", "In Progress"] },
          description: { [Op.like]: "%Preventive maintenance%" },
        },
        include: [{ model: Vehicle, required: false }],
        order: [["maintenance_request_id", "DESC"]],
      });

      if (existingOpen) {
        return res.status(200).send({
          message:
            "An open maintenance request already exists for this vehicle. Continue that request.",
          maintenance_request: toJson(existingOpen),
        });
      }
    }

    const created = await MaintenanceRequest.create({
      vehicle_id: vehicleId,
      issue_id: issueId,
      description,
      status: "Open",
    });

    return res.status(201).send({
      message: "Maintenance request created successfully.",
      maintenance_request: toJson(created),
    });
  } catch (error) {
    logger.error(`Failed to create maintenance request: ${error.message}`);
    return res.status(500).send({ message: "Unable to create the maintenance request." });
  }
};

controller.updateStatus = async (req, res) => {
  try {
    if (!canManageMaintenance(req.user)) {
      return res.status(403).send({
        message: "You cannot update a maintenance request.",
      });
    }

    const id = parseInt(req.params.id, 10);
    const status = req.body.status?.trim();

    if (Number.isNaN(id)) {
      return res.status(400).send({ message: "A valid maintenance request id is required." });
    }

    if (!STATUSES.has(status)) {
      return res.status(400).send({ message: "Invalid maintenance status." });
    }

    const request = await MaintenanceRequest.findByPk(id, {
      include: [{ model: Vehicle, required: true }],
    });

    if (!request) {
      return res.status(404).send({
        message: `Maintenance request with id=${id} not found.`,
      });
    }

    if (!canMaintainVehicle(req.user, request.vehicle)) {
      return res.status(403).send({
        message: "You cannot update maintenance requests outside your area.",
      });
    }

    await request.update({ status });

    if (status === "Completed") {
      // One history line tied to the maintenance request — not a second "Solved" line.
      await appendMaintenanceCompletedReturnHistory(request);

      if (request.issue_id) {
        const linkedIssue = await VehicleIssue.findByPk(request.issue_id, {
          include: [{ model: Vehicle, required: false }],
        });

        if (linkedIssue && linkedIssue.status !== "Resolved") {
          await linkedIssue.update({ status: "Resolved" });
        }
      } else {
        const openIssues = await VehicleIssue.findAll({
          where: {
            vehicle_id: request.vehicle_id,
            status: { [Op.in]: ["Open", "In Progress"] },
            issue_type: { [Op.in]: UNSAFE_ISSUE_TYPES },
          },
        });
        const descriptionText = String(request.description || "");

        for (const issue of openIssues) {
          const marker = `${issue.issue_type}: ${issue.description}`;

          if (descriptionText.includes(marker) || descriptionText.includes(issue.description)) {
            await issue.update({ status: "Resolved" });
          }
        }
      }
    }

    return res.status(200).send({
      message: "Maintenance request status updated successfully.",
      maintenance_request: toJson(request),
    });
  } catch (error) {
    logger.error(`Failed to update maintenance request: ${error.message}`);
    return res.status(500).send({ message: "Unable to update the maintenance request." });
  }
};

controller.findByVehicle = async (req, res) => {
  try {
    const vehicleId = parseInt(req.params.id, 10);

    if (Number.isNaN(vehicleId)) {
      return res.status(400).send({ message: "A valid vehicle id is required." });
    }

    const vehicle = await Vehicle.findByPk(vehicleId);

    if (!vehicle) {
      return res.status(404).send({ message: `Vehicle with id=${vehicleId} not found.` });
    }

    if (!canMaintainVehicle(req.user, vehicle)) {
      return res.status(403).send({
        message: "You cannot view maintenance for this vehicle.",
      });
    }

    const requests = await MaintenanceRequest.findAll({
      where: { vehicle_id: vehicleId },
      order: [["maintenance_request_id", "ASC"]],
    });

    return res.status(200).send(requests.map(toJson));
  } catch (error) {
    logger.error(`Failed to load vehicle maintenance: ${error.message}`);
    return res.status(500).send({ message: "Unable to load vehicle maintenance information." });
  }
};

export default controller;
