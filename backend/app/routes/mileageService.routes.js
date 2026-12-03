import { Router } from "express";
import { authenticate } from "../authorization/authorization.js";
import controller from "../controllers/mileageService.controller.js";

const router = Router();

router.get("/mileage-vehicles", [authenticate], controller.listVehicles);
router.get("/vehicles/:id/mileage", [authenticate], controller.listMileage);
router.post("/vehicles/:id/mileage", [authenticate], controller.createMileage);
router.get("/vehicles/:id/service-logs", [authenticate], controller.listService);
router.post("/vehicles/:id/service-logs", [authenticate], controller.createService);
router.get("/mileage-logs/:id", [authenticate], controller.findMileage);
router.patch("/mileage-logs/:id", [authenticate], controller.updateMileage);
router.get("/service-logs/:id", [authenticate], controller.findService);
router.patch("/service-logs/:id", [authenticate], controller.updateService);

export default router;
