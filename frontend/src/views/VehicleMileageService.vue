<script setup>
import { computed, onMounted, ref } from "vue";
import Utils from "../config/utils.js";
import { canManageMileage } from "../config/roles.js";
import maintenanceServices from "../services/maintenanceServices.js";
import mileageServiceServices from "../services/mileageServiceServices.js";

const user = computed(() => Utils.getStore("user"));
const canManage = computed(() => canManageMileage(user.value));

const loading = ref(false);
const successMessage = ref("");
const errorMessage = ref("");
const vehicleId = ref("");
const vehicles = ref([]);
const vehicleNames = ref({});
const mileageRecords = ref([]);
const serviceRecords = ref([]);
const mileageLoaded = ref(false);
const serviceLoaded = ref(false);
const dateRecorded = ref("");
const currentMileage = ref("");
const serviceDate = ref("");
const servicePerformed = ref("");
const maintenanceLog = ref(null);
const editingMileageId = ref(null);
const editMileageDate = ref("");
const editMileageValue = ref("");
const editingServiceId = ref(null);
const editServiceDate = ref("");
const editServiceText = ref("");

function apiMessage(error, fallback) {
  return error?.response?.data?.message || fallback;
}

async function loadVehicles() {
  if (!canManage.value) {
    return;
  }

  try {
    const res = await mileageServiceServices.getVehicles();
    const rows = Array.isArray(res.data) ? res.data : [];
    vehicles.value = rows;
    const names = { ...vehicleNames.value };
    rows.forEach((vehicle) => {
      if (vehicle.name) {
        names[vehicle.id] = vehicle.name;
      }
    });
    vehicleNames.value = names;
  } catch {
    vehicles.value = [];
  }
}

const searchedVehicle = computed(() => {
  const id = String(vehicleId.value ?? "").trim();
  if (!id) {
    return null;
  }

  const fromList = vehicles.value.find((vehicle) => String(vehicle.id) === id);
  if (fromList?.name) {
    return fromList;
  }

  const name = vehicleNames.value[id] || vehicleNames.value[Number(id)];
  return name ? { id, name } : null;
});

function today() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function applyCompletedMaintenance(requests) {
  const rows = Array.isArray(requests) ? requests : [];
  const pending = rows.filter(
    (row) =>
      row.status === "Completed" &&
      row.description?.trim() &&
      !serviceRecords.value.some((log) => log.service_performed === row.description.trim()),
  );
  const latest = pending[pending.length - 1] || null;
  maintenanceLog.value = latest;

  if (!latest) {
    return;
  }

  if (!servicePerformed.value.trim()) {
    servicePerformed.value = latest.description.trim();
  }

  if (!serviceDate.value) {
    serviceDate.value = today();
  }
}

async function loadRecords() {
  errorMessage.value = "";
  mileageLoaded.value = false;
  serviceLoaded.value = false;
  mileageRecords.value = [];
  serviceRecords.value = [];
  maintenanceLog.value = null;

  if (!canManage.value) {
    errorMessage.value = "You cannot view mileage or service records.";
    return;
  }

  if (vehicleId.value === "") {
    errorMessage.value = "Select a vehicle to view mileage and service records.";
    return;
  }

  loading.value = true;

  try {
    const [mileageRes, serviceRes, maintenanceRes] = await Promise.all([
      mileageServiceServices.getMileage(vehicleId.value),
      mileageServiceServices.getServiceLogs(vehicleId.value),
      maintenanceServices.getVehicleMaintenance(vehicleId.value).catch(() => ({ data: [] })),
    ]);
    mileageRecords.value = Array.isArray(mileageRes.data) ? mileageRes.data : [];
    serviceRecords.value = Array.isArray(serviceRes.data) ? serviceRes.data : [];
    applyCompletedMaintenance(maintenanceRes.data);
    mileageLoaded.value = true;
    serviceLoaded.value = true;
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to load vehicle records.");
  } finally {
    loading.value = false;
  }
}

async function submitMileage() {
  errorMessage.value = "";
  successMessage.value = "";

  if (currentMileage.value === "" || currentMileage.value === null) {
    errorMessage.value = "Current mileage is required.";
    return;
  }

  if (Number(currentMileage.value) < 0) {
    errorMessage.value = "Mileage must be a non-negative number.";
    return;
  }

  const duplicateMileage = mileageRecords.value.some(
    (row) =>
      row.date_recorded === dateRecorded.value &&
      Number(row.current_mileage) === Number(currentMileage.value),
  );

  if (duplicateMileage) {
    errorMessage.value = "This mileage record already exists.";
    return;
  }

  loading.value = true;

  try {
    const res = await mileageServiceServices.createMileage(vehicleId.value, {
      date_recorded: dateRecorded.value,
      current_mileage: Number(currentMileage.value),
    });
    successMessage.value = res.data?.message || "Mileage record created successfully.";
    currentMileage.value = "";
    await loadRecords();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to create the mileage record.");
  } finally {
    loading.value = false;
  }
}

async function submitService() {
  errorMessage.value = "";
  successMessage.value = "";

  if (!serviceDate.value) {
    errorMessage.value = "A valid service_date is required.";
    return;
  }

  if (!servicePerformed.value?.trim()) {
    errorMessage.value = "Service description is required.";
    return;
  }

  const duplicateService = serviceRecords.value.some(
    (row) =>
      row.service_date === serviceDate.value &&
      row.service_performed === servicePerformed.value.trim(),
  );

  if (duplicateService) {
    errorMessage.value = "This service record already exists.";
    return;
  }

  loading.value = true;

  try {
    const res = await mileageServiceServices.createServiceLog(vehicleId.value, {
      service_date: serviceDate.value,
      service_performed: servicePerformed.value.trim(),
    });
    successMessage.value = res.data?.message || "Service record created successfully.";
    servicePerformed.value = "";
    await loadRecords();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to create the service record.");
  } finally {
    loading.value = false;
  }
}

function beginMileageEdit(row) {
  editingMileageId.value = row.mileage_log_id;
  editMileageDate.value = row.date_recorded;
  editMileageValue.value = String(row.current_mileage);
}

async function saveMileageEdit(row) {
  errorMessage.value = "";
  successMessage.value = "";
  loading.value = true;

  try {
    const res = await mileageServiceServices.updateMileage(row.mileage_log_id, {
      date_recorded: editMileageDate.value,
      current_mileage: Number(editMileageValue.value),
    });
    successMessage.value = res.data?.message || "Mileage record updated successfully.";
    editingMileageId.value = null;
    await loadRecords();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to update the mileage record.");
  } finally {
    loading.value = false;
  }
}

function beginServiceEdit(row) {
  editingServiceId.value = row.service_log_id;
  editServiceDate.value = row.service_date;
  editServiceText.value = row.service_performed;
}

async function saveServiceEdit(row) {
  errorMessage.value = "";
  successMessage.value = "";
  loading.value = true;

  try {
    const res = await mileageServiceServices.updateServiceLog(row.service_log_id, {
      service_date: editServiceDate.value,
      service_performed: editServiceText.value.trim(),
    });
    successMessage.value = res.data?.message || "Service record updated successfully.";
    editingServiceId.value = null;
    await loadRecords();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to update the service record.");
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  loadVehicles();
});
</script>

<template>
  <v-container class="py-8">
    <h1 class="text-h4 mb-4">Vehicle Mileage and Service Logs</h1>

    <v-progress-linear v-if="loading" indeterminate class="mb-4" />

    <v-alert v-if="successMessage" type="success" class="mb-4" data-testid="success-alert">
      {{ successMessage }}
    </v-alert>
    <v-alert v-if="errorMessage" type="error" class="mb-4" data-testid="error-alert">
      {{ errorMessage }}
    </v-alert>

    <v-card v-if="canManage" class="mb-6" elevation="1" rounded="lg">
      <v-card-text class="d-flex flex-wrap align-center ga-3">
        <v-text-field
          id="vehicle-id"
          v-model="vehicleId"
          class="flex-grow-1"
          label="Vehicle ID"
          type="number"
          density="comfortable"
          hide-details
        />
        <div v-if="searchedVehicle" class="text-h6">{{ searchedVehicle.name }}</div>
        <v-btn color="secondary" variant="outlined" @click="loadRecords">View records</v-btn>
      </v-card-text>
    </v-card>

    <v-card v-if="canManage && (mileageLoaded || serviceLoaded)" class="mb-6" elevation="1" rounded="lg">
      <v-card-title class="pt-4">
        Saved logs
        <span v-if="searchedVehicle" class="text-body-1 text-medium-emphasis">
          · {{ searchedVehicle.name }}
        </span>
      </v-card-title>
      <v-card-text>
        <v-row>
          <v-col cols="12" md="6">
            <div class="text-subtitle-1 mb-2">Mileage</div>
            <v-alert
              v-if="mileageLoaded && mileageRecords.length === 0"
              type="info"
              variant="tonal"
              data-testid="empty-mileage"
            >
              No mileage records for this vehicle.
            </v-alert>
            <v-table v-if="mileageRecords.length" data-testid="mileage-list" density="compact">
              <thead>
                <tr>
                  <th>Date recorded</th>
                  <th>Current mileage</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in mileageRecords" :key="row.mileage_log_id">
                  <td>
                    <v-text-field
                      v-if="editingMileageId === row.mileage_log_id"
                      v-model="editMileageDate"
                      type="date"
                      density="compact"
                      hide-details
                    />
                    <span v-else>{{ row.date_recorded }}</span>
                  </td>
                  <td>
                    <v-text-field
                      v-if="editingMileageId === row.mileage_log_id"
                      v-model="editMileageValue"
                      type="number"
                      density="compact"
                      hide-details
                    />
                    <span v-else>{{ row.current_mileage }}</span>
                  </td>
                  <td>
                    <v-btn
                      v-if="editingMileageId === row.mileage_log_id"
                      icon
                      size="small"
                      variant="text"
                      color="primary"
                      aria-label="Save mileage"
                      @click="saveMileageEdit(row)"
                    >
                      <v-icon size="small">mdi-check</v-icon>
                    </v-btn>
                    <v-btn
                      v-else
                      icon
                      size="small"
                      variant="text"
                      aria-label="Edit mileage"
                      @click="beginMileageEdit(row)"
                    >
                      <v-icon size="small">mdi-pencil</v-icon>
                    </v-btn>
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-col>
          <v-col cols="12" md="6">
            <div class="text-subtitle-1 mb-2">Service</div>
            <v-alert
              v-if="serviceLoaded && serviceRecords.length === 0"
              type="info"
              variant="tonal"
              data-testid="empty-service"
            >
              No service records for this vehicle.
            </v-alert>
            <v-table v-if="serviceRecords.length" data-testid="service-list" density="compact">
              <thead>
                <tr>
                  <th>Service date</th>
                  <th>Service performed</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in serviceRecords" :key="row.service_log_id">
                  <td>
                    <v-text-field
                      v-if="editingServiceId === row.service_log_id"
                      v-model="editServiceDate"
                      type="date"
                      density="compact"
                      hide-details
                    />
                    <span v-else>{{ row.service_date }}</span>
                  </td>
                  <td>
                    <v-text-field
                      v-if="editingServiceId === row.service_log_id"
                      v-model="editServiceText"
                      density="compact"
                      hide-details
                    />
                    <span v-else>{{ row.service_performed }}</span>
                  </td>
                  <td>
                    <v-btn
                      v-if="editingServiceId === row.service_log_id"
                      icon
                      size="small"
                      variant="text"
                      color="primary"
                      aria-label="Save service"
                      @click="saveServiceEdit(row)"
                    >
                      <v-icon size="small">mdi-check</v-icon>
                    </v-btn>
                    <v-btn
                      v-else
                      icon
                      size="small"
                      variant="text"
                      aria-label="Edit service"
                      @click="beginServiceEdit(row)"
                    >
                      <v-icon size="small">mdi-pencil</v-icon>
                    </v-btn>
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <v-card v-if="canManage" elevation="1" rounded="lg">
      <v-card-title class="pt-4">
        Add a log
        <span v-if="searchedVehicle" class="text-body-1 text-medium-emphasis">
          · {{ searchedVehicle.name }}
        </span>
      </v-card-title>
      <v-card-text>
        <v-row>
          <v-col cols="12" md="6">
            <div class="text-subtitle-1 mb-2">Mileage</div>
            <v-text-field id="date-recorded" v-model="dateRecorded" label="Date recorded" type="date" density="compact" />
            <v-text-field
              id="current-mileage"
              v-model="currentMileage"
              label="Current mileage"
              type="number"
              density="compact"
            />
            <v-btn class="oc-cta" color="primary" variant="elevated" @click="submitMileage">
              Record mileage
            </v-btn>
          </v-col>
          <v-col cols="12" md="6">
            <div class="text-subtitle-1 mb-2">Service</div>
            <div v-if="maintenanceLog" class="text-body-2 mb-3">
              From completed maintenance: {{ maintenanceLog.description }}
            </div>
            <v-text-field id="service-date" v-model="serviceDate" label="Service date" type="date" density="compact" />
            <v-textarea
              id="service-performed"
              v-model="servicePerformed"
              label="Service performed"
              density="compact"
              rows="2"
            />
            <v-btn class="oc-cta" color="primary" variant="elevated" @click="submitService">
              Record service
            </v-btn>
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>
  </v-container>
</template>
