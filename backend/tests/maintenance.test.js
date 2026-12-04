/**
 * Feature 14 — Vehicle Maintenance Management
 * Spec: features/feature-14-Vehicle Maintenance Management.md
 */
import app from "../server.js";
import db from "../app/models/index.js";
import { approvedDriverFields, destinationFields } from "./catalogueFixtures.js";
import { syncTestDatabase } from "./helpers.js";
import { createReservation } from "./issuesHelpers.js";
import {
  createIssue,
  createMaintenanceRequest,
  createUser,
  createVehicle,
  getRequests,
  getReturnedVehicles,
  getVehicleMaintenance,
  patchStatus,
  postRequest,
  sessionTokenFor,
} from "./maintenanceHelpers.js";

async function maintenanceWorld() {
  const maintenance = await createUser({ role: "maintenance", area_id: 1 });
  const inAreaVehicle = await createVehicle({ area_id: 1, name: "Van 4" });
  const outAreaVehicle = await createVehicle({ area_id: 2, name: "Truck 9" });
  const inAreaRequest = await createMaintenanceRequest({
    vehicle_id: inAreaVehicle.id,
    description: "Brake inspection needed.",
    status: "Open",
  });
  const outAreaRequest = await createMaintenanceRequest({
    vehicle_id: outAreaVehicle.id,
    description: "Oil leak in another area.",
    status: "Open",
  });

  return {
    maintenance,
    inAreaVehicle,
    outAreaVehicle,
    inAreaRequest,
    outAreaRequest,
    token: await sessionTokenFor(maintenance),
  };
}

describe("Feature 14 — Vehicle Maintenance Management", () => {
  beforeEach(async () => {
    await syncTestDatabase();
  });

  afterAll(async () => {
    await db.sequelize.close();
  });

  describe("US-14.1 — View maintenance requests", () => {
    it("Maintenance user views authorized maintenance requests", async () => {
      const { token, inAreaRequest, inAreaVehicle } = await maintenanceWorld();

      const res = await getRequests(app, token);

      expect(res.status).toBe(200);
      const found = res.body.find(
        (row) => row.maintenance_request_id === inAreaRequest.maintenance_request_id
      );
      expect(found).toBeTruthy();
      expect(found.vehicle_id).toBe(inAreaVehicle.id);
      expect(found.description).toBe("Brake inspection needed.");
      expect(found.status).toBe("Open");
    });

    it("Area administrator views maintenance requests", async () => {
      const { inAreaRequest, outAreaRequest } = await maintenanceWorld();
      const areaAdmin = await createUser({ role: "area_admin", area_id: 1 });
      const token = await sessionTokenFor(areaAdmin);

      const res = await getRequests(app, token);

      expect(res.status).toBe(200);
      const ids = res.body.map((row) => row.maintenance_request_id);
      expect(ids).toContain(inAreaRequest.maintenance_request_id);
      expect(ids).not.toContain(outAreaRequest.maintenance_request_id);
    });

    it("No maintenance requests are available", async () => {
      const maintenance = await createUser({ role: "maintenance", area_id: 1 });
      const token = await sessionTokenFor(maintenance);

      const res = await getRequests(app, token);

      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });
  });

  describe("US-14.2 — Create a maintenance request", () => {
    it("Maintenance user creates a maintenance request", async () => {
      const { token, inAreaVehicle } = await maintenanceWorld();

      const res = await postRequest(app, token, {
        vehicle_id: inAreaVehicle.id,
        description: "Vehicle needs inspection because of an engine warning light.",
      });

      expect(res.status).toBe(201);
      expect(res.body.message).toBe("Maintenance request created successfully.");
      expect(res.body.maintenance_request.vehicle_id).toBe(inAreaVehicle.id);
      expect(res.body.maintenance_request.status).toBe("Open");
    });

    it("Maintenance user creates a request linked to an issue", async () => {
      const { token, inAreaVehicle } = await maintenanceWorld();
      const issue = await createIssue({ vehicle_id: inAreaVehicle.id });

      const res = await postRequest(app, token, {
        vehicle_id: inAreaVehicle.id,
        issue_id: issue.issue_id,
        description: "Inspect the reported engine warning.",
      });

      expect(res.status).toBe(201);
      expect(res.body.maintenance_request.vehicle_id).toBe(inAreaVehicle.id);
      expect(res.body.maintenance_request.issue_id).toBe(issue.issue_id);
    });

    it("Maintenance user creates a request without an issue", async () => {
      const { token, inAreaVehicle } = await maintenanceWorld();

      const res = await postRequest(app, token, {
        vehicle_id: inAreaVehicle.id,
        description: "Routine inspection.",
      });

      expect(res.status).toBe(201);
      expect(res.body.maintenance_request.issue_id).toBeNull();
    });

    it("Maintenance user submits a request without a description", async () => {
      const { token, inAreaVehicle } = await maintenanceWorld();
      const before = await getRequests(app, token);

      const res = await postRequest(app, token, {
        vehicle_id: inAreaVehicle.id,
        description: "",
      });

      expect(res.status).toBe(400);
      const after = await getRequests(app, token);
      expect(after.body.length).toBe(before.body.length);
    });

    it("Maintenance user selects a vehicle that does not exist", async () => {
      const { token } = await maintenanceWorld();
      const before = await getRequests(app, token);

      const res = await postRequest(app, token, {
        vehicle_id: 99999,
        description: "Inspect missing vehicle.",
      });

      expect(res.status).toBe(404);
      const after = await getRequests(app, token);
      expect(after.body.length).toBe(before.body.length);
    });

    it("Maintenance user selects an issue belonging to another vehicle", async () => {
      const { token, inAreaVehicle, outAreaVehicle } = await maintenanceWorld();
      const otherIssue = await createIssue({ vehicle_id: outAreaVehicle.id });
      const before = await getRequests(app, token);

      const res = await postRequest(app, token, {
        vehicle_id: inAreaVehicle.id,
        issue_id: otherIssue.issue_id,
        description: "Mismatched issue.",
      });

      expect(res.status).toBe(409);
      const after = await getRequests(app, token);
      expect(after.body.length).toBe(before.body.length);
    });

    it("Maintenance user cannot create a second request for the same issue", async () => {
      const { token, inAreaVehicle } = await maintenanceWorld();
      const issue = await createIssue({
        vehicle_id: inAreaVehicle.id,
        reported_by: 1,
        issue_type: "Steering problem",
        description: "The steering is tight",
      });
      await createMaintenanceRequest({
        vehicle_id: inAreaVehicle.id,
        issue_id: issue.issue_id,
        description: "Steering problem: The steering is tight",
        status: "Completed",
      });

      const res = await postRequest(app, token, {
        vehicle_id: inAreaVehicle.id,
        issue_id: issue.issue_id,
        description: "Steering problem: The steering is tight",
      });

      expect(res.status).toBe(409);
      expect(res.body.message).toContain("already exists");
    });
  });

  describe("US-14.3 — Update maintenance request status", () => {
    it("Maintenance user updates a request to In Progress", async () => {
      const { token, inAreaRequest } = await maintenanceWorld();

      const res = await patchStatus(
        app,
        token,
        inAreaRequest.maintenance_request_id,
        "In Progress"
      );

      expect(res.status).toBe(200);
      expect(res.body.maintenance_request.status).toBe("In Progress");
    });

    it("Maintenance user completes a maintenance request", async () => {
      const { token, inAreaRequest } = await maintenanceWorld();
      await patchStatus(app, token, inAreaRequest.maintenance_request_id, "In Progress");

      const res = await patchStatus(
        app,
        token,
        inAreaRequest.maintenance_request_id,
        "Completed"
      );

      expect(res.status).toBe(200);
      expect(res.body.maintenance_request.status).toBe("Completed");
    });

    it("Completing maintenance adds a line to the reservation return history", async () => {
      const { token, inAreaVehicle } = await maintenanceWorld();
      const requestor = await createUser({ role: "user", area_id: null });
      const reservation = await createReservation({
        requestorUserId: requestor.id,
        vehicleId: inAreaVehicle.id,
        status: "awaiting_vehicle",
        return_history:
          "Dec 3, 2026 · 12:40 — Van 4 — Steering Problems: Hard to turn.",
      });
      const issue = await createIssue({
        vehicle_id: inAreaVehicle.id,
        reservation_id: reservation.id,
        reported_by: requestor.id,
        issue_type: "Steering Problems",
        description: "Hard to turn.",
        status: "Open",
      });
      const request = await createMaintenanceRequest({
        vehicle_id: inAreaVehicle.id,
        issue_id: issue.issue_id,
        description: "Replaced steering fluid.",
        status: "In Progress",
      });

      const res = await patchStatus(
        app,
        token,
        request.maintenance_request_id,
        "Completed"
      );

      expect(res.status).toBe(200);
      await reservation.reload();
      expect(reservation.return_history).toContain(
        "Dec 3, 2026 · 12:40 — Van 4 — Steering Problems: Hard to turn."
      );
      expect(reservation.return_history).toContain("Maintenance completed");
      expect(reservation.return_history).not.toContain(
        "Maintenance completed: Replaced steering fluid."
      );
      expect(reservation.return_history).not.toContain(
        "Solved: Steering Problems: Hard to turn."
      );

      await issue.reload();
      expect(issue.status).toBe("Resolved");
    });

    it("User submits an invalid maintenance status", async () => {
      const { token, inAreaRequest } = await maintenanceWorld();

      const res = await patchStatus(
        app,
        token,
        inAreaRequest.maintenance_request_id,
        "Done"
      );

      expect(res.status).toBe(400);
      const check = await getRequests(app, token);
      const found = check.body.find(
        (row) => row.maintenance_request_id === inAreaRequest.maintenance_request_id
      );
      expect(found.status).toBe("Open");
    });

    it("Unauthorized user attempts to update a maintenance request", async () => {
      const { inAreaRequest } = await maintenanceWorld();
      const requestor = await createUser({ role: "requestor" });
      const token = await sessionTokenFor(requestor);

      const res = await patchStatus(
        app,
        token,
        inAreaRequest.maintenance_request_id,
        "Completed"
      );

      expect(res.status).toBe(403);
      const admin = await createUser({ role: "maintenance", area_id: 1 });
      const adminToken = await sessionTokenFor(admin);
      const check = await getRequests(app, adminToken);
      const found = check.body.find(
        (row) => row.maintenance_request_id === inAreaRequest.maintenance_request_id
      );
      expect(found.status).toBe("Open");
    });
  });

  describe("US-14.4 — View vehicle maintenance information", () => {
    it("Maintenance user views maintenance requests for a vehicle", async () => {
      const { token, inAreaVehicle, inAreaRequest } = await maintenanceWorld();

      const res = await getVehicleMaintenance(app, token, inAreaVehicle.id);

      expect(res.status).toBe(200);
      const found = res.body.find(
        (row) => row.maintenance_request_id === inAreaRequest.maintenance_request_id
      );
      expect(found).toBeTruthy();
      expect(found.description).toBe("Brake inspection needed.");
      expect(found.status).toBe("Open");
    });

    it("Maintenance user sees a returned vehicle in their area", async () => {
      const { token, maintenance, inAreaVehicle, outAreaVehicle } = await maintenanceWorld();
      const requestor = await createUser({ role: "user", area_id: null });
      const driver = await db.driver.create(approvedDriverFields());
      const destination = await db.destination.create(destinationFields());
      const trip = {
        requestorUserId: requestor.id,
        driverId: driver.id,
        destinationId: destination.id,
        startAt: new Date("2026-12-03T09:00:00"),
        endAt: new Date("2026-12-03T17:00:00"),
        passengerCount: 1,
      };

      await db.reservation.create({
        ...trip,
        status: "awaiting_vehicle",
        vehicleId: inAreaVehicle.id,
        return_history: "Dec 2, 2026 · 12:49 — Van 4 — Faulty brakes: will not stop",
      });
      await db.reservation.create({
        ...trip,
        status: "Returned",
        vehicleId: outAreaVehicle.id,
      });
      await db.reservation.create({
        ...trip,
        status: "reserved",
        vehicleId: inAreaVehicle.id,
      });
      const steeringVehicle = await createVehicle({ area_id: 1, name: "2012 VOLVO S60" });
      await createIssue({
        vehicle_id: steeringVehicle.id,
        reservation_id: null,
        reported_by: requestor.id,
        issue_type: "Steering problem",
        description: "it has an issue",
        status: "Open",
      });

      const res = await getReturnedVehicles(app, token);

      expect(res.status).toBe(200);
      const names = res.body.map((vehicle) => vehicle.name);
      expect(names).toContain("2012 VOLVO S60");
      expect(names).toContain(outAreaVehicle.name);
      expect(res.body.find((row) => row.name === "2012 VOLVO S60").return_history).toContain(
        "Steering problem"
      );
      expect(res.body.map((vehicle) => vehicle.id)).not.toContain(inAreaVehicle.id);
      expect(maintenance.area_id).toBe(1);
    });

    it("Maintenance user sees a returned vehicle needing preventive maintenance", async () => {
      const { token } = await maintenanceWorld();
      const requestor = await createUser({ role: "user", area_id: null });
      const vehicle = await createVehicle({ area_id: 1, name: "2012 VOLVO S60" });
      const driver = await db.driver.create(approvedDriverFields());
      const destination = await db.destination.create(destinationFields());

      await db.reservation.create({
        requestorUserId: requestor.id,
        driverId: driver.id,
        destinationId: destination.id,
        startAt: new Date("2026-12-03T09:00:00"),
        endAt: new Date("2026-12-03T17:00:00"),
        passengerCount: 1,
        status: "Returned",
        vehicleId: vehicle.id,
        return_datetime: new Date("2026-12-03T18:00:00"),
        return_history:
          "Dec 3, 2026 · 19:16 — 2026 Mercedes CX56 · ID 3 — Steering problem: The steering is tight\n" +
          "Dec 3, 2026 · 20:26 — 2026 Mercedes CX56 · ID 3 — Maintenance completed",
      });

      const res = await getReturnedVehicles(app, token);
      const found = res.body.find((row) => row.id === vehicle.id);

      expect(res.status).toBe(200);
      expect(found).toBeTruthy();
      expect(found.reservation_status).toBe("Returned");
      expect(found.return_history).toContain("Preventive maintenance check");
      expect(found.return_history).toContain(`ID ${vehicle.id}`);
    });

    it("Returned vehicle stays available until preventive maintenance is completed", async () => {
      const { token } = await maintenanceWorld();
      const requestor = await createUser({ role: "user", area_id: null });
      const vehicle = await createVehicle({ area_id: 1, name: "Preventive Van" });
      const driver = await db.driver.create(approvedDriverFields());
      const destination = await db.destination.create(destinationFields());

      await db.reservation.create({
        requestorUserId: requestor.id,
        driverId: driver.id,
        destinationId: destination.id,
        startAt: new Date("2026-12-03T09:00:00"),
        endAt: new Date("2026-12-03T17:00:00"),
        passengerCount: 1,
        status: "Returned",
        vehicleId: vehicle.id,
        return_datetime: new Date("2026-12-03T18:00:00"),
      });
      await createMaintenanceRequest({
        vehicle_id: vehicle.id,
        description: `Preventive maintenance check · ${vehicle.name} · ID ${vehicle.id}`,
        status: "Open",
      });

      const whileOpen = await getReturnedVehicles(app, token);
      expect(whileOpen.body.find((row) => row.id === vehicle.id)).toBeTruthy();
      expect(whileOpen.body.find((row) => row.id === vehicle.id).return_history).toContain(
        "in progress"
      );

      const created = await postRequest(app, token, {
        vehicle_id: vehicle.id,
        description: `Preventive maintenance check · ${vehicle.name} · ID ${vehicle.id}`,
      });
      expect(created.status).toBe(200);
      expect(created.body.message).toContain("already exists");
    });

    it("Completing preventive maintenance removes the returned vehicle from the queue", async () => {
      const { token } = await maintenanceWorld();
      const requestor = await createUser({ role: "user", area_id: null });
      const vehicle = await createVehicle({ area_id: 1, name: "2012 VOLVO S60" });
      const driver = await db.driver.create(approvedDriverFields());
      const destination = await db.destination.create(destinationFields());
      const reservation = await db.reservation.create({
        requestorUserId: requestor.id,
        driverId: driver.id,
        destinationId: destination.id,
        startAt: new Date("2026-12-03T09:00:00"),
        endAt: new Date("2026-12-03T17:00:00"),
        passengerCount: 1,
        status: "Returned",
        vehicleId: vehicle.id,
        return_datetime: new Date("2026-12-03T18:00:00"),
        return_history:
          "Dec 3, 2026 · 19:16 — 2026 Mercedes CX56 · ID 3 — Steering problem: tight\n" +
          "Dec 3, 2026 · 20:26 — 2026 Mercedes CX56 · ID 3 — Maintenance completed",
      });
      const request = await createMaintenanceRequest({
        vehicle_id: vehicle.id,
        description: `Preventive maintenance check · ${vehicle.name} · ID ${vehicle.id}`,
        status: "In Progress",
      });

      const res = await patchStatus(app, token, request.maintenance_request_id, "Completed");

      expect(res.status).toBe(200);
      await reservation.reload();
      expect(reservation.return_history).toContain("2012 VOLVO S60 · ID");
      expect(reservation.return_history).toContain("Maintenance completed");

      const queue = await getReturnedVehicles(app, token);
      expect(queue.body.find((row) => row.id === vehicle.id)).toBeFalsy();
    });

    it("Maintenance user sees an unsafe issue after the vehicle is returned", async () => {
      const { token } = await maintenanceWorld();
      const requestor = await createUser({ role: "user", area_id: null });
      const vehicle = await createVehicle({ area_id: 1, name: "Van 12" });
      const driver = await db.driver.create(approvedDriverFields());
      const destination = await db.destination.create(destinationFields());
      const issue = await createIssue({
        vehicle_id: vehicle.id,
        reservation_id: null,
        reported_by: requestor.id,
        issue_type: "Faulty brakes",
        description: "Issue",
        status: "Open",
      });

      await createMaintenanceRequest({
        vehicle_id: vehicle.id,
        description: "Earlier repair.",
        status: "Completed",
      });
      await createMaintenanceRequest({
        vehicle_id: vehicle.id,
        description: "Unrelated open work.",
        status: "Open",
      });
      await db.reservation.create({
        requestorUserId: requestor.id,
        driverId: driver.id,
        destinationId: destination.id,
        startAt: new Date("2026-12-03T09:00:00"),
        endAt: new Date("2026-12-03T17:00:00"),
        passengerCount: 1,
        status: "awaiting_vehicle",
        vehicleId: vehicle.id,
        return_history: "Dec 3, 2026 · 12:40 — Van 12 — Faulty brakes: Issue",
      });

      const res = await getReturnedVehicles(app, token);
      const found = res.body.find((row) => row.id === vehicle.id);

      expect(res.status).toBe(200);
      expect(found).toBeTruthy();
      expect(found.issue_id).toBe(issue.issue_id);
      expect(found.reservation_status).toBe("unsafe_issue");
      expect(found.return_history).toContain("Faulty brakes");
    });

    it("Vehicle has no maintenance requests", async () => {
      const { token } = await maintenanceWorld();
      const emptyVehicle = await createVehicle({ area_id: 1 });

      const res = await getVehicleMaintenance(app, token, emptyVehicle.id);

      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });
  });
});
