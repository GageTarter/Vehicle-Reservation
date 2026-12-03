import { Sequelize } from "sequelize";
import sequelize from "../config/sequelizeInstance.js";
import userModel from "./user.model.js";
import sessionModel from "./session.model.js";
import driverModel from "./driver.model.js";
import destinationModel from "./destination.model.js";
import areaModel from "./area.model.js";
import reservationModel from "./reservation.model.js";
import vehicleModel from "./vehicle.model.js";
import vehicleIssueModel from "./vehicleIssue.model.js";
import mileageLogModel from "./mileageLog.model.js";
import serviceLogModel from "./serviceLog.model.js";
import maintenanceRequestModel from "./maintenanceRequest.model.js";
import areaInstructionModel from "./areaInstruction.model.js";
import emailNotificationModel from "./emailNotification.model.js";

const db = {};
db.Sequelize = Sequelize;
db.sequelize = sequelize;

db.user = userModel(sequelize, Sequelize);
db.session = sessionModel(sequelize, Sequelize);
db.driver = driverModel(sequelize, Sequelize);
db.destination = destinationModel(sequelize, Sequelize);
db.area = areaModel(sequelize, Sequelize);
db.vehicle = vehicleModel(sequelize, Sequelize);
db.reservation = reservationModel(sequelize, Sequelize);
db.vehicleIssue = vehicleIssueModel(sequelize, Sequelize);
db.mileageLog = mileageLogModel(sequelize, Sequelize);
db.serviceLog = serviceLogModel(sequelize, Sequelize);
db.maintenanceRequest = maintenanceRequestModel(sequelize, Sequelize);
db.areaInstruction = areaInstructionModel(sequelize, Sequelize);
db.emailNotification = emailNotificationModel(sequelize, Sequelize);

const assoc = { constraints: false };

db.user.hasMany(db.session, { foreignKey: "userId" });
db.session.belongsTo(db.user, { foreignKey: "userId" });
db.user.hasMany(db.vehicle, { foreignKey: "userId", onDelete: "CASCADE" });
db.vehicle.belongsTo(db.user, { foreignKey: "userId" });

db.user.hasMany(db.reservation, { foreignKey: "requestorUserId", ...assoc });
db.reservation.belongsTo(db.user, { foreignKey: "requestorUserId", ...assoc });

db.driver.hasMany(db.reservation, { foreignKey: "driverId", ...assoc });
db.reservation.belongsTo(db.driver, { foreignKey: "driverId", ...assoc });

db.destination.hasMany(db.reservation, { foreignKey: "destinationId", ...assoc });
db.reservation.belongsTo(db.destination, { foreignKey: "destinationId", ...assoc });

db.vehicle.hasMany(db.reservation, { foreignKey: "vehicleId", ...assoc });
db.reservation.belongsTo(db.vehicle, { foreignKey: "vehicleId", ...assoc });

db.area.hasOne(db.areaInstruction, { foreignKey: "area_id", ...assoc });
db.areaInstruction.belongsTo(db.area, { foreignKey: "area_id", ...assoc });

db.reservation.hasMany(db.emailNotification, { foreignKey: "reservation_id", ...assoc });
db.emailNotification.belongsTo(db.reservation, { foreignKey: "reservation_id", ...assoc });

db.vehicle.hasMany(db.vehicleIssue, { foreignKey: "vehicle_id", ...assoc });
db.vehicleIssue.belongsTo(db.vehicle, { foreignKey: "vehicle_id", ...assoc });

db.reservation.hasMany(db.vehicleIssue, { foreignKey: "reservation_id", ...assoc });
db.vehicleIssue.belongsTo(db.reservation, { foreignKey: "reservation_id", ...assoc });

db.user.hasMany(db.vehicleIssue, { foreignKey: "reported_by", ...assoc });
db.vehicleIssue.belongsTo(db.user, { foreignKey: "reported_by", ...assoc });

db.vehicle.hasMany(db.mileageLog, { foreignKey: "vehicle_id", ...assoc });
db.mileageLog.belongsTo(db.vehicle, { foreignKey: "vehicle_id", ...assoc });

db.vehicle.hasMany(db.serviceLog, { foreignKey: "vehicle_id", ...assoc });
db.serviceLog.belongsTo(db.vehicle, { foreignKey: "vehicle_id", ...assoc });

db.vehicle.hasMany(db.maintenanceRequest, { foreignKey: "vehicle_id", ...assoc });
db.maintenanceRequest.belongsTo(db.vehicle, { foreignKey: "vehicle_id", ...assoc });

db.vehicleIssue.hasMany(db.maintenanceRequest, { foreignKey: "issue_id", ...assoc });
db.maintenanceRequest.belongsTo(db.vehicleIssue, { foreignKey: "issue_id", ...assoc });

export default db;
