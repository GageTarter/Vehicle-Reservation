import { Sequelize } from "sequelize";
import sequelize from "../config/sequelizeInstance.js";
import userModel from "./user.model.js";
import sessionModel from "./session.model.js";
import areaModel from "./area.model.js";
import vehicleModel from "./vehicle.model.js";
import reservationModel from "./reservation.model.js";
import areaInstructionModel from "./areaInstruction.model.js";
import emailNotificationModel from "./emailNotification.model.js";
import vehicleIssueModel from "./vehicleIssue.model.js";
import maintenanceRequestModel from "./maintenanceRequest.model.js";
import mileageLogModel from "./mileageLog.model.js";
import serviceLogModel from "./serviceLog.model.js";

const db = {};
db.Sequelize = Sequelize;
db.sequelize = sequelize;

db.user = userModel(sequelize, Sequelize);
db.session = sessionModel(sequelize, Sequelize);
db.area = areaModel(sequelize, Sequelize);
db.vehicle = vehicleModel(sequelize, Sequelize);
db.reservation = reservationModel(sequelize, Sequelize);
db.areaInstruction = areaInstructionModel(sequelize, Sequelize);
db.emailNotification = emailNotificationModel(sequelize, Sequelize);
db.vehicleIssue = vehicleIssueModel(sequelize, Sequelize);
db.maintenanceRequest = maintenanceRequestModel(sequelize, Sequelize);
db.mileageLog = mileageLogModel(sequelize, Sequelize);
db.serviceLog = serviceLogModel(sequelize, Sequelize);

const assoc = { constraints: false };

db.user.hasMany(db.session, { foreignKey: "userId", ...assoc });
db.session.belongsTo(db.user, { foreignKey: "userId", ...assoc });

db.area.hasMany(db.vehicle, { foreignKey: "area_id", ...assoc });
db.vehicle.belongsTo(db.area, { foreignKey: "area_id", ...assoc });

db.area.hasOne(db.areaInstruction, { foreignKey: "area_id", ...assoc });
db.areaInstruction.belongsTo(db.area, { foreignKey: "area_id", ...assoc });

db.user.hasMany(db.reservation, {
  foreignKey: "requester_id",
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
  ...assoc,
});
db.reservation.belongsTo(db.user, {
  foreignKey: "requester_id",
  onDelete: "CASCADE",
  onUpdate: "CASCADE",
  ...assoc,
});

db.vehicle.hasMany(db.reservation, { foreignKey: "vehicle_id", ...assoc });
db.reservation.belongsTo(db.vehicle, { foreignKey: "vehicle_id", ...assoc });

db.reservation.hasMany(db.emailNotification, { foreignKey: "reservation_id", ...assoc });
db.emailNotification.belongsTo(db.reservation, { foreignKey: "reservation_id", ...assoc });

db.vehicle.hasMany(db.vehicleIssue, { foreignKey: "vehicle_id", ...assoc });
db.vehicleIssue.belongsTo(db.vehicle, { foreignKey: "vehicle_id", ...assoc });

db.reservation.hasMany(db.vehicleIssue, { foreignKey: "reservation_id", ...assoc });
db.vehicleIssue.belongsTo(db.reservation, { foreignKey: "reservation_id", ...assoc });

db.user.hasMany(db.vehicleIssue, { foreignKey: "reported_by", ...assoc });
db.vehicleIssue.belongsTo(db.user, { foreignKey: "reported_by", ...assoc });

db.vehicle.hasMany(db.maintenanceRequest, { foreignKey: "vehicle_id", ...assoc });
db.maintenanceRequest.belongsTo(db.vehicle, { foreignKey: "vehicle_id", ...assoc });

db.vehicleIssue.hasMany(db.maintenanceRequest, { foreignKey: "issue_id", ...assoc });
db.maintenanceRequest.belongsTo(db.vehicleIssue, { foreignKey: "issue_id", ...assoc });

db.vehicle.hasMany(db.mileageLog, { foreignKey: "vehicle_id", ...assoc });
db.mileageLog.belongsTo(db.vehicle, { foreignKey: "vehicle_id", ...assoc });

db.vehicle.hasMany(db.serviceLog, { foreignKey: "vehicle_id", ...assoc });
db.serviceLog.belongsTo(db.vehicle, { foreignKey: "vehicle_id", ...assoc });

export default db;
