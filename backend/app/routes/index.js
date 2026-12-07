import { Router } from "express";
import db from "../models/index.js";

const router = Router();

router.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

router.get("/health/db", async (_req, res) => {
  const report = {};

  async function check(name, run) {
    try {
      await run();
      report[name] = "ok";
    } catch (error) {
      report[name] = error.parent?.sqlMessage || error.message;
    }
  }

  await check("destinations", () => db.destination.findAll({ limit: 1 }));
  await check("reservations", () =>
    db.reservation.findAll({
      limit: 1,
      include: [
        { model: db.vehicle, required: false },
        { model: db.driver, required: false },
      ],
    })
  );
  await check("areas", () => db.area.findAll({ limit: 1 }));
  await check("instructions", () => db.areaInstruction.findAll({ limit: 1 }));

  try {
    const [columns] = await db.sequelize.query("SHOW COLUMNS FROM `reservations`");
    report.reservationColumns = columns.map((column) => column.Field);
  } catch (error) {
    report.reservationColumns = error.parent?.sqlMessage || error.message;
  }

  res.json(report);
});

// Register feature routers here as you implement them, e.g.:
// import authRoutes from "./auth.routes.js";
// router.use("/", authRoutes);

export default router;
