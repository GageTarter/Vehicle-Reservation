import apiClient from "./services.js";

const reservationServices = {
  list(params = {}) {
    return apiClient.get("vehicles/reservations", { params });
  },

  create(body) {
    return apiClient.post("vehicles/reservations", body);
  },

  update(id, body) {
    return apiClient.put(`vehicles/reservations/${id}`, body);
  },

  cancel(id) {
    return apiClient.post(`vehicles/reservations/${id}/cancel`);
  },

  assign(id, body) {
    return apiClient.put(`vehicles/reservations/${id}/assignment`, body);
  },

  previewPreTripNotices() {
    return apiClient.get("vehicles/reservations/pre-trip-notices");
  },

  sendPreTripNotices(body = {}) {
    return apiClient.post("vehicles/reservations/pre-trip-notices", body);
  },

  calendar(weekStart) {
    return apiClient.get("vehicles/reservations/calendar", { params: { weekStart } });
  },

  listDrivers() {
    return apiClient.get("vehicles/drivers");
  },

  listDestinations() {
    return apiClient.get("vehicles/destinations");
  },
};

export default reservationServices;
