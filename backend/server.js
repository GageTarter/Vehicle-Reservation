import routes from "./app/routes/index.js";
import mileageServiceRoutes from "./app/routes/mileageService.routes.js";
import issueRoutes from "./app/routes/issue.routes.js";
import maintenanceRoutes from "./app/routes/maintenance.routes.js";
import authRoutes from "./app/routes/auth.routes.js";
import accountRoutes from "./app/routes/account.routes.js";
import checkoutRoutes from "./app/routes/checkout.routes.js";
import reservationRoutes from "./app/routes/reservation.routes.js";
import vehicleRoutes from "./app/routes/vehicle.routes.js";
import driverRoutes from "./app/routes/driver.routes.js";
import destinationRoutes from "./app/routes/destination.routes.js";
import areaRoutes from "./app/routes/area.routes.js";
import notificationRoutes from "./app/routes/notification.routes.js";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import db from "./app/models/index.js";
import logger from "./app/config/logger.js";
import { runDayBeforeNotifications } from "./app/services/notificationService.js";

const alterFlag = process.env.SEQUELIZE_SYNC_ALTER;
const shouldAlterSchema =
  alterFlag === "true" ||
  alterFlag === "1" ||
  (alterFlag !== "false" && alterFlag !== "0");

const syncOptions = shouldAlterSchema ? { alter: true } : {};

async function dropNumberedUniqueIndexes(table, namePattern) {
  const [tables] = await db.sequelize.query("SHOW TABLES");
  const hasTable = tables.some((row) => Object.values(row)[0] === table);

  if (!hasTable) {
    return;
  }

  const [indexes] = await db.sequelize.query(`SHOW INDEX FROM \`${table}\``);
  const seen = new Set();

  for (const index of indexes) {
    if (
      index.Non_unique !== 0 ||
      index.Key_name === "PRIMARY" ||
      seen.has(index.Key_name) ||
      !namePattern.test(index.Key_name)
    ) {
      continue;
    }

    seen.add(index.Key_name);
    await db.sequelize.query(`ALTER TABLE \`${table}\` DROP INDEX \`${index.Key_name}\``);
  }
}

async function dropExtraUniqueIndexes() {
  await dropNumberedUniqueIndexes("users", /^(googleId|email)(_\d+)?$/);
  await dropNumberedUniqueIndexes("destinations", /^(name)_\d+$/);
  await dropNumberedUniqueIndexes("areas", /^(name|areas_name)_\d+$/);
}

async function addMissingColumns() {
  const queryInterface = db.sequelize.getQueryInterface();
  const [tables] = await db.sequelize.query("SHOW TABLES");
  const tableNames = new Set(tables.map((row) => Object.values(row)[0]));
  const models = Object.values(db).filter((value) => value?.rawAttributes);

  for (const model of models) {
    const table = model.getTableName();
    const tableName = typeof table === "string" ? table : table.tableName;

    if (!tableNames.has(tableName)) {
      continue;
    }

    const [columns] = await db.sequelize.query(`SHOW COLUMNS FROM \`${tableName}\``);
    const existing = new Set(columns.map((column) => column.Field));

    for (const attribute of Object.values(model.rawAttributes)) {
      const columnName = attribute.field || attribute.fieldName;

      if (!attribute.type || attribute.type.key === "VIRTUAL" || !columnName || existing.has(columnName)) {
        continue;
      }

      await queryInterface.addColumn(tableName, columnName, {
        type: attribute.type,
        allowNull: true,
      });
      existing.add(columnName);
      logger.info(`Added missing column ${tableName}.${columnName}.`);
    }
  }
}

async function repairSchema() {
  try {
    await db.sequelize.query("SET FOREIGN_KEY_CHECKS = 0");
    await dropExtraUniqueIndexes();
  } catch (error) {
    logger.error(`Could not drop extra indexes: ${error.message}`);
  }

  try {
    await db.sequelize.sync(syncOptions);
    logger.info(syncOptions.alter ? "Database sync completed with alter: true." : "Database sync completed.");
  } catch (error) {
    logger.error(`Database sync failed: ${error.message}`);
  }

  try {
    await addMissingColumns();
  } catch (error) {
    logger.error(`Could not add missing columns: ${error.message}`);
  }

  try {
    await db.sequelize.query("SET FOREIGN_KEY_CHECKS = 1");
  } catch (error) {
    logger.error(`Could not restore foreign key checks: ${error.message}`);
  }
}

if (process.env.NODE_ENV !== "test") {
  repairSchema();
}

const app = express();

app.use(morgan("combined", { stream: logger.stream }));

const allowedOrigins = (process.env.CORS_ORIGINS || "http://localhost:8082")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/vehicles", authRoutes);
app.use("/vehicles", accountRoutes);
app.use("/vehicles", reservationRoutes);
app.use("/fleets", vehicleRoutes);
app.use("/driverapi", driverRoutes);
app.use("/destinationapi", destinationRoutes);
app.use("/areaapi", areaRoutes);
app.use("/api", routes);
app.use("/vehicleapi", issueRoutes);
app.use("/api/vehicleapi", issueRoutes);
app.use("/vehicleapi", maintenanceRoutes);
app.use("/api/vehicleapi", maintenanceRoutes);
app.use("/vehicleapi", mileageServiceRoutes);
app.use("/api/vehicleapi", mileageServiceRoutes);
app.use("/vehicleapi", checkoutRoutes);
app.use("/api/vehicleapi", checkoutRoutes);
app.use("/vehicleapi", notificationRoutes);

const PORT = process.env.PORT || 3200;

if (process.env.NODE_ENV !== "test") {
  process.on("unhandledRejection", (error) => {
    logger.error(`Unhandled rejection: ${error?.message || error}`);
  });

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
