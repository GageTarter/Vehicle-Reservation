<script setup>
import { computed, onMounted, ref } from "vue";
import Utils from "../config/utils.js";
import { canReportIssue, canReviewIssues } from "../config/roles.js";
import issueServices from "../services/issueServices.js";
import reservationServices from "../services/reservationServices.js";
import checkoutServices from "../services/checkoutServices.js";

const ISSUE_TYPES = [
  "Low Gas",
  "Dirty Vehicle",
  "Maintenance Needed",
  "Faulty brakes",
  "Alignment issues",
  "Steering problem",
  "Tire failure",
  "Engine failure",
];
const UNSAFE_ISSUE_TYPES = new Set([
  "Maintenance Needed",
  "Faulty brakes",
  "Alignment issues",
  "Steering problem",
  "Tire failure",
  "Engine failure",
]);
const STATUSES = ["Open", "In Progress", "Resolved"];

const user = computed(() => Utils.getStore("user"));
const isRequestor = computed(() => canReportIssue(user.value));
const isAdmin = computed(() => canReviewIssues(user.value));

const loading = ref(false);
const successMessage = ref("");
const errorMessage = ref("");

const vehicleId = ref("");
const reservationId = ref("");
const issueType = ref("");
const description = ref("");

const issues = ref([]);
const historyVehicleId = ref("");
const historyIssues = ref([]);
const historyLoaded = ref(false);
const selectedIssue = ref(null);
const checkedOutVehicleIds = ref(new Set());
const checkedOutTrips = ref([]);
const nextStatus = ref("");
const editingId = ref(null);
const editDialog = ref(false);
const editVehicleId = ref("");
const editReservationId = ref("");
const editIssueType = ref("");
const editDescription = ref("");

function clearMessages() {
  successMessage.value = "";
  errorMessage.value = "";
}

function apiMessage(error, fallback) {
  return error?.response?.data?.message || fallback;
}

function issuePayload() {
  const payload = {
    vehicle_id: Number(vehicleId.value),
    issue_type: issueType.value,
    description: description.value.trim(),
  };

  if (reservationId.value !== "") {
    payload.reservation_id = Number(reservationId.value);
  }

  return payload;
}

function resetForm() {
  vehicleId.value = "";
  reservationId.value = "";
  issueType.value = "";
  description.value = "";
}

function editPayload() {
  const payload = {
    vehicle_id: Number(editVehicleId.value),
    issue_type: editIssueType.value,
    description: editDescription.value.trim(),
  };

  if (editReservationId.value !== "") {
    payload.reservation_id = Number(editReservationId.value);
  }

  return payload;
}

function closeEdit() {
  editDialog.value = false;
  editingId.value = null;
  editVehicleId.value = "";
  editReservationId.value = "";
  editIssueType.value = "";
  editDescription.value = "";
}

async function reportIssue() {
  clearMessages();

  if (!issueType.value || !description.value?.trim()) {
    errorMessage.value = "Issue type and description are required.";
    return;
  }

  loading.value = true;

  try {
    const res = await issueServices.createIssue(issuePayload());
    successMessage.value =
      res.data?.message || "Vehicle issue reported successfully.";
    resetForm();
    await loadIssues();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to report the vehicle issue.");
  } finally {
    loading.value = false;
  }
}

function startEdit(issue) {
  clearMessages();
  editingId.value = issue.issue_id;
  editVehicleId.value = String(issue.vehicle_id ?? "");
  editReservationId.value =
    issue.reservation_id === null || issue.reservation_id === undefined
      ? ""
      : String(issue.reservation_id);
  editIssueType.value = issue.issue_type;
  editDescription.value = issue.description;
  editDialog.value = true;
}

async function saveIssue() {
  if (!editingId.value) {
    return;
  }

  clearMessages();

  if (!editIssueType.value || !editDescription.value?.trim()) {
    errorMessage.value = "Issue type and description are required.";
    return;
  }

  loading.value = true;

  try {
    const res = await issueServices.updateIssue(editingId.value, editPayload());
    successMessage.value =
      res.data?.message || "Vehicle issue updated successfully.";
    closeEdit();
    await loadIssues();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to update the vehicle issue.");
  } finally {
    loading.value = false;
  }
}

async function loadCheckedOutVehicles() {
  if (!isRequestor.value) {
    return;
  }

  try {
    const list = await reservationServices.list();
    const checkedOut = (Array.isArray(list.data) ? list.data : []).filter(
      (row) => row.status === "Checked Out" && row.vehicleId,
    );
    const detailed = [];

    for (const row of checkedOut) {
      const res = await checkoutServices.getCheckoutReturn(row.id);
      if (res.data?.reservation) {
        detailed.push(res.data.reservation);
      }
    }

    checkedOutTrips.value = detailed;
    checkedOutVehicleIds.value = new Set(detailed.map((trip) => trip.vehicle_id));
  } catch {
    checkedOutTrips.value = [];
    checkedOutVehicleIds.value = new Set();
  }
}

function useCheckedOutTrip(trip) {
  vehicleId.value = String(trip.vehicle_id);
  reservationId.value = String(trip.reservation_id);
}

function vehicleLabel(issue) {
  if (issue.vehicle_name) {
    return issue.vehicle_name;
  }

  const trip = checkedOutTrips.value.find((row) => row.vehicle_id === issue.vehicle_id);
  return trip?.vehicle_name || `Vehicle ${issue.vehicle_id}`;
}

function canReturnForMaintenance(issue) {
  return (
    UNSAFE_ISSUE_TYPES.has(issue.issue_type) &&
    issue.status === "Open" &&
    checkedOutVehicleIds.value.has(issue.vehicle_id)
  );
}

async function returnForMaintenance(issue) {
  const list = await reservationServices.list();
  const trip = (Array.isArray(list.data) ? list.data : []).find(
    (row) => row.status === "Checked Out" && row.vehicleId === issue.vehicle_id,
  );

  if (!trip) {
    errorMessage.value = "No checked-out trip was found for this vehicle.";
    return;
  }

  clearMessages();
  loading.value = true;

  try {
    const res = await checkoutServices.returnVehicle(trip.id);
    successMessage.value =
      res.data?.message || "Vehicle returned. The trip is back with the assigning area for a replacement.";
    await loadCheckedOutVehicles();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to return this vehicle.");
  } finally {
    loading.value = false;
  }
}

async function loadIssues() {
  if (!isAdmin.value && !isRequestor.value) {
    return;
  }

  loading.value = true;

  try {
    const res = await issueServices.getIssues();
    issues.value = Array.isArray(res.data) ? res.data : res.data?.issues || [];
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to load vehicle issues.");
    issues.value = [];
  } finally {
    loading.value = false;
  }
}

function isIssueVisible(issue) {
  return selectedIssue.value?.issue_id === issue.issue_id;
}

async function loadIssue(issueId) {
  clearMessages();
  selectedIssue.value = null;

  try {
    const res = await issueServices.getIssue(issueId);
    selectedIssue.value = res.data?.issue || res.data;
    nextStatus.value = selectedIssue.value?.status || "";
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to load this vehicle issue.");
  }
}

async function toggleIssueView(issue) {
  if (isIssueVisible(issue)) {
    selectedIssue.value = null;
    return;
  }

  await loadIssue(issue.issue_id);
}

async function updateStatus() {
  if (!selectedIssue.value) {
    return;
  }

  clearMessages();
  loading.value = true;

  try {
    const id = selectedIssue.value.issue_id;
    const res = await issueServices.updateIssueStatus(id, nextStatus.value);
    selectedIssue.value = res.data?.issue || {
      ...selectedIssue.value,
      status: nextStatus.value,
    };
    successMessage.value =
      res.data?.message || "Vehicle issue status updated successfully.";
    await loadIssues();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to update issue status.");
  } finally {
    loading.value = false;
  }
}

async function deleteIssue(issueId) {
  clearMessages();
  loading.value = true;

  try {
    await issueServices.deleteIssue(issueId);
    successMessage.value = "Vehicle issue deleted successfully.";
    if (selectedIssue.value?.issue_id === issueId) {
      selectedIssue.value = null;
    }
    await loadIssues();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to delete the vehicle issue.");
  } finally {
    loading.value = false;
  }
}

async function loadHistory() {
  clearMessages();
  historyLoaded.value = false;
  historyIssues.value = [];

  if (historyVehicleId.value === "") {
    errorMessage.value = "Select a vehicle to view issue history.";
    return;
  }

  loading.value = true;

  try {
    const res = await issueServices.getVehicleIssues(historyVehicleId.value);
    historyIssues.value = Array.isArray(res.data)
      ? res.data
      : res.data?.issues || [];
    historyLoaded.value = true;
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to load vehicle issue history.");
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  loadIssues();
  loadCheckedOutVehicles();
});
</script>

<template>
  <v-container class="py-8">
    <h1 class="text-h4 mb-4">{{ isRequestor && !isAdmin ? "Report a vehicle issue" : "Vehicle issues" }}</h1>

    <v-progress-linear v-if="loading" indeterminate class="mb-4" />

    <v-alert
      v-if="successMessage"
      type="success"
      class="mb-4"
      data-testid="success-alert"
    >
      {{ successMessage }}
    </v-alert>

    <v-alert
      v-if="errorMessage"
      type="error"
      class="mb-4"
      data-testid="error-alert"
    >
      {{ errorMessage }}
    </v-alert>

    <v-card v-if="isRequestor" class="mb-6 pa-4" elevation="2">
      <v-card-title>Report a vehicle issue</v-card-title>
      <v-card-text>
        <v-alert v-if="checkedOutTrips.length" type="info" class="mb-4" data-testid="checked-out-vehicles">
          <p class="mb-2">You have this vehicle checked out. Report a problem for this vehicle.</p>
          <div v-for="trip in checkedOutTrips" :key="trip.reservation_id" class="mb-2">
            <p>{{ trip.vehicle_name || `Vehicle ${trip.vehicle_id}` }} · reservation {{ trip.reservation_id }}</p>
            <v-btn size="small" color="primary" variant="outlined" @click="useCheckedOutTrip(trip)">
              Report this vehicle
            </v-btn>
          </div>
        </v-alert>
        <v-alert v-else type="info" class="mb-4">
          You do not have a vehicle checked out. A report still needs the vehicle from your reservation.
        </v-alert>
        <v-text-field
          id="vehicle-id"
          v-model="vehicleId"
          label="Vehicle ID for this report"
          type="number"
        />
        <v-text-field
          id="reservation-id"
          v-model="reservationId"
          label="Reservation ID (optional)"
          type="number"
        />
        <v-select
          id="issue-type"
          v-model="issueType"
          label="Issue type"
          :items="ISSUE_TYPES"
        />
        <v-textarea
          id="issue-description"
          v-model="description"
          label="Description"
        />
      </v-card-text>
      <v-card-actions>
        <v-btn
          class="oc-cta"
          color="primary"
          variant="elevated"
          :loading="loading"
          @click="reportIssue"
        >
          Report Issue
        </v-btn>
      </v-card-actions>
    </v-card>

    <v-card v-if="isRequestor" class="mb-6 pa-4" elevation="2">
      <v-card-title>My reported issues</v-card-title>
      <v-card-text>
        <v-table v-if="issues.length" data-testid="my-issue-list">
          <thead>
            <tr>
              <th>Vehicle</th>
              <th>Type</th>
              <th>Description</th>
              <th>Report date</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="issue in issues" :key="issue.issue_id">
              <td>{{ vehicleLabel(issue) }}</td>
              <td>{{ issue.issue_type }}</td>
              <td>{{ issue.description }}</td>
              <td>{{ issue.reported_date }}</td>
              <td>{{ issue.status }}</td>
              <td>
                <div class="d-flex align-center ga-6">
                  <v-btn
                    icon
                    size="small"
                    variant="text"
                    :aria-label="isIssueVisible(issue) ? 'Unsee issue' : 'See issue'"
                    @click="toggleIssueView(issue)"
                  >
                    <v-icon size="small">
                      {{ isIssueVisible(issue) ? "mdi-eye-off" : "mdi-eye" }}
                    </v-icon>
                  </v-btn>
                  <v-btn
                    v-if="canReturnForMaintenance(issue)"
                    size="small"
                    color="primary"
                    variant="elevated"
                    class="oc-cta"
                    @click="returnForMaintenance(issue)"
                  >
                    Return for maintenance
                  </v-btn>
                  <v-btn
                    icon
                    size="small"
                    variant="text"
                    aria-label="Edit issue"
                    @click="startEdit(issue)"
                  >
                    <v-icon size="small">mdi-pencil</v-icon>
                  </v-btn>
                  <v-btn
                    icon
                    size="small"
                    variant="text"
                    aria-label="Delete issue"
                    @click="deleteIssue(issue.issue_id)"
                  >
                    <v-icon size="small">mdi-trash-can</v-icon>
                  </v-btn>
                </div>
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-card-text>
    </v-card>

    <v-card
      v-if="isRequestor && selectedIssue"
      class="mb-6 pa-4"
      elevation="2"
      data-testid="my-issue-detail"
    >
      <v-card-title>Issue details</v-card-title>
      <v-card-text>
        <p>{{ selectedIssue.issue_type }}</p>
        <p>{{ selectedIssue.description }}</p>
        <p>{{ selectedIssue.reported_date }}</p>
        <p>{{ selectedIssue.status }}</p>
      </v-card-text>
    </v-card>

    <v-card v-if="isAdmin" class="mb-6 pa-4" elevation="2">
      <v-card-title>Reported vehicle issues</v-card-title>
      <v-card-text>
        <v-table v-if="issues.length" data-testid="issue-list">
          <thead>
            <tr>
              <th>Type</th>
              <th>Description</th>
              <th>Reporting user</th>
              <th>Report date</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="issue in issues" :key="issue.issue_id">
              <td>{{ issue.issue_type }}</td>
              <td>{{ issue.description }}</td>
              <td>{{ issue.reported_by }}</td>
              <td>{{ issue.reported_date }}</td>
              <td>{{ issue.status }}</td>
              <td>
                <v-btn
                  icon
                  size="small"
                  variant="text"
                  :aria-label="isIssueVisible(issue) ? 'Unsee issue' : 'See issue'"
                  @click="toggleIssueView(issue)"
                >
                  <v-icon size="small">
                    {{ isIssueVisible(issue) ? "mdi-eye-off" : "mdi-eye" }}
                  </v-icon>
                </v-btn>
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-card-text>
    </v-card>

    <v-card v-if="isAdmin && selectedIssue" class="mb-6 pa-4" elevation="2">
      <v-card-title>Update status</v-card-title>
      <v-card-text>
        <p>{{ selectedIssue.issue_type }} — {{ selectedIssue.description }}</p>
        <p>Current status: {{ selectedIssue.status }}</p>
        <v-select v-model="nextStatus" label="Status" :items="STATUSES" />
      </v-card-text>
      <v-card-actions>
        <v-btn
          class="oc-cta"
          color="primary"
          variant="elevated"
          :loading="loading"
          @click="updateStatus"
        >
          Update Status
        </v-btn>
      </v-card-actions>
    </v-card>

    <v-dialog v-model="editDialog" max-width="600">
      <v-card rounded="lg" class="pa-4" data-testid="edit-issue-dialog">
        <v-card-title>Edit a vehicle issue</v-card-title>
        <v-card-text>
          <v-alert
            v-if="errorMessage"
            type="error"
            density="compact"
            class="mb-4"
          >
            {{ errorMessage }}
          </v-alert>
          <v-text-field
            id="edit-vehicle-id"
            v-model="editVehicleId"
            label="Vehicle ID for this report"
            type="number"
          />
          <v-text-field
            id="edit-reservation-id"
            v-model="editReservationId"
            label="Reservation ID (optional)"
            type="number"
          />
          <v-select
            id="edit-issue-type"
            v-model="editIssueType"
            label="Issue type"
            :items="ISSUE_TYPES"
          />
          <v-textarea
            id="edit-issue-description"
            v-model="editDescription"
            label="Description"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn color="secondary" variant="text" @click="closeEdit">Cancel</v-btn>
          <v-btn
            class="oc-cta"
            color="primary"
            variant="elevated"
            :loading="loading"
            @click="saveIssue"
          >
            Save Changes
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-card v-if="isAdmin" class="pa-4" elevation="2">
      <v-card-title>Vehicle issue history</v-card-title>
      <v-card-text>
        <v-text-field
          id="history-vehicle-id"
          v-model="historyVehicleId"
          label="Vehicle ID"
          type="number"
        />
        <v-btn color="secondary" variant="outlined" class="mb-4" @click="loadHistory">
          View history
        </v-btn>

        <v-alert
          v-if="historyLoaded && historyIssues.length === 0"
          type="info"
          data-testid="empty-history"
        >
          No reported issues for this vehicle.
        </v-alert>

        <v-table v-if="historyIssues.length" data-testid="issue-history">
          <thead>
            <tr>
              <th>Type</th>
              <th>Description</th>
              <th>Report date</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="issue in historyIssues" :key="issue.issue_id">
              <td>{{ issue.issue_type }}</td>
              <td>{{ issue.description }}</td>
              <td>{{ issue.reported_date }}</td>
              <td>{{ issue.status }}</td>
            </tr>
          </tbody>
        </v-table>
      </v-card-text>
    </v-card>
  </v-container>
</template>
