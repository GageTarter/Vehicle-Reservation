<script setup>
import { computed, onMounted, ref } from "vue";
import Utils from "../config/utils.js";
import { canReturnVehicle, isRequestor as roleIsRequestor } from "../config/roles.js";
import checkoutServices from "../services/checkoutServices.js";
import reservationServices from "../services/reservationServices.js";

const user = computed(() => Utils.getStore("user"));
const isRequestor = computed(() => roleIsRequestor(user.value));
const isAdmin = computed(() => canReturnVehicle(user.value));

const loading = ref(false);
const successMessage = ref("");
const errorMessage = ref("");
const reservationId = ref("");
const reservation = ref(null);
const reservations = ref([]);
const myTrips = ref([]);
const replacementId = ref(null);

function reservationKey(row) {
  return row?.reservation_id ?? row?.id;
}

function clearMessages() {
  successMessage.value = "";
  errorMessage.value = "";
}

function apiMessage(error, fallback) {
  return error?.response?.data?.message || fallback;
}

function canCheckout() {
  return (
    isRequestor.value &&
    ["Assigned", "reserved"].includes(reservation.value?.status) &&
    reservation.value?.vehicle_id
  );
}

function canReturnForMaintenance() {
  return (
    isRequestor.value &&
    reservation.value?.status === "Checked Out" &&
    reservation.value?.maintenanceIssue
  );
}

function statusColor(status) {
  if (status === "Checked Out") {
    return "primary";
  }

  if (status === "Returned") {
    return "success";
  }

  if (status === "awaiting_vehicle") {
    return "warning";
  }

  return "secondary";
}

function displayWhen(value, empty) {
  if (!value) {
    return empty;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (part) => String(part).padStart(2, "0");

  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} · ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function canCheckOutTrip(trip) {
  return ["Assigned", "reserved"].includes(trip.status) && trip.vehicle_id;
}

function historyLines(value) {
  return String(value || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

async function returnListedTrip(row) {
  reservation.value = row;
  await markAsReturned();
}

async function assignListedTrip(row) {
  reservation.value = row;
  await assignReplacement();
}

async function checkOutTrip(trip) {
  reservation.value = trip;
  await checkOutVehicle();
  await loadMyTrips();
}

async function loadReservation() {
  if (reservationId.value === "") {
    return;
  }

  clearMessages();
  loading.value = true;

  try {
    const res = await checkoutServices.getCheckoutReturn(reservationId.value);
    reservation.value = res.data?.reservation || res.data;
  } catch (error) {
    reservation.value = null;
    errorMessage.value = apiMessage(error, "Unable to load this reservation.");
  } finally {
    loading.value = false;
  }
}

async function checkOutVehicle() {
  if (!reservation.value) {
    return;
  }

  clearMessages();
  loading.value = true;

  try {
    const res = await checkoutServices.checkout(reservationKey(reservation.value));
    reservation.value = res.data?.reservation || reservation.value;
    successMessage.value =
      res.data?.message || "Vehicle checkout recorded successfully.";
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to record vehicle checkout.");
  } finally {
    loading.value = false;
  }
}

async function markAsReturned() {
  if (!reservation.value) {
    return;
  }

  clearMessages();
  loading.value = true;

  try {
    const res = await checkoutServices.returnVehicle(reservationKey(reservation.value));
    reservation.value = res.data?.reservation || reservation.value;
    successMessage.value =
      res.data?.message || "Vehicle return recorded successfully.";
    await loadStatus();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to record vehicle return.");
  } finally {
    loading.value = false;
  }
}

async function assignReplacement() {
  if (!reservation.value || !replacementId.value) {
    errorMessage.value = "Select a replacement vehicle.";
    return;
  }

  clearMessages();
  loading.value = true;

  try {
    const res = await reservationServices.assign(reservationKey(reservation.value), {
      vehicleId: replacementId.value,
    });
    reservation.value = {
      ...reservation.value,
      status: res.data.status,
      vehicle_id: res.data.vehicleId,
    };
    successMessage.value = "Replacement vehicle assigned.";
    replacementId.value = null;
    await loadStatus();
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to assign a replacement vehicle.");
  } finally {
    loading.value = false;
  }
}

async function loadMyTrips() {
  if (!isRequestor.value) {
    return;
  }

  try {
    const list = await reservationServices.list();
    const checkedOut = (Array.isArray(list.data) ? list.data : []).filter(
      (row) => ["Checked Out", "Assigned", "reserved"].includes(row.status) && row.vehicleId,
    );
    const detailed = [];

    for (const row of checkedOut) {
      const res = await checkoutServices.getCheckoutReturn(row.id);
      if (res.data?.reservation) {
        detailed.push(res.data.reservation);
      }
    }

    myTrips.value = detailed;
  } catch {
    myTrips.value = [];
  }
}

async function returnTrip(trip) {
  reservation.value = trip;
  await markAsReturned();
  await loadMyTrips();
}

async function loadStatus() {
  if (!isAdmin.value) {
    return;
  }

  loading.value = true;

  try {
    const res = await checkoutServices.getCheckoutStatus();
    reservations.value = Array.isArray(res.data) ? res.data : [];
  } catch (error) {
    errorMessage.value = apiMessage(
      error,
      "Unable to load checkout and return statuses."
    );
    reservations.value = [];
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  loadStatus();
  loadMyTrips();
});
</script>

<template>
  <v-container class="py-8">
    <h1 class="text-h4 mb-2">Checkout and Return</h1>
    <p class="text-body-1 mb-6">
      {{ isAdmin ? "Review trips, confirm returns, and assign a replacement." : "Check out the vehicle on your trip, or return it when it is not safe to drive." }}
    </p>

    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-4" />

    <v-alert
      v-if="successMessage"
      type="success"
      variant="tonal"
      class="mb-4"
      data-testid="success-alert"
    >
      {{ successMessage }}
    </v-alert>

    <v-alert
      v-if="errorMessage"
      type="error"
      variant="tonal"
      class="mb-4"
      data-testid="error-alert"
    >
      {{ errorMessage }}
    </v-alert>

    <v-card v-if="isRequestor" class="mb-6" elevation="2" rounded="lg">
      <v-card-title class="pt-4">My reservation</v-card-title>
      <v-card-text>
        <v-alert v-if="myTrips.length === 0" type="info" variant="tonal" class="mb-4">
          You do not have a trip with a vehicle yet.
        </v-alert>

        <v-expansion-panels v-if="myTrips.length" multiple variant="accordion" class="mb-6">
          <v-expansion-panel
            v-for="trip in myTrips"
            :key="trip.reservation_id"
            :value="trip.reservation_id"
            class="mb-3"
            rounded="lg"
          >
            <v-expansion-panel-title>
              <div class="d-flex flex-wrap align-center justify-space-between ga-3 w-100 pr-4">
                <div>
                  <div class="text-subtitle-1">{{ trip.vehicle_name || `Vehicle ${trip.vehicle_id}` }}</div>
                  <div class="text-body-2">Reservation {{ trip.reservation_id }}</div>
                </div>
                <v-chip :color="statusColor(trip.status)" size="small" variant="tonal" @click.stop>
                  {{ trip.status }}
                </v-chip>
              </div>
            </v-expansion-panel-title>
            <v-expansion-panel-text eager>
              <v-sheet rounded="lg" border class="pa-4">
                <v-row>
                  <v-col cols="12" sm="6">
                    <div class="text-caption text-medium-emphasis">Start</div>
                    <div>{{ displayWhen(trip.start_datetime, "") }}</div>
                  </v-col>
                  <v-col cols="12" sm="6">
                    <div class="text-caption text-medium-emphasis">End</div>
                    <div>{{ displayWhen(trip.end_datetime, "") }}</div>
                  </v-col>
                  <v-col cols="12" sm="6">
                    <div class="text-caption text-medium-emphasis">Checkout</div>
                    <div>{{ displayWhen(trip.checkout_datetime, "Not checked out") }}</div>
                  </v-col>
                  <v-col cols="12" sm="6">
                    <div class="text-caption text-medium-emphasis">Return</div>
                    <div>{{ displayWhen(trip.return_datetime, "Not returned") }}</div>
                  </v-col>
                </v-row>
              </v-sheet>
              <v-sheet v-if="historyLines(trip.return_history).length" rounded="lg" border class="pa-4 mt-4">
                <div class="text-subtitle-2 mb-2">Return history</div>
                <div
                  v-for="(line, index) in historyLines(trip.return_history)"
                  :key="index"
                  class="text-body-2"
                  :class="{ 'mt-2': index > 0 }"
                >
                  {{ line }}
                </div>
              </v-sheet>
              <div class="d-flex flex-wrap ga-2 mt-4">
                <v-btn
                  v-if="canCheckOutTrip(trip)"
                  class="oc-cta"
                  color="primary"
                  variant="elevated"
                  :loading="loading"
                  @click.stop="checkOutTrip(trip)"
                >
                  Check Out Vehicle
                </v-btn>
                <v-btn
                  v-if="trip.status === 'Checked Out' && trip.maintenanceIssue"
                  class="oc-cta"
                  color="primary"
                  variant="elevated"
                  :loading="loading"
                  @click.stop="returnTrip(trip)"
                >
                  Return for maintenance
                </v-btn>
              </div>
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>

        <v-row align="center">
          <v-col cols="12" md="6">
            <v-text-field
              id="reservation-id"
              v-model="reservationId"
              label="Reservation ID"
              type="number"
              density="comfortable"
              rounded="lg"
              hide-details
            />
          </v-col>
          <v-col cols="12" md="auto">
            <v-btn color="secondary" variant="outlined" class="oc-cta" @click="loadReservation">
              Open reservation
            </v-btn>
          </v-col>
        </v-row>

        <v-sheet
          v-if="reservation"
          data-testid="reservation-details"
          rounded="lg"
          color="surface"
          class="mt-6 pa-4"
          border
        >
          <div class="d-flex align-center justify-space-between mb-4">
            <div class="text-h6">{{ reservation.vehicle_name || reservation.vehicle_id || "No vehicle" }}</div>
            <v-chip :color="statusColor(reservation.status)" variant="tonal">{{ reservation.status }}</v-chip>
          </div>
          <v-row>
            <v-col cols="12" sm="6">
              <div class="text-caption text-medium-emphasis">Reservation ID</div>
              <div>{{ reservation.reservation_id }}</div>
            </v-col>
            <v-col cols="12" sm="6">
              <div class="text-caption text-medium-emphasis">Start</div>
              <div>{{ displayWhen(reservation.start_datetime, "") }}</div>
            </v-col>
            <v-col cols="12" sm="6">
              <div class="text-caption text-medium-emphasis">End</div>
              <div>{{ displayWhen(reservation.end_datetime, "") }}</div>
            </v-col>
            <v-col cols="12" sm="6">
              <div class="text-caption text-medium-emphasis">Checkout</div>
              <div>{{ displayWhen(reservation.checkout_datetime, "Not checked out") }}</div>
            </v-col>
            <v-col cols="12" sm="6">
              <div class="text-caption text-medium-emphasis">Return</div>
              <div>{{ displayWhen(reservation.return_datetime, "Not returned") }}</div>
            </v-col>
            <v-col v-if="historyLines(reservation.return_history).length" cols="12">
              <div class="text-caption text-medium-emphasis">Return history</div>
              <div
                v-for="(line, index) in historyLines(reservation.return_history)"
                :key="index"
                class="text-body-2"
                :class="{ 'mt-2': index > 0 }"
              >
                {{ line }}
              </div>
            </v-col>
          </v-row>
          <div class="d-flex flex-wrap ga-2 mt-4">
            <v-btn
              v-if="canCheckout()"
              class="oc-cta"
              color="primary"
              variant="elevated"
              :loading="loading"
              @click="checkOutVehicle"
            >
              Check Out Vehicle
            </v-btn>
            <v-btn
              v-if="canReturnForMaintenance()"
              class="oc-cta"
              color="primary"
              variant="elevated"
              :loading="loading"
              @click="markAsReturned"
            >
              Return for maintenance
            </v-btn>
          </div>
        </v-sheet>
      </v-card-text>
    </v-card>

    <v-card v-if="isAdmin" elevation="2" rounded="lg">
      <v-card-title class="pt-4">Checkout and return statuses</v-card-title>
      <v-card-text>
        <v-alert
          v-if="!loading && reservations.length === 0"
          type="info"
          variant="tonal"
          data-testid="empty-reservations"
        >
          No reservations require checkout or return.
        </v-alert>

        <v-expansion-panels
          v-if="reservations.length"
          data-testid="reservation-list"
          multiple
          variant="accordion"
        >
          <v-expansion-panel
            v-for="row in reservations"
            :key="row.reservation_id"
            :value="row.reservation_id"
            class="mb-3"
            rounded="lg"
          >
            <v-expansion-panel-title>
              <div class="d-flex flex-wrap align-center justify-space-between ga-3 w-100 pr-4">
                <div>
                  <div class="text-subtitle-1">{{ row.vehicle_name || row.vehicle_id || "No vehicle" }}</div>
                  <div class="text-body-2">
                    Reservation {{ row.reservation_id }} · {{ row.requester_name || row.requester_id }}
                  </div>
                  <div class="text-body-2">{{ displayWhen(row.checkout_datetime, "Not checked out") }}</div>
                </div>
                <v-chip :color="statusColor(row.status)" size="small" variant="tonal" @click.stop>
                  {{ row.status }}
                </v-chip>
              </div>
            </v-expansion-panel-title>
            <v-expansion-panel-text eager>
              <v-sheet rounded="lg" border class="pa-4">
                <v-row>
                  <v-col cols="12" sm="6">
                    <div class="text-caption text-medium-emphasis">Start</div>
                    <div>{{ displayWhen(row.start_datetime, "") }}</div>
                  </v-col>
                  <v-col cols="12" sm="6">
                    <div class="text-caption text-medium-emphasis">End</div>
                    <div>{{ displayWhen(row.end_datetime, "") }}</div>
                  </v-col>
                  <v-col cols="12" sm="6">
                    <div class="text-caption text-medium-emphasis">Checkout</div>
                    <div>{{ displayWhen(row.checkout_datetime, "Not checked out") }}</div>
                  </v-col>
                  <v-col cols="12" sm="6">
                    <div class="text-caption text-medium-emphasis">Return</div>
                    <div>{{ displayWhen(row.return_datetime, "Not returned") }}</div>
                  </v-col>
                </v-row>
              </v-sheet>
              <v-sheet v-if="historyLines(row.return_history).length" rounded="lg" border class="pa-4 mt-4">
                <div class="text-subtitle-2 mb-2">Return history</div>
                <div
                  v-for="(line, index) in historyLines(row.return_history)"
                  :key="index"
                  class="text-body-2"
                  :class="{ 'mt-2': index > 0 }"
                >
                  {{ line }}
                </div>
              </v-sheet>
              <div v-if="row.status === 'Checked Out'" class="d-flex flex-wrap align-center justify-space-between ga-4 mt-4">
                <div class="text-body-2">{{ row.vehicle_name || "This vehicle" }} is checked out. Confirm it is back.</div>
                <v-btn
                  class="oc-cta"
                  color="primary"
                  variant="elevated"
                  :loading="loading"
                  @click.stop="returnListedTrip(row)"
                >
                  Mark as Returned
                </v-btn>
              </div>
              <v-alert v-if="row.status === 'awaiting_vehicle'" type="info" variant="tonal" class="mt-4">
                {{ row.vehicle_name || "This vehicle" }} was returned
                {{ displayWhen(row.return_datetime, "earlier") }}. Choose a different vehicle.
              </v-alert>
              <v-select
                v-if="row.status === 'awaiting_vehicle'"
                v-model="replacementId"
                class="mt-4"
                :items="row.replacementVehicles || []"
                item-title="name"
                item-value="id"
                label="Replacement vehicle"
                density="comfortable"
                rounded="lg"
                @click.stop
              />
              <v-btn
                v-if="row.status === 'awaiting_vehicle'"
                class="oc-cta mt-2"
                color="primary"
                variant="elevated"
                :loading="loading"
                @click.stop="assignListedTrip(row)"
              >
                Assign replacement
              </v-btn>
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>
      </v-card-text>
    </v-card>
  </v-container>
</template>
