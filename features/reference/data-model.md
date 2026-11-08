# Data Model Reference

**Status:** Feature 1 `users`/`sessions`, Feature 12 checkout columns, Feature 16 notification tables.

## Tables

### `users`

| Field | Type | Rules |
|-------|------|-------|
| `id` | INTEGER PK | Auto-increment |
| `googleId` | STRING | Required, unique; Google `sub` |
| `fName` | STRING | Required; may be `""` |
| `lName` | STRING | Required; may be `""` |
| `email` | STRING | Unique; required at Google sign-in |
| `role` | STRING(32) | `user` / `admin` from Features 1–2; kit roles include `requestor`, `area_admin`, `system_admin` |
| `area_id` | INTEGER | Optional; used by area admins |

### `sessions`

| Field | Type | Rules |
|-------|------|-------|
| `id` | INTEGER PK | Auto-increment |
| `token` | STRING(512) | Required |
| `email` | STRING | Required |
| `expirationDate` | DATE | Required; 24 hours after creation |
| `userId` | INTEGER FK | Required, references `users.id` |

### `vehicles`

| Field | Type | Rules |
|-------|------|-------|
| `id` | INTEGER PK | Auto-increment |
| `name` | STRING | Required |
| `area_id` | INTEGER | Required |

### `reservations`

| Field | Type | Rules |
|-------|------|-------|
| `id` | INTEGER PK | Exposed as `reservation_id` |
| `requester_id` | INTEGER | Required |
| `vehicle_id` | INTEGER | Nullable until assigned |
| `status` | VARCHAR | Includes `Assigned`, `Checked Out`, `Returned` |
| `start_datetime` / `end_datetime` | DATETIME | Nullable |
| `destination` | VARCHAR | Optional |
| `checkout_datetime` | DATETIME | Nullable; set on checkout |
| `return_datetime` | DATETIME | Nullable; set on return |

### `area_instructions`

| Field | Type | Rules |
|-------|------|-------|
| `instruction_id` | INTEGER | Primary key |
| `area_id` | INTEGER | UNIQUE; one instruction record per area |
| `pickup_instructions` | TEXT | NOT NULL |
| `return_instructions` | TEXT | NOT NULL |
| `contact_information` | TEXT | Optional |

### `email_notifications`

| Field | Type | Rules |
|-------|------|-------|
| `notification_id` | INTEGER | Primary key |
| `reservation_id` | INTEGER | FK to reservation |
| `recipient_email` | VARCHAR | Required |
| `notification_type` | VARCHAR | `Status Change` or `Pickup and Return Instructions` |
| `sent_date` | DATETIME | Required; written only after the mailer confirms send |

## Associations

- `User hasMany Session` on `userId`
- One area has one instruction record
- One reservation has many email notifications
- Day-before emails use the assigned vehicle's `area_id` to load instructions
