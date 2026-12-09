import db from "../models/index.js";

const { Op } = db.Sequelize;
const Vehicle = db.vehicle;
const Reservation = db.reservation;
const VehicleIssue = db.vehicleIssue;

function historyStamp(date) {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (part) => String(part).padStart(2, "0");

  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} · ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function findReservationForIssue(issue) {
  if (issue?.reservation_id) {
    const byId = await Reservation.findByPk(issue.reservation_id, {
      include: [{ model: Vehicle, required: false }],
    });

    if (byId) {
      return byId;
    }
  }

  if (issue?.vehicle_id) {
    const byVehicle = await Reservation.findOne({
      where: {
        vehicleId: issue.vehicle_id,
        return_history: { [Op.ne]: null },
      },
      include: [{ model: Vehicle, required: false }],
      order: [["id", "DESC"]],
    });

    if (byVehicle) {
      return byVehicle;
    }
  }

  if (!issue) {
    return null;
  }

  const marker = `${issue.issue_type}: ${issue.description}`;
  const candidates = await Reservation.findAll({
    where: { return_history: { [Op.ne]: null } },
    include: [{ model: Vehicle, required: false }],
    order: [["id", "DESC"]],
    limit: 50,
  });

  return candidates.find((row) => String(row.return_history).includes(marker)) || null;
}

async function findReservationForMaintenance(request) {
  if (request.issue_id) {
    const issue = await VehicleIssue.findByPk(request.issue_id);
    const fromIssue = await findReservationForIssue(issue);

    if (fromIssue) {
      return fromIssue;
    }
  }

  if (!request.vehicle_id) {
    return null;
  }

  const vehicleName = request.vehicle?.name;
  const withHistory = await Reservation.findAll({
    where: { return_history: { [Op.ne]: null } },
    include: [{ model: Vehicle, required: false }],
    order: [["id", "DESC"]],
    limit: 50,
  });

  const matchedHistory =
    withHistory.find((row) => row.vehicleId === request.vehicle_id) ||
    (vehicleName
      ? withHistory.find((row) => String(row.return_history).includes(vehicleName))
      : null) ||
    (request.description
      ? withHistory.find((row) => String(row.return_history).includes(String(request.description)))
      : null);

  if (matchedHistory) {
    return matchedHistory;
  }

  return Reservation.findOne({
    where: { vehicleId: request.vehicle_id },
    include: [{ model: Vehicle, required: false }],
    order: [["id", "DESC"]],
  });
}

function vehicleHistoryLabel(name, vehicleId) {
  if (name && vehicleId) {
    return `${name} · ID ${vehicleId}`;
  }

  if (name) {
    return name;
  }

  if (vehicleId) {
    return `Vehicle · ID ${vehicleId}`;
  }

  return "Vehicle";
}

async function appendReturnHistoryLine(reservation, vehicleLabel, note) {
  if (!reservation) {
    return;
  }

  // Match this vehicle + note only — another car's "Maintenance completed"
  // on the same trip must not block this line.
  const marker = `${vehicleLabel} — ${note}`;

  if (String(reservation.return_history || "").includes(marker)) {
    return;
  }

  const line = `${historyStamp(new Date())} — ${marker}`;
  const returnHistory = reservation.return_history
    ? `${reservation.return_history}\n${line}`
    : line;

  await reservation.update({ return_history: returnHistory });
}

export async function appendSolvedReturnHistory(issue) {
  const reservation = await findReservationForIssue(issue);

  if (!reservation) {
    return;
  }

  const marker = `${issue.issue_type}: ${issue.description}`;
  const note = `Solved: ${marker}`;
  const vehicleId = issue.vehicle_id || reservation.vehicleId || reservation.vehicle?.id;
  const vehicleName =
    issue.vehicle?.name ||
    reservation.vehicle?.name ||
    (vehicleId ? `Vehicle ${vehicleId}` : "Vehicle");

  await appendReturnHistoryLine(
    reservation,
    vehicleHistoryLabel(vehicleName, vehicleId),
    note
  );
}

export async function appendMaintenanceCompletedReturnHistory(request) {
  const reservation = await findReservationForMaintenance(request);

  if (!reservation) {
    return;
  }

  const vehicleId = request.vehicle_id || reservation.vehicleId || reservation.vehicle?.id;
  const vehicleName =
    request.vehicle?.name ||
    reservation.vehicle?.name ||
    (vehicleId ? `Vehicle ${vehicleId}` : "Vehicle");

  await appendReturnHistoryLine(
    reservation,
    vehicleHistoryLabel(vehicleName, vehicleId),
    "Maintenance completed"
  );
}
