import { Router } from "express";
import auth from "../controllers/auth.controller.js";
import { authenticate } from "../authorization/authorization.js";

const router = Router();

router.post("/auth/google", auth.googleAuth);
router.post("/auth/role", [authenticate], auth.toggleRole);
router.post("/logout", [authenticate], auth.logout);

export default router;
