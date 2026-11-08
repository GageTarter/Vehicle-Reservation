import routes from "./app/routes/index.js";
import notificationRoutes from "./app/routes/notification.routes.js";
import authRoutes from "./app/routes/auth.routes.js";
import accountRoutes from "./app/routes/account.routes.js";
import checkoutRoutes from "./app/routes/checkout.routes.js";
import issueRoutes from "./app/routes/issue.routes.js";
import maintenanceRoutes from "./app/routes/maintenance.routes.js";
import mileageServiceRoutes from "./app/routes/mileageService.routes.js";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import db from "./app/models/index.js";
import logger from "./app/config/logger.js";
import { runDayBeforeNotifications } from "./app/services/notificationService.js";

const shouldAlterSchema =
  process.env.SEQUELIZE_SYNC_ALTER === "true" ||
  process.env.SEQUELIZE_SYNC_ALTER === "1" ||
  (process.env.NODE_ENV === "development" && process.env.SEQUELIZE_SYNC_ALTER !== "false");

const syncOptions = shouldAlterSchema ? { alter: true } : {};

async function dropTableForeignKeys(tableName) {
  const [rows] = await db.sequelize.query(
    `SELECT CONSTRAINT_NAME AS name
     FROM information_schema.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
    { replacements: [tableName] }
  );

  for (const row of rows) {
    await db.sequelize.query(`ALTER TABLE \`${tableName}\` DROP FOREIGN KEY \`${row.name}\``);
  }
}

async function dropExtraUserUniqueIndexes() {
  const [rows] = await db.sequelize.query(
    `SELECT INDEX_NAME AS name
     FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'users'
       AND INDEX_NAME REGEXP '^(googleId|email)(_[0-9]+)?$'`
  );

  for (const row of rows) {
    await db.sequelize.query(`ALTER TABLE \`users\` DROP INDEX \`${row.name}\``);
  }
}

if (process.env.NODE_ENV !== "test") {
  db.sequelize
    .query("SET FOREIGN_KEY_CHECKS = 0")
    .then(() => dropTableForeignKeys("reservations"))
    .then(() => dropExtraUserUniqueIndexes())
    .then(() => db.sequelize.sync(syncOptions))
    .then(() => db.sequelize.query("SET FOREIGN_KEY_CHECKS = 1"))
    .then(() => {
      if (syncOptions.alter) {
        logger.info("Database sync completed with alter: true.");
      }
    })
    .catch((err) => {
      logger.error(`Database sync failed: ${err.message}`);
      process.exit(1);
    });
}

const app = express();

app.use(morgan("combined", { stream: logger.stream }));

app.use(
  cors({
    origin: "http://localhost:8082",
    credentials: true,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/vehicles", authRoutes);
app.use("/vehicles", accountRoutes);
app.use("/vehicleapi", checkoutRoutes);
app.use("/vehicleapi", issueRoutes);
app.use("/vehicleapi", maintenanceRoutes);
app.use("/vehicleapi", mileageServiceRoutes);
app.use("/api", routes);
app.use("/vehicleapi", notificationRoutes);

const PORT = process.env.PORT || 3200;

if (process.env.NODE_ENV !== "test") {
  app.listen(PORT, () => {
    logger.info(`Speckit App API running on port ${PORT}`);
  });

  const hourMs = 60 * 60 * 1000;
  setInterval(() => {
    runDayBeforeNotifications(new Date()).catch((error) => {
      logger.error(`Day-before notification job failed: ${error.message}`);
    });
  }, hourMs);
}

export { logger };
export default app;
