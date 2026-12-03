import db from "../models/index.js";
import logger from "../config/logger.js";
import { canAccessMileageVehicle, canManageMileage } from "../authorization/kitRoles.js";

const { Op } = db.Sequelize;
const Vehicle = db.vehicle;
const MileageLog = db.mileageLog;
const ServiceLog = db.serviceLog;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const controller = {};

function toMileageJson(row, vehicleName = null) {
  return {
    mileage_log_id: row.mileage_log_id,
    vehicle_id: row.vehicle_id,
    vehicle_name: vehicleName || row.vehicle?.name || null,
    date_recorded: row.date_recorded,
    current_mileage: row.current_mileage,
  };
}

function toServiceJson(row, vehicleName = null) {
  return {
    service_log_id: row.service_log_id,
    vehicle_id: row.vehicle_id,
    vehicle_name: vehicleName || row.vehicle?.name || null,
    service_date: row.service_date,
    service_performed: row.service_performed,
  };
}

async function loadVehicleOrError(req, res, vehicleId) {
  if (Number.isNaN(vehicleId)) {
    res.status(400).send({ message: "A valid vehicle id is required." });
    return null;
  }

  const vehicle = await Vehicle.findByPk(vehicleId);

  if (!vehicle) {
    res.status(404).send({ message: `Vehicle with id=${vehicleId} not found.` });
    return null;
  }

  if (!canAccessMileageVehicle(req.user, vehicle)) {
    res.status(403).send({ message: "You cannot access records for this vehicle." });
    return null;
  }

  return vehicle;
}

controller.listVehicles = async (req, res) => {
  try {
    if (!canManageMileage(req.user)) {
      return res.status(403).send({ message: "You cannot view mileage records." });
    }

    const vehicles = await Vehicle.findAll({ order: [["id", "ASC"]] });
    const visible = vehicles.filter((vehicle) => canAccessMileageVehicle(req.user, vehicle));

    return res.status(200).send(
      visible.map((vehicle) => ({
        id: vehicle.id,
        name: vehicle.name,
      })),
    );
  } catch (error) {
    logger.error(`Failed to list vehicles for mileage: ${error.message}`);
    return res.status(500).send({ message: "Unable to load vehicles." });
  }
};

controller.listMileage = async (req, res) => {
  try {
    if (!canManageMileage(req.user)) {
      return res.status(403).send({ message: "You cannot view mileage records." });
    }

    const vehicle = await loadVehicleOrError(req, res, parseInt(req.params.id, 10));
    if (!vehicle) {
      return undefined;
    }

    const rows = await MileageLog.findAll({
      where: { vehicle_id: vehicle.id },
      order: [
        ["date_recorded", "DESC"],
        ["mileage_log_id", "DESC"],
      ],
    });

    return res.status(200).send(rows.map((row) => toMileageJson(row, vehicle.name)));
  } catch (error) {
    logger.error(`Failed to list mileage records: ${error.message}`);
    return res.status(500).send({ message: "Unable to load mileage records." });
  }
};

controller.createMileage = async (req, res) => {
  try {
    if (!canManageMileage(req.user)) {
      return res.status(403).send({ message: "You cannot record mileage." });
    }

    const vehicle = await loadVehicleOrError(req, res, parseInt(req.params.id, 10));
    if (!vehicle) {
      return undefined;
    }

    const dateRecorded = req.body.date_recorded?.trim();
    const mileageRaw = req.body.current_mileage;

    if (mileageRaw === undefined || mileageRaw === null || mileageRaw === "") {
      return res.status(400).send({ message: "Current mileage is required." });
    }

    const currentMileage = Number(mileageRaw);

    if (!Number.isFinite(currentMileage) || currentMileage < 0) {
      return res.status(400).send({ message: "Mileage must be a non-negative number." });
    }

    if (!DATE_ONLY.test(dateRecorded || "")) {
      return res.status(400).send({ message: "A valid date_recorded is required." });
    }

    const existingMileage = await MileageLog.findOne({
      where: {
        vehicle_id: vehicle.id,
        date_recorded: dateRecorded,
        current_mileage: currentMileage,
      },
    });

    if (existingMileage) {
      return res.status(409).send({ message: "This mileage record already exists." });
    }

    const created = await MileageLog.create({
      vehicle_id: vehicle.id,
      date_recorded: dateRecorded,
      current_mileage: currentMileage,
    });

    return res.status(201).send({
      message: "Mileage record created successfully.",
      mileage_log: toMileageJson(created, vehicle.name),
    });
  } catch (error) {
    logger.error(`Failed to create mileage record: ${error.message}`);
    return res.status(500).send({ message: "Unable to create the mileage record." });
  }
};

controller.listService = async (req, res) => {
  try {
    if (!canManageMileage(req.user)) {
      return res.status(403).send({ message: "You cannot view service records." });
    }

    const vehicle = await loadVehicleOrError(req, res, parseInt(req.params.id, 10));
    if (!vehicle) {
      return undefined;
    }

    const rows = await ServiceLog.findAll({
      where: { vehicle_id: vehicle.id },
      order: [
        ["service_date", "DESC"],
        ["service_log_id", "DESC"],
      ],
    });

    return res.status(200).send(rows.map((row) => toServiceJson(row, vehicle.name)));
  } catch (error) {
    logger.error(`Failed to list service records: ${error.message}`);
    return res.status(500).send({ message: "Unable to load service records." });
  }
};

controller.createService = async (req, res) => {
  try {
    if (!canManageMileage(req.user)) {
      return res.status(403).send({ message: "You cannot record a service." });
    }

    const vehicle = await loadVehicleOrError(req, res, parseInt(req.params.id, 10));
    if (!vehicle) {
      return undefined;
    }

    const serviceDate = req.body.service_date?.trim();
    const servicePerformed = req.body.service_performed?.trim();

    if (!DATE_ONLY.test(serviceDate || "")) {
      return res.status(400).send({ message: "A valid service_date is required." });
    }

    if (!servicePerformed) {
      return res.status(400).send({ message: "Service description is required." });
    }

    const existingService = await ServiceLog.findOne({
      where: {
        vehicle_id: vehicle.id,
        service_date: serviceDate,
        service_performed: servicePerformed,
      },
    });

    if (existingService) {
      return res.status(409).send({ message: "This service record already exists." });
    }

    const created = await ServiceLog.create({
      vehicle_id: vehicle.id,
      service_date: serviceDate,
      service_performed: servicePerformed,
    });

    return res.status(201).send({
      message: "Service record created successfully.",
      service_log: toServiceJson(created, vehicle.name),
    });
  } catch (error) {
    logger.error(`Failed to create service record: ${error.message}`);
    return res.status(500).send({ message: "Unable to create the service record." });
  }
};

controller.updateMileage = async (req, res) => {
  try {
    if (!canManageMileage(req.user)) {
      return res.status(403).send({ message: "You cannot record mileage." });
    }

    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).send({ message: "A valid mileage log id is required." });
    }

    const row = await MileageLog.findByPk(id, { include: [{ model: Vehicle, required: true }] });
    if (!row) {
      return res.status(404).send({ message: `Mileage log with id=${id} not found.` });
    }

    if (!canAccessMileageVehicle(req.user, row.vehicle)) {
      return res.status(403).send({ message: "You cannot access this mileage record." });
    }

    const dateRecorded = req.body.date_recorded?.trim();
    const currentMileage = Number(req.body.current_mileage);

    if (req.body.current_mileage === undefined || req.body.current_mileage === null || req.body.current_mileage === "") {
      return res.status(400).send({ message: "Current mileage is required." });
    }

    if (!Number.isFinite(currentMileage) || currentMileage < 0) {
      return res.status(400).send({ message: "Mileage must be a non-negative number." });
    }

    if (!DATE_ONLY.test(dateRecorded || "")) {
      return res.status(400).send({ message: "A valid date_recorded is required." });
    }

    const duplicate = await MileageLog.findOne({
      where: {
        vehicle_id: row.vehicle_id,
        date_recorded: dateRecorded,
        current_mileage: currentMileage,
        mileage_log_id: { [Op.ne]: row.mileage_log_id },
      },
    });

    if (duplicate) {
      return res.status(409).send({ message: "This mileage record already exists." });
    }

    await row.update({ date_recorded: dateRecorded, current_mileage: currentMileage });

    return res.status(200).send({
      message: "Mileage record updated successfully.",
      mileage_log: toMileageJson(row, row.vehicle.name),
    });
  } catch (error) {
    logger.error(`Failed to update mileage record: ${error.message}`);
    return res.status(500).send({ message: "Unable to update the mileage record." });
  }
};

controller.updateService = async (req, res) => {
  try {
    if (!canManageMileage(req.user)) {
      return res.status(403).send({ message: "You cannot record a service." });
    }

    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).send({ message: "A valid service log id is required." });
    }

    const row = await ServiceLog.findByPk(id, { include: [{ model: Vehicle, required: true }] });
    if (!row) {
      return res.status(404).send({ message: `Service log with id=${id} not found.` });
    }

    if (!canAccessMileageVehicle(req.user, row.vehicle)) {
      return res.status(403).send({ message: "You cannot access this service record." });
    }

    const serviceDate = req.body.service_date?.trim();
    const servicePerformed = req.body.service_performed?.trim();

    if (!DATE_ONLY.test(serviceDate || "")) {
      return res.status(400).send({ message: "A valid service_date is required." });
    }

    if (!servicePerformed) {
      return res.status(400).send({ message: "Service description is required." });
    }

    const duplicate = await ServiceLog.findOne({
      where: {
        vehicle_id: row.vehicle_id,
        service_date: serviceDate,
        service_performed: servicePerformed,
        service_log_id: { [Op.ne]: row.service_log_id },
      },
    });

    if (duplicate) {
      return res.status(409).send({ message: "This service record already exists." });
    }

    await row.update({ service_date: serviceDate, service_performed: servicePerformed });

    return res.status(200).send({
      message: "Service record updated successfully.",
      service_log: toServiceJson(row, row.vehicle.name),
    });
  } catch (error) {
    logger.error(`Failed to update service record: ${error.message}`);
    return res.status(500).send({ message: "Unable to update the service record." });
  }
};

controller.findMileage = async (req, res) => {
  try {
    if (!canManageMileage(req.user)) {
      return res.status(403).send({ message: "You cannot view mileage records." });
    }

    const id = parseInt(req.params.id, 10);

    if (Number.isNaN(id)) {
      return res.status(400).send({ message: "A valid mileage log id is required." });
    }

    const row = await MileageLog.findByPk(id, {
      include: [{ model: Vehicle, required: true }],
    });

    if (!row) {
      return res.status(404).send({ message: `Mileage log with id=${id} not found.` });
    }

    if (!canAccessMileageVehicle(req.user, row.vehicle)) {
      return res.status(403).send({ message: "You cannot access this mileage record." });
    }

    return res.status(200).send({ mileage_log: toMileageJson(row, row.vehicle?.name) });
  } catch (error) {
    logger.error(`Failed to load mileage record: ${error.message}`);
    return res.status(500).send({ message: "Unable to load this mileage record." });
  }
};

controller.findService = async (req, res) => {
  try {
    if (!canManageMileage(req.user)) {
      return res.status(403).send({ message: "You cannot view service records." });
    }

    const id = parseInt(req.params.id, 10);

    if (Number.isNaN(id)) {
      return res.status(400).send({ message: "A valid service log id is required." });
    }

    const row = await ServiceLog.findByPk(id, {
      include: [{ model: Vehicle, required: true }],
    });

    if (!row) {
      return res.status(404).send({ message: `Service log with id=${id} not found.` });
    }

    if (!canAccessMileageVehicle(req.user, row.vehicle)) {
      return res.status(403).send({ message: "You cannot access this service record." });
    }

    return res.status(200).send({ service_log: toServiceJson(row, row.vehicle?.name) });
  } catch (error) {
    logger.error(`Failed to load service record: ${error.message}`);
    return res.status(500).send({ message: "Unable to load this service record." });
  }
};

export default controller;
