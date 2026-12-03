import apiClient from "./services.js";

const mileageServiceServices = {
  getVehicles() {
    return apiClient.get("/vehicleapi/mileage-vehicles");
  },

  getMileage(vehicleId) {
    return apiClient.get(`/vehicleapi/vehicles/${vehicleId}/mileage`);
  },

  createMileage(vehicleId, payload) {
    return apiClient.post(`/vehicleapi/vehicles/${vehicleId}/mileage`, payload);
  },

  updateMileage(id, payload) {
    return apiClient.patch(`/vehicleapi/mileage-logs/${id}`, payload);
  },

  getServiceLogs(vehicleId) {
    return apiClient.get(`/vehicleapi/vehicles/${vehicleId}/service-logs`);
  },

  createServiceLog(vehicleId, payload) {
    return apiClient.post(`/vehicleapi/vehicles/${vehicleId}/service-logs`, payload);
  },

  updateServiceLog(id, payload) {
    return apiClient.patch(`/vehicleapi/service-logs/${id}`, payload);
  },
};

export default mileageServiceServices;
