import { Router } from "express";
import reservation from "../controllers/reservation.controller.js";
import pickupNotices from "../controllers/pickupNotice.controller.js";
import { authenticate, requireAdmin } from "../authorization/authorization.js";

const router = Router();

router.get("/drivers", [authenticate], reservation.listDrivers);
router.get("/destinations", [authenticate], reservation.listDestinations);
router.get("/reservations", [authenticate], reservation.findAll);
router.post("/reservations", [authenticate], reservation.create);
router.get("/reservations/pre-trip-notices", [authenticate, requireAdmin], pickupNotices.preview);
router.post("/reservations/pre-trip-notices", [authenticate, requireAdmin], pickupNotices.send);
router.get("/reservations/calendar", [authenticate, requireAdmin], reservation.calendar);
router.post("/reservations/:id/cancel", [authenticate], reservation.cancel);
router.put("/reservations/:id/assignment", [authenticate], reservation.assign);
router.get("/reservations/:id", [authenticate], reservation.findOne);
router.put("/reservations/:id", [authenticate], reservation.update);

export default router;
