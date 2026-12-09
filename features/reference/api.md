# API Reference

**Status:** Feature 11 on `feature-11-weekly-reservation-calendar`. Features 1, 2, 8, 9, and 10 remain.

Auth routes are mounted at `/vehicles`. The starter health check stays at `/api/health`.

## Endpoints

| Method | Path | Auth | Purpose | Introduced |
|--------|------|------|---------|------------|
| `POST` | `/vehicles/auth/google` | No | Verify a Google ID token, create or reuse the user, return the session payload | Feature 1 |
| `POST` | `/vehicles/auth/role` | Yes | Advance the signed-in user's role one step: `user` → `admin` → `area_admin` → `maintenance` → `user` | Feature 1 |
| `POST` | `/vehicles/logout` | Yes | Invalidate the current session token | Feature 1 |
| `GET` | `/vehicles/me` | Yes | Return the signed-in user's account | Feature 2 |
| `PUT` | `/vehicles/me` | Yes | Update `fName` and `lName` for the signed-in user | Feature 2 |
| `DELETE` | `/vehicles/me` | Yes | Delete the signed-in user and that user's sessions | Feature 2 |
| `GET` | `/vehicles/users` | `admin` | List every user | Feature 2 |
| `PUT` | `/vehicles/users/:id/role` | `admin` | Set that user's one role | Feature 2 |
| `GET` | `/vehicles/reservations` | Yes | List own reservations, or every reservation when `role` is `admin`. Optional `?status=` filter | Feature 8, Feature 9 |
| `POST` | `/vehicles/reservations` | Yes | Create a request with `status` `requested` and `vehicleId` null | Feature 8 |
| `GET` | `/vehicles/reservations/:id` | Yes | Fetch one reservation the caller may read | Feature 8 |
| `PUT` | `/vehicles/reservations/:id` | Yes | Update a `requested` reservation owned by the caller, or (admin) any trip until checkout | Feature 8 |
| `POST` | `/vehicles/reservations/:id/cancel` | Yes | Cancel a trip (owner or admin) until checkout; status becomes `Cancelled` | Feature 8 |
| `PUT` | `/vehicles/reservations/:id/assignment` | Yes + admin | Assign a vehicle (`reserved`) or mark awaiting (`vehicleId` null) | Feature 9 |
| `GET` | `/vehicles/reservations/pre-trip-notices` | Yes + admin | List trips due a pickup notice, with recipient, vehicle and destination | Feature 10 |
| `POST` | `/vehicles/reservations/pre-trip-notices` | Yes + admin | Send pickup notices to selected due trips | Feature 10 |
| `GET` | `/vehicles/reservations/calendar` | Yes + admin | Reservations overlapping a Monday-start UTC week (`weekStart`) | Feature 11 |
| `GET` | `/vehicles/drivers` | Yes | Approved drivers (`status` `approved`) | Feature 8 |
| `GET` | `/vehicles/destinations` | Yes | Destinations for the request form | Feature 8 |
| `GET` | `/destinationapi/destinations` | Yes | List every destination | Feature 5 |
| `POST` | `/destinationapi/destinations` | Admin | Create a destination | Feature 5 |
| `PUT` | `/destinationapi/destinations/:id` | Admin | Update a destination | Feature 5 |
| `DELETE` | `/destinationapi/destinations/:id` | Admin | Delete a destination | Feature 5 |
| `GET` | `/areaapi/areas` | Yes | List every area | Feature 6 |
| `POST` | `/areaapi/areas` | Admin | Create an area | Feature 6 |
| `PUT` | `/areaapi/areas/:id` | Admin | Update an area | Feature 6 |
| `DELETE` | `/areaapi/areas/:id` | Admin | Delete an area | Feature 6 |
| `GET` | `/api/health` | No | Process health check | Starter |

### `POST /vehicles/auth/google`

Request:

```json
{ "idToken": "<google-id-token>" }
```

Any `role` in the body is ignored. A new account is always `user`.

Success (flat JSON):

```json
{
  "userId": 1,
  "email": "jane@example.com",
  "fName": "Jane",
  "lName": "Doe",
  "role": "user",
  "token": "<jwt>"
}
```

| Status | When |
|--------|------|
| `201` | First verified sign-in created the user and a session |
| `200` | Existing Google subject signed in and a session was created or reused |
| `401` | Missing, invalid, wrong-audience, or expired ID token, or `email_verified` is not `true`. Body: `{ "message": "Google sign-in failed." }` |

### `POST /vehicles/auth/role`

Header: `Authorization: Bearer <token>`. No request body is required. A `role` in the body is ignored.

Each call stores the next role in `user` → `admin` → `area_admin` → `maintenance` → `user`. The token does not change.

Success is the same session payload as Google sign-in, with the updated `role`.

| Status | When |
|--------|------|
| `200` | The signed-in user's role was switched |
| `401` | Missing token: `{ "message": "Unauthorized! No token provided." }`. Expired or unknown token: `{ "message": "Unauthorized! Invalid or expired token." }` |

### `POST /vehicles/logout`

Header: `Authorization: Bearer <token>`.

| Status | When |
|--------|------|
| `200` | Session row for that token was deleted. Body: `{ "message": "Signed out." }` |
| `401` | Missing token: `{ "message": "Unauthorized! No token provided." }`. Expired or unknown token: `{ "message": "Unauthorized! Invalid or expired token." }` |

### `GET /vehicles/me`

Header: `Authorization: Bearer <token>`. The user id comes from the session, not from the URL.

Success (`200`):

```json
{
  "userId": 1,
  "email": "jane@example.com",
  "fName": "Jane",
  "lName": "Doe",
  "role": "user"
}
```

The body does not include `token` or `googleId`.

### `PUT /vehicles/me`

Header: `Authorization: Bearer <token>`.

Request:

```json
{ "fName": "Janet", "lName": "Doe" }
```

`email`, `googleId`, and `role` in the body are ignored. `fName` and `lName` must be strings and may be empty.

Success (`200`): the same shape as `GET /vehicles/me`, with the stored names.

| Status | When |
|--------|------|
| `400` | `fName` or `lName` is missing or not a string. Body: `{ "message": "First and last name must be text." }` |
| `401` | Missing token: `{ "message": "Unauthorized! No token provided." }`. Expired or unknown token: `{ "message": "Unauthorized! Invalid or expired token." }` |

### `DELETE /vehicles/me`

Header: `Authorization: Bearer <token>`.

| Status | When |
|--------|------|
| `200` | That user and every session for that user are deleted. Body: `{ "message": "Account deleted." }` |
| `401` | Missing, expired, or unknown token, using the same messages as `GET /vehicles/me` |

### `GET /vehicles/users`

Header: `Authorization: Bearer <token>`. Caller must be `admin`.

Success (`200`): an array of the `GET /vehicles/me` account shape, ordered by `email` ascending.

| Status | When |
|--------|------|
| `401` | Missing token: `{ "message": "Unauthorized! No token provided." }` |
| `403` | Signed-in role is not `admin`. Body: `{ "message": "Forbidden! User management access required." }` |

### `PUT /vehicles/users/:id/role`

Header: `Authorization: Bearer <token>`. Caller must be `admin`.

Request:

```json
{ "role": "area_admin", "area_id": 3 }
```

`role` must be `user`, `admin`, `area_admin`, or `maintenance`. `area_admin` requires `area_id` of an existing area. `user`, `admin`, and `maintenance` store `area_id` as null. `email`, `googleId`, `fName`, and `lName` in the body are ignored.

Success (`200`): the account shape for that user.

| Status | When |
|--------|------|
| `400` | `role` is missing or not one of the four values. Body: `{ "message": "Role must be user, admin, area_admin, or maintenance." }`. `area_admin` without a saved area. Body: `{ "message": "Choose an area for an area admin." }` |
| `401` | Missing token: `{ "message": "Unauthorized! No token provided." }` |
| `403` | Signed-in role is not `admin`. Body: `{ "message": "Forbidden! User management access required." }` |
| `404` | No user for `:id`. Body: `{ "message": "User with id=<id> not found." }` |

### `POST /vehicles/reservations` and `PUT /vehicles/reservations/:id`

Header: `Authorization: Bearer <token>`. Create ignores `status`, `requestorUserId`, and `vehicleId`. Update is allowed only for the owner while `status` is `requested`.

Request:

```json
{
  "driverId": 4,
  "destinationId": 2,
  "startAt": "2026-11-20T14:00:00.000Z",
  "endAt": "2026-11-22T18:00:00.000Z",
  "passengerCount": 12,
  "partyName": "Women's Soccer",
  "noteType": "general",
  "noteText": "Need a 15-passenger van"
}
```

| Status | When |
|--------|------|
| `201` | Created. `status` is `requested` and `vehicleId` is null. |
| `200` | Updated owned `requested` row. |
| `400` | Driver is missing or not approved, destination is missing, end is not after start, passenger count is below 1, or the row is no longer `requested`. |
| `401` | Missing or invalid session. |
| `404` | Update target is missing or belongs to someone else. `{ "message": "Reservation with id=<id> not found." }` |
## Fleet vehicles

Mounted at `/fleets`. Every route requires `Authorization: Bearer <token>`. A vehicle belongs to the signed-in user. Another user's id returns `404`. Create, update, and delete also require `role` `admin`.

JSON fields: `make`, `model`, `year`, `vin`, `purchaseDate`, `color`, `passengerCapacity`, `licensePlateNo`, `licensePlateExp`, `area`. Responses also include `id`. `userId` is not returned. The stored `name` is `${year} ${make} ${model}` and is not a request field.

### `GET /fleets/vehicles`

| Status | When |
|--------|------|
| `200` | That user's vehicles, oldest `createdAt` first |
| `401` | Missing, expired, or unknown token |

### `POST /fleets/vehicles`

| Status | When |
|--------|------|
| `201` | Created. Body is the vehicle JSON |
| `400` | A required field is blank, too long, not a valid date, or the VIN fails the check. A duplicate year, make, and model for that user returns `{ "message": "A vehicle with that year, make, and model already exists." }` |
| `401` | Missing, expired, or unknown token |
| `403` | Signed-in role is not `admin`. Body: `{ "message": "Forbidden! Admin access required." }` |

### `PUT /fleets/vehicles/:id`

| Status | When |
|--------|------|
| `200` | `{ "message": "vehicle was updated successfully." }` |
| `400` | `vehicleId` is not a number, a field is blank (`All fields must be filled.`), or a length, date, or VIN rule fails. Year must be exactly 4 digits. VIN must be exactly 17 characters and valid |
| `401` | Missing, expired, or unknown token |
| `403` | Signed-in role is not `admin`. Body: `{ "message": "Forbidden! Admin access required." }` |
| `404` | `{ "message": "Vehicle with id=${id} not found." }` |

### `DELETE /fleets/vehicles/:id`

| Status | When |
|--------|------|
| `204` | Deleted. Empty body |
| `400` | `{ "message": "vehicleId must be a number." }` |
| `401` | Missing, expired, or unknown token |
| `403` | Signed-in role is not `admin`. Body: `{ "message": "Forbidden! Admin access required." }` |
| `404` | `{ "message": "Vehicle with id=${id} not found." }` |

## Drivers

Mounted at `/driverapi`. Every route requires `Authorization: Bearer <token>`. Drivers are a shared catalogue with no owner. Every signed-in user can list them. Create, update, and delete require `role` `admin`.

JSON fields: `name`, `lastName`, `driverID`, `licenseState`, `licenseExp`, `approvedDate`, `area`, `status`. Responses also include `id`. `driverID` is text (for example `CMSC-1113-01`), trimmed before storing. Dates are returned as `YYYY-MM-DD`.

```json
{ "name": "Judah", "lastName": "Campbell", "driverID": "CMSC-1113-01", "licenseState": "Oklahoma", "licenseExp": "2028-01-01", "approvedDate": "2004-09-23", "area": "Athletics", "status": "Approved" }
```

Create and update use the same rules. Every field is required.

| Rule | Body |
|------|------|
| Blank `name`, `lastName`, `driverID`, `licenseState`, `licenseExp`, `approvedDate`, `area`, or `status` | `{ "message": "driver <field> is required." }` (for example `driver ID is required.`) |
| `name`, `lastName`, `driverID`, `licenseState`, or `status` over 100 characters | `{ "message": "driver <field> must be 100 characters or fewer." }` |
| `licenseExp` not a valid date (`YYYY-M-D` or `M/D/YY`) | `{ "message": "driver license expiration must be a valid date." }` |
| `approvedDate` not a valid date | `{ "message": "driver approved date must be a valid date." }` |

### `GET /driverapi/drivers`

| Status | When |
|--------|------|
| `200` | Every driver, sorted by `lastName` then `name` ascending. Empty catalogue returns `[]` |
| `401` | Missing, expired, or unknown token |

### `POST /driverapi/drivers`

| Status | When |
|--------|------|
| `201` | Created. Body is the driver JSON |
| `400` | A validation rule above fails |
| `401` | Missing, expired, or unknown token |
| `403` | Signed-in role is not `admin`. Body: `{ "message": "Admin privileges are required." }` |

### `PUT /driverapi/drivers/:id`

| Status | When |
|--------|------|
| `200` | `{ "message": "driver was updated successfully." }` |
| `400` | `{ "message": "driver id must be a number." }`, or a validation rule above fails |
| `401` | Missing, expired, or unknown token |
| `403` | Signed-in role is not `admin`. Body: `{ "message": "Admin privileges are required." }` |
| `404` | `{ "message": "driver not found." }` |

### `DELETE /driverapi/drivers/:id`

| Status | When |
|--------|------|
| `204` | Deleted. Empty body |
| `400` | `{ "message": "driver id must be a number." }` |
| `401` | Missing, expired, or unknown token |
| `403` | Signed-in role is not `admin`. Body: `{ "message": "Admin privileges are required." }` |
| `404` | `{ "message": "driver not found." }` |
### `POST /vehicles/reservations/:id/cancel`

Header: `Authorization: Bearer <token>`. Owner or admin. No body.

| Status | When |
|--------|------|
| `200` | Reservation with `status` `Cancelled`; status email sent |
| `400` | `{ "message": "Only trips that have not been checked out can be cancelled." }` — status is `Checked Out`, `Returned` or `Cancelled` |
| `401` | Missing or invalid session |
| `404` | Not found, or another user's trip |

`PUT /vehicles/reservations/:id` by an admin works until checkout and returns `vehicleReleased` (vehicle name or `null`). When new times clash with another booking of the trip's vehicle, the vehicle is released and `status` becomes `requested`.

### `PUT /vehicles/reservations/:id/assignment`

Header: `Authorization: Bearer <token>`. Admin only.

Assign body: `{ "vehicleId": 7 }`. Awaiting body: `{ "vehicleId": null }`.

| Status | When |
|--------|------|
| `200` | Status/vehicle updated |
| `400` | `vehicleId` missing from the body, or not a number/`null` |
| `401` | Missing or invalid session |
| `403` | Authenticated non-admin |
| `404` | Reservation or vehicle not found |
| `409` | `{ "message": "Vehicle is not available for this time." }` — overlapping `reserved` trip |

### `GET /vehicles/reservations/pre-trip-notices`

Header: `Authorization: Bearer <token>`. Admin only. Optional query `now=<ISO datetime>` for tests.

| Status | When |
|--------|------|
| `200` | `{ tripDate, timeZone, windowStart, windowEnd, notices: [{ reservationId, requestorName, requestorEmail, partyName, vehicleName, destinationName, startAt, endAt, problem }] }` — `reserved` trips starting tomorrow on campus (`APP_TIMEZONE`, default America/Chicago) without a pickup notice yet |
| `400` | `now` is not a valid date |
| `401` | Missing or invalid session |
| `403` | Authenticated non-admin |

### `POST /vehicles/reservations/pre-trip-notices`

Header: `Authorization: Bearer <token>`. Admin only. Optional body `{ "reservationIds": [<id>, …], "now": "<ISO datetime>" }`; without `reservationIds`, every due trip is emailed.

| Status | When |
|--------|------|
| `200` | `{ sent, notices: [{ reservationId, to, requestorName, vehicleName, destinationName, startAt, endAt, … }], skipped: [{ reservationId, reason }] }` — `reason` is `not_due`, `already_sent`, `no_email`, `no_vehicle` or `delivery_failed` |
| `400` | `reservationIds` is not a list of 1–200 positive integers, or `now` is not a valid date |
| `401` | Missing or invalid session |
| `403` | Authenticated non-admin |

Creating a reservation or changing its status also sends **Reservation status updated** through `backend/app/services/mailer.js`. Re-assignment that leaves `status` unchanged does not send another status email.

### `GET /vehicles/reservations/calendar`

Header: `Authorization: Bearer <token>`. Admin only. Query: `weekStart=YYYY-MM-DD` (must be a Monday, UTC week).

| Status | When |
|--------|------|
| `200` | Array of reservations overlapping `[weekStart, weekStart+7days)` |
| `400` | Missing or non-Monday `weekStart`: `{ "message": "weekStart must be a Monday (YYYY-MM-DD)." }` |
| `401` | Missing or invalid session |
| `403` | Authenticated non-admin |

## Conventions

- Flat JSON responses (no `{ success, data }` envelope).
- Errors: `{ "message": "..." }`.
- Authenticated routes: `Authorization: Bearer <token>`.
- `requireAdmin` rejects a non-admin with `403` and `{ "message": "Forbidden! Admin access required." }`.
- `requireAdminPrivileges` (driver, destination, and area write routes) rejects a non-admin with `403` and `{ "message": "Admin privileges are required." }`.

## Destinations

Mounted at `/destinationapi`. Every route requires `Authorization: Bearer <token>`. Destinations are a shared catalogue with no owner. Every signed-in user can list them. Create, update, and delete require `role` `admin`.

### `GET /destinationapi/destinations`

| Status | When |
|--------|------|
| `200` | Every destination, sorted by `name` ascending. Empty catalogue returns `[]` |
| `401` | Missing, expired, or unknown token |

### `POST /destinationapi/destinations`

| Status | When |
|--------|------|
| `201` | Created. Body is the destination JSON |
| `400` | Validation fails |
| `401` | Missing, expired, or unknown token |
| `403` | Signed-in role is not `admin` |

### `PUT /destinationapi/destinations/:id`

| Status | When |
|--------|------|
| `200` | `{ "message": "destination was updated successfully." }` |
| `400` | Non-numeric id or validation fails |
| `401` | Missing, expired, or unknown token |
| `403` | Signed-in role is not `admin` |
| `404` | `{ "message": "destination not found." }` |

### `DELETE /destinationapi/destinations/:id`

| Status | When |
|--------|------|
| `204` | Deleted. Empty body |
| `400` | Non-numeric id |
| `401` | Missing, expired, or unknown token |
| `403` | Signed-in role is not `admin` |
| `404` | `{ "message": "destination not found." }` |

## Areas

Mounted at `/areaapi`. Every route requires `Authorization: Bearer <token>`. Areas are a shared catalogue with no owner. Every signed-in user can list them. Create, update, and delete require `role` `admin`.

**Create/update body:** `{ "name": "Athletics" }`

| Rule | Message |
|------|---------|
| Blank or whitespace-only `name` | `{ "message": "Area name is required." }` |
| `name` over 100 characters | `{ "message": "Area name must be 100 characters or fewer." }` |
| Duplicate `name` | `{ "message": "Area name is in use. Enter a different area name." }` |

### `GET /areaapi/areas`

| Status | When |
|--------|------|
| `200` | Every area, sorted by `name` ascending. Empty catalogue returns `[]` |
| `401` | Missing, expired, or unknown token |

### `POST /areaapi/areas`

| Status | When |
|--------|------|
| `201` | Created. Body includes `id` and `name` |
| `400` | A validation rule above fails |
| `401` | Missing, expired, or unknown token |
| `403` | Signed-in role is not `admin`. Body: `{ "message": "Admin privileges are required." }` |

### `PUT /areaapi/areas/:id`

| Status | When |
|--------|------|
| `200` | `{ "message": "Area was updated successfully." }` |
| `400` | `{ "message": "Area id must be a number." }`, or a validation rule above fails |
| `401` | Missing, expired, or unknown token |
| `403` | Signed-in role is not `admin`. Body: `{ "message": "Admin privileges are required." }` |
| `404` | `{ "message": "Area not found." }` |

### `DELETE /areaapi/areas/:id`

| Status | When |
|--------|------|
| `204` | Deleted. Empty body |
| `400` | `{ "message": "Area id must be a number." }` |
| `401` | Missing, expired, or unknown token |
| `403` | Signed-in role is not `admin`. Body: `{ "message": "Admin privileges are required." }` |
| `404` | `{ "message": "Area not found." }` |

## Vehicle issues

Mounted at `/vehicleapi` (also `/api/vehicleapi` for the kit frontend). Every route requires `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/vehicleapi/issues` | List issues the caller may access |
| `GET` | `/vehicleapi/issues/:id` | View one issue |
| `POST` | `/vehicleapi/issues` | Report an issue |
| `PATCH` | `/vehicleapi/issues/:id` | Requestor edits their own issue |
| `PATCH` | `/vehicleapi/issues/:id/status` | Admin updates status (`Open`, `In Progress`, `Resolved`) |
| `DELETE` | `/vehicleapi/issues/:id` | Requestor deletes their own issue and any maintenance request linked to it |
| `GET` | `/vehicleapi/vehicles/:id/issues` | Issue history for a vehicle |

## Vehicle maintenance

Mounted at `/vehicleapi`. Every route requires `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/vehicleapi/maintenance-requests` | List authorized maintenance requests |
| `GET` | `/vehicleapi/maintenance-requests/:id` | View one request |
| `POST` | `/vehicleapi/maintenance-requests` | Create a request (`status` starts `Open`) |
| `PATCH` | `/vehicleapi/maintenance-requests/:id/status` | Update status (`Open`, `In Progress`, `Completed`) |
| `GET` | `/vehicleapi/vehicles/:id/maintenance` | Maintenance history for a vehicle |

## Vehicle mileage and service logs

Mounted at `/vehicleapi` (also `/api/vehicleapi` for the kit frontend). Every route requires `Authorization: Bearer <token>`. Maintenance users, area administrators, and system administrators (`admin`) may access records they are permitted to manage.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/vehicleapi/vehicles/:id/mileage` | List mileage records for a vehicle (newest first) |
| `POST` | `/vehicleapi/vehicles/:id/mileage` | Record current mileage |
| `GET` | `/vehicleapi/vehicles/:id/service-logs` | List service records for a vehicle (newest first) |
| `POST` | `/vehicleapi/vehicles/:id/service-logs` | Record a vehicle service |
| `GET` | `/vehicleapi/mileage-logs/:id` | View one mileage record |
| `PATCH` | `/vehicleapi/mileage-logs/:id` | Correct a mileage record |
| `GET` | `/vehicleapi/service-logs/:id` | View one service record |
| `PATCH` | `/vehicleapi/service-logs/:id` | Correct a service record |

### `POST /vehicleapi/vehicles/:id/mileage`

Request: `{ "date_recorded": "2026-11-05", "current_mileage": 45200 }`  
Success `201`: `{ "message": "Mileage record created successfully.", "mileage_log": { ... } }`

### `POST /vehicleapi/vehicles/:id/service-logs`

Request: `{ "service_date": "2026-11-05", "service_performed": "Oil change and tire rotation" }`  
Success `201`: `{ "message": "Service record created successfully.", "service_log": { ... } }`

## Vehicle checkout and return

Mounted at `/vehicleapi` (also `/api/vehicleapi`). Every route requires `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/vehicleapi/reservations/:id/checkout-return` | View checkout and return information |
| `POST` | `/vehicleapi/reservations/:id/checkout` | Requestor records vehicle checkout |
| `POST` | `/vehicleapi/reservations/:id/return` | Area/system admin marks a vehicle returned |
| `GET` | `/vehicleapi/reservations/checkout-status` | Admin list of reservation checkout/return statuses |
