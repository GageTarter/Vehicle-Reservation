# Behavior & Rules Reference

**Living snapshot** of product rules currently in force on this local Feature 1 + 2 + 16 mix.

| Rule | Enforcement | Provenance |
|------|-------------|------------|
| Sign-in is a Google ID token only | `POST /vehicles/auth/google` | Feature 1 |
| New Google accounts are role `user` | Request `role` is ignored | Feature 1 |
| Session lasts 24 hours | JWT + `sessions.expirationDate` | Feature 1 |
| Anonymous visitors cannot open protected screens | `router.beforeEach` | Feature 1 |
| Account self-service | `GET/PUT/DELETE /vehicles/me` | Feature 2 |
| Status-change email | Sent to the requestor only when reservation status actually changes | US-16.1 |
| Unchanged status | No status-change email | US-16.1 |
| Day-before instructions | Sent when the job runs on the calendar day before `start_datetime` | US-16.2 |
| Cancelled reservations | No day-before email | FR 9 |
| Duplicate day-before | Existing `Pickup and Return Instructions` row blocks a second send | FR 15 |
| Record after success only | `email_notifications` row created after mailer succeeds | FR 13 |
| Area admin isolation | Area admins manage/view only their `area_id` | FR 10, FR 17 |
| System admin | Can manage all areas and run the day-before job | FR 11 |
| Missing SMTP | Mailer fails; success is not recorded | Assumptions / agent notes |
