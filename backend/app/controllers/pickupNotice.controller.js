import { listDuePickupNotices, sendPickupNotices } from "../services/pickupNotices.js";

const MAX_SELECTION = 200;
const controller = {};

function parseNow(value) {
  if (value == null || value === "") {
    return { now: undefined };
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return { error: "now must be a valid date." };
  }
  return { now: date };
}

function parseSelection(value) {
  if (value === undefined) {
    return { ids: undefined };
  }

  const valid =
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= MAX_SELECTION &&
    value.every((id) => Number.isInteger(id) && id > 0);

  if (!valid) {
    return { error: `reservationIds must be a list of 1 to ${MAX_SELECTION} reservation ids.` };
  }
  return { ids: [...new Set(value)] };
}

controller.preview = async (req, res) => {
  const { now, error } = parseNow(req.query.now);
  if (error) {
    return res.status(400).send({ message: error });
  }

  return res.status(200).send(await listDuePickupNotices(now));
};

controller.send = async (req, res) => {
  const parsedNow = parseNow(req.body?.now);
  const selection = parseSelection(req.body?.reservationIds);
  const error = parsedNow.error || selection.error;

  if (error) {
    return res.status(400).send({ message: error });
  }

  return res.status(200).send(await sendPickupNotices({ now: parsedNow.now, reservationIds: selection.ids }));
};

export default controller;
