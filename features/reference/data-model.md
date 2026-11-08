# Data Model Reference

**Status:** Feature 1 `users`/`sessions`, plus Feature 16 notification tables.

## Tables

### `users`

| Field | Type | Rules |
|-------|------|-------|
| `id` | INTEGER PK | Auto-increment |
| `googleId` | STRING | Required, unique; Google `sub` |
| `fName` | STRING | Required; may be `""` |
| `lName` | STRING | Required; may be `""` |
| `email` | STRING | Unique; required at Google sign-in |
| `role` | STRING(32) | `user` / `admin` from Features 1–2; Feature 16 also uses `requestor`, `area_admin`, `system_admin` |
| `area_id` | INTEGER | Optional; used by area admins |

No password column.

### `sessions`

| Field | Type | Rules |
|-------|------|-------|
| `id` | INTEGER PK | Auto-increment |
| `token` | STRING(512) | Required; JWT stored server-side |
| `email` | STRING | Required |
| `expirationDate` | DATE | Required; 24 hours after creation |
| `userId` | INTEGER FK | Required, references `users.id` |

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
