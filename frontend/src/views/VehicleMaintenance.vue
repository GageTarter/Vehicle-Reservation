<script setup>
import { computed, onMounted, ref } from "vue";
import Utils from "../config/utils.js";
import { canManageMaintenance } from "../config/roles.js";
import maintenanceServices from "../services/maintenanceServices.js";

const STATUSES = ["Open", "In Progress", "Completed"];

const user = computed(() => Utils.getStore("user"));
const canManage = computed(() => canManageMaintenance(user.value));

const loading = ref(false);
const successMessage = ref("");
const errorMessage = ref("");
const requests = ref([]);
const returnedVehicles = ref([]);
const chosenVehicle = ref(null);
const vehicleId = ref("");
const issueId = ref("");
const description = ref("");
const historyVehicleId = ref("");
const historyRequests = ref([]);
const historyLoaded = ref(false);
const selected = ref(null);
const nextStatus = ref("");

function apiMessage(error, fallback) {
  return error?.response?.data?.message || fallback;
}

async function loadRequests() {
  if (!canManage.value) {
    errorMessage.value = "You cannot view maintenance requests.";
    return;
  }

  loading.value = true;

  try {
    const res = await maintenanceServices.getRequests();
    requests.value = Array.isArray(res.data) ? res.data : [];
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to load maintenance requests.");
    requests.value = [];
  } finally {
    loading.value = false;
  }
}

async function loadReturnedVehicles() {
  if (!canManage.value) {
    return;
  }

  try {
    const res = await maintenanceServices.getReturnedVehicles();
    returnedVehicles.value = Array.isArray(res.data) ? res.data : [];
  } catch {
    returnedVehicles.value = [];
  }
}

const activeRequests = computed(() =>
  requests.value.filter((row) => row.status !== "Completed")
);

function statusColor(status) {
  if (status === "Completed" || status === "Resolved" || status === "Returned") {
    return "success";
  }

  if (status === "In Progress") {
    return "primary";
  }

  return "warning";
}

function returnStatusLabel(status) {
  if (status === "awaiting_vehicle" || status === "unsafe_issue") {
    return "Needs repair";
  }

  if (status === "Returned") {
    return "Preventive care";
  }

  return status;
}

function maintainButtonLabel(vehicle) {
  if (chosenVehicle.value?.id === vehicle.id) {
    return "Selected";
  }

  if (vehicle.reservation_status === "Returned" && !vehicle.issue_id) {
    if (/in progress/i.test(String(vehicle.return_history || ""))) {
      return "Continue preventive check";
    }

    return "Start preventive check";
  }

  return "Maintain this vehicle";
}

function reasonLines(value) {
  return String(value || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function toggleRequest(row) {
  if (selected.value?.maintenance_request_id === row.maintenance_request_id) {
    selected.value = null;
    return;
  }

  selected.value = row;
  nextStatus.value = row.status;
}

function issueReasonFromHistory(history) {
  const lines = String(history || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .filter(
      (line) =>
        !/Maintenance completed/i.test(line) &&
        !/\bSolved:/i.test(line)
    );

  const line = lines.at(-1) || "";
  const parts = line
    .split(" — ")
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length >= 3) {
    return parts.slice(2).join(" — ");
  }

  return line;
}

function useReturnedVehicle(vehicle) {
  chosenVehicle.value = vehicle;
  vehicleId.value = String(vehicle.id);
  historyVehicleId.value = String(vehicle.id);
  issueId.value = vehicle.issue_id ? String(vehicle.issue_id) : "";
  errorMessage.value = "";

  if (!description.value.trim()) {
    if (vehicle.reservation_status === "Returned" && !vehicle.issue_id) {
      description.value = `Preventive maintenance check · ${vehicle.name} · ID ${vehicle.id}`;
      return;
    }

    const reason = issueReasonFromHistory(vehicle.return_history);
    description.value = reason || `Maintenance for returned ${vehicle.name}.`;
  }
}

async function createRequest() {
  errorMessage.value = "";
  successMessage.value = "";

  if (!description.value?.trim()) {
    errorMessage.value = "Description is required.";
    return;
  }

  loading.value = true;

  try {
    const payload = {
      vehicle_id: Number(vehicleId.value),
      description: description.value.trim(),
    };

    if (issueId.value !== "") {
      payload.issue_id = Number(issueId.value);
    }

    const res = await maintenanceServices.createRequest(payload);
    successMessage.value =
      res.data?.message || "Maintenance request created successfully.";
    description.value = "";
    issueId.value = "";
    chosenVehicle.value = null;
    vehicleId.value = "";
    await loadRequests();
    await loadReturnedVehicles();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to create the maintenance request.");
  } finally {
    loading.value = false;
  }
}

async function updateStatus() {
  if (!selected.value) {
    return;
  }

  errorMessage.value = "";
  successMessage.value = "";
  loading.value = true;

  try {
    const res = await maintenanceServices.updateStatus(
      selected.value.maintenance_request_id,
      nextStatus.value
    );
    selected.value = res.data?.maintenance_request || selected.value;
    successMessage.value =
      res.data?.message || "Maintenance request status updated successfully.";
    await loadRequests();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to update the maintenance request.");
  } finally {
    loading.value = false;
  }
}

async function loadHistory() {
  historyLoaded.value = false;
  historyRequests.value = [];
  errorMessage.value = "";

  if (historyVehicleId.value === "") {
    errorMessage.value = "Select a vehicle to view maintenance information.";
    return;
  }

  loading.value = true;

  try {
    const res = await maintenanceServices.getVehicleMaintenance(historyVehicleId.value);
    historyRequests.value = Array.isArray(res.data) ? res.data : [];
    historyLoaded.value = true;
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to load vehicle maintenance.");
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  loadRequests();
  loadReturnedVehicles();
});
</script>

<template>
  <v-container class="py-8">
    <h1 class="text-h4 mb-6">Vehicle Maintenance</h1>

    <v-progress-linear v-if="loading" indeterminate class="mb-4" />

    <v-alert v-if="successMessage" type="success" class="mb-4" data-testid="success-alert">
      {{ successMessage }}
    </v-alert>
    <v-alert v-if="errorMessage" type="error" class="mb-4" data-testid="error-alert">
      {{ errorMessage }}
    </v-alert>

    <v-card v-if="canManage" class="mb-6" elevation="1" rounded="lg">
      <v-card-title class="pt-4">Returned vehicles for preventive maintenance</v-card-title>
      <v-card-subtitle class="pb-2">
        Check vehicles after a trip ends, or repair ones returned with an issue.
      </v-card-subtitle>
      <v-card-text class="pt-0">
        <v-alert v-if="returnedVehicles.length === 0" type="info" variant="tonal" class="mb-4">
          No returned vehicles are waiting for preventive maintenance or repair.
        </v-alert>
        <div
          v-for="vehicle in returnedVehicles"
          :key="vehicle.id"
          class="d-flex flex-wrap align-center justify-space-between ga-3 py-3"
        >
          <div>
            <div class="text-subtitle-1">{{ vehicle.name }} · ID {{ vehicle.id }}</div>
            <div class="text-body-2 text-medium-emphasis">
              {{ reasonLines(vehicle.return_history)[0] || `Reservation ${vehicle.reservation_id || ""}` }}
            </div>
          </div>
          <div class="d-flex align-center ga-2">
            <v-chip :color="statusColor(vehicle.reservation_status)" size="small" variant="tonal">
              {{ returnStatusLabel(vehicle.reservation_status) }}
            </v-chip>
            <v-btn variant="text" color="primary" @click="useReturnedVehicle(vehicle)">
              {{ maintainButtonLabel(vehicle) }}
            </v-btn>
          </div>
        </div>
      </v-card-text>
    </v-card>

    <v-card v-if="canManage" class="mb-6" elevation="1" rounded="lg">
      <v-card-title class="pt-4">Create a maintenance request</v-card-title>
      <v-card-text>
        <v-row>
          <v-col cols="12" sm="6">
            <v-text-field
              id="vehicle-id"
              v-model="vehicleId"
              label="Vehicle ID"
              type="number"
              density="compact"
              hide-details
            />
          </v-col>
          <v-col cols="12" sm="6">
            <v-text-field
              id="issue-id"
              v-model="issueId"
              label="Issue ID (optional)"
              type="number"
              density="compact"
              hide-details
            />
          </v-col>
          <v-col cols="12">
            <v-textarea
              id="description"
              v-model="description"
              label="What needs to be done"
              density="compact"
              rows="2"
              hide-details
            />
          </v-col>
        </v-row>
        <v-btn class="oc-cta mt-4" color="primary" variant="elevated" @click="createRequest">
          Create Request
        </v-btn>
      </v-card-text>
    </v-card>

    <v-card v-if="canManage" elevation="1" rounded="lg">
      <v-card-title class="pt-4">Maintenance requests</v-card-title>
      <v-card-text class="pt-0">
        <v-alert
          v-if="!loading && activeRequests.length === 0"
          type="info"
          variant="tonal"
          data-testid="empty-requests"
        >
          No maintenance requests are available.
        </v-alert>
        <div v-if="activeRequests.length" data-testid="request-list">
          <div v-for="row in activeRequests" :key="row.maintenance_request_id" class="py-3">
            <div class="d-flex align-center justify-space-between ga-3">
              <div>
                <div class="text-subtitle-1">
                  {{ row.vehicle_name ? `${row.vehicle_name} · ${row.vehicle_id}` : `Vehicle ${row.vehicle_id}` }}
                </div>
                <div class="text-body-2 text-medium-emphasis">{{ row.description }}</div>
              </div>
              <div class="d-flex align-center">
                <v-chip :color="statusColor(row.status)" size="small" variant="tonal">
                  {{ row.status }}
                </v-chip>
                <v-btn
                  :icon="selected?.maintenance_request_id === row.maintenance_request_id ? 'mdi-eye-off' : 'mdi-eye'"
                  variant="text"
                  color="primary"
                  :aria-label="selected?.maintenance_request_id === row.maintenance_request_id ? 'Hide' : 'View'"
                  @click="toggleRequest(row)"
                />
              </div>
            </div>
            <div v-if="selected?.maintenance_request_id === row.maintenance_request_id" class="pt-2">
              <v-select
                v-model="nextStatus"
                label="Status"
                :items="STATUSES"
                density="compact"
                hide-details
              />
              <v-btn class="oc-cta mt-3" color="primary" variant="elevated" @click="updateStatus">
                Update Status
              </v-btn>
            </div>
          </div>
        </div>
      </v-card-text>
    </v-card>

    <v-card v-if="canManage" class="mt-6" elevation="1" rounded="lg">
      <v-card-title class="pt-4">Vehicle history</v-card-title>
      <v-card-text>
        <div class="d-flex flex-wrap align-end ga-3">
          <v-text-field
            id="history-vehicle-id"
            v-model="historyVehicleId"
            class="flex-grow-1"
            label="Vehicle ID"
            type="number"
            density="comfortable"
            rounded="lg"
            hide-details
          />
          <v-btn color="primary" variant="elevated" class="oc-cta" @click="loadHistory">
            View maintenance
          </v-btn>
        </div>
        <v-alert
          v-if="historyLoaded && historyRequests.length === 0"
          type="info"
          variant="tonal"
          class="mt-4"
          data-testid="empty-history"
        >
          No maintenance requests for this vehicle.
        </v-alert>
        <div v-if="historyRequests.length" data-testid="history-list" class="mt-4">
          <div
            v-for="row in historyRequests"
            :key="row.maintenance_request_id"
            class="d-flex align-center justify-space-between ga-3 py-3"
          >
            <div class="text-body-1">{{ row.description }}</div>
            <v-chip :color="statusColor(row.status)" size="small" variant="tonal">
              {{ row.status }}
            </v-chip>
          </div>
        </div>
      </v-card-text>
    </v-card>
  </v-container>
</template>
