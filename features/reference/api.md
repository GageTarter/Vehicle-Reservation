# API Reference

**Status:** Local mix of Features 1–2, 12, 13, and 16.

Authenticated routes use `Authorization: Bearer <token>`.

## Auth (`/vehicles`)

`POST /vehicles/auth/google`, `POST /vehicles/logout`, `GET/PUT/DELETE /vehicles/me`, `GET /api/health`

## Checkout (`/vehicleapi`)

`GET /reservations/:id/checkout-return`, `POST /reservations/:id/checkout`, `POST /reservations/:id/return`, `GET /reservations/checkout-status`

## Issues (`/vehicleapi`)

`GET /issues`, `GET /issues/:id`, `POST /issues`, `PATCH /issues/:id/status`, `GET /vehicles/:id/issues`

## Notifications (`/vehicleapi`)

`GET /areas/:id/instructions`, `PUT /areas/:id/instructions`, `GET /reservations/:id/notifications`, `PATCH /reservations/:id/status`, `POST /notifications/day-before`
