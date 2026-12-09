/** Statuses a trip has before checkout. Mirrors backend/app/services/reservationChanges.js. */
export const OPEN_STATUSES = Object.freeze(["requested", "awaiting_vehicle", "reserved", "Assigned"]);

function isAdmin(user) {
  return user?.role === "admin";
}

/** Requestors edit their own trip while it is Requested; admins edit any trip until checkout. */
export function canEditTrip(user, row) {
  if (isAdmin(user)) {
    return OPEN_STATUSES.includes(row.status);
  }
  return row.status === "requested";
}

/** The requestor (whose trips are the only ones listed for them) or an admin, until checkout. */
export function canCancelTrip(user, row) {
  return Boolean(user) && OPEN_STATUSES.includes(row.status);
}
