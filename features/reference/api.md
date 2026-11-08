# API Reference

**Status:** Local mix of Feature 1–2 auth/account plus Feature 16 notifications.

Authenticated routes use `Authorization: Bearer <token>`.

## Auth and account (`/vehicles`)

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| `POST` | `/vehicles/auth/google` | No | Verify a Google ID token, create or reuse the user, return the session payload |
| `POST` | `/vehicles/logout` | Yes | Invalidate the current session token |
| `GET` | `/vehicles/me` | Yes | Return the signed-in user's account |
| `PUT` | `/vehicles/me` | Yes | Update `fName` and `lName` for the signed-in user |
| `DELETE` | `/vehicles/me` | Yes | Delete the signed-in user and that user's sessions |
| `GET` | `/api/health` | No | Process health check |

New Google accounts are created with role `user`. Admin accounts come from `npm run seed:admin`.

## Notifications (`/vehicleapi`)

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/vehicleapi/areas/:id/instructions` | Load pickup/return instructions for an area |
| `PUT` | `/vehicleapi/areas/:id/instructions` | Create or update an area's instructions |
| `GET` | `/vehicleapi/reservations/:id/notifications` | Notification history for a reservation (newest first) |
| `PATCH` | `/vehicleapi/reservations/:id/status` | Change reservation status (triggers a status-change email when the status actually changes) |
| `POST` | `/vehicleapi/notifications/day-before` | Run the day-before pickup/return job (`system_admin`; body `{ "now": ISO date }` optional for tests) |

The API process runs the day-before job once an hour. SMTP is not wired; tests inject a mail transport. Set `SMTP_HOST` when a provider is available.

## Conventions

- Flat JSON responses (no `{ success, data }` envelope).
- Errors: `{ "message": "..." }`.
- Authenticated routes: `Authorization: Bearer <token>`.
- `400` missing instruction fields, `401` unauthenticated, `403` outside area or wrong role, `404` area/reservation not found.
- `requireAdmin` rejects a non-admin with `403` and `{ "message": "Forbidden! Admin access required." }`.
