import db from "../models/index.js";

const User = db.user;
const Session = db.session;
const Area = db.area;

const ROLES = new Set(["user", "admin", "area_admin", "maintenance"]);
const AREA_ROLES = new Set(["area_admin"]);
const AREA_REQUIRED = "Choose an area for an area admin.";

const exports = {};

async function accountPayload(user) {
  const area = user.area_id == null ? null : await Area.findByPk(user.area_id);

  return {
    userId: user.id,
    email: user.email,
    fName: user.fName,
    lName: user.lName,
    role: user.role,
    area_id: user.area_id ?? null,
    areaName: area?.name ?? null,
  };
}

function namesAreText(body) {
  return typeof body?.fName === "string" && typeof body?.lName === "string";
}

exports.findMe = async (req, res) => {
  const user = await User.findByPk(req.user.id);

  if (!user) {
    return res.status(401).send({ message: "Unauthorized! Invalid or expired token." });
  }

  return res.status(200).send(await accountPayload(user));
};

exports.updateMe = async (req, res) => {
  if (!namesAreText(req.body)) {
    return res.status(400).send({ message: "First and last name must be text." });
  }

  const user = await User.findByPk(req.user.id);

  if (!user) {
    return res.status(401).send({ message: "Unauthorized! Invalid or expired token." });
  }

  await user.update({ fName: req.body.fName, lName: req.body.lName });
  return res.status(200).send(await accountPayload(user));
};

exports.findAll = async (_req, res) => {
  const rows = await User.findAll({ order: [["email", "ASC"]] });

  return res.status(200).send(await Promise.all(rows.map(accountPayload)));
};

exports.updateRole = async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id < 1 || String(req.params.id) !== String(id)) {
    return res.status(404).send({ message: `User with id=${req.params.id} not found.` });
  }

  if (!ROLES.has(req.body?.role)) {
    return res.status(400).send({ message: "Role must be user, admin, area_admin, or maintenance." });
  }

  const user = await User.findByPk(id);

  if (!user) {
    return res.status(404).send({ message: `User with id=${id} not found.` });
  }

  let areaId = null;

  if (AREA_ROLES.has(req.body.role)) {
    const requested = Number(req.body.area_id);
    const area = Number.isInteger(requested) && requested > 0 ? await Area.findByPk(requested) : null;

    if (!area) {
      return res.status(400).send({ message: AREA_REQUIRED });
    }

    areaId = area.id;
  }

  await user.update({ role: req.body.role, area_id: areaId });
  return res.status(200).send(await accountPayload(user));
};

exports.deleteMe = async (req, res) => {
  await Session.destroy({ where: { userId: req.user.id } });
  await User.destroy({ where: { id: req.user.id } });
  return res.status(200).send({ message: "Account deleted." });
};

export default exports;
