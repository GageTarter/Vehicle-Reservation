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

function canReturn() {
  return isAdmin.value && reservation.value?.status === "Checked Out";
}

function canReturnForMaintenance() {
  return (
    isRequestor.value &&
    reservation.value?.status === "Checked Out" &&
    reservation.value?.maintenanceIssue
  );
}

function canAssignReplacement() {
  return isAdmin.value && reservation.value?.status === "awaiting_vehicle";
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
    const res = await checkoutServices.checkout(reservation.value.reservation_id);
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
    const res = await checkoutServices.returnVehicle(
      reservation.value.reservation_id
    );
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
    const res = await reservationServices.assign(reservation.value.reservation_id, {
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

        <v-card
          v-for="trip in myTrips"
          :key="trip.reservation_id"
          variant="outlined"
          rounded="lg"
          class="mb-4 pa-4"
        >
          <div class="d-flex flex-wrap align-center justify-space-between ga-4">
            <div>
              <div class="text-caption text-medium-emphasis">Vehicle</div>
              <div class="text-h6">{{ trip.vehicle_name || `Vehicle ${trip.vehicle_id}` }}</div>
              <div class="text-body-2">
                Reservation {{ trip.reservation_id }}
                · {{ displayWhen(trip.start_datetime, "") }} to {{ displayWhen(trip.end_datetime, "") }}
              </div>
            </div>
            <v-chip :color="statusColor(trip.status)" variant="tonal">{{ trip.status }}</v-chip>
          </div>
          <v-btn
            v-if="canCheckOutTrip(trip)"
            class="oc-cta mt-4 mr-2"
            color="primary"
            variant="elevated"
            :loading="loading"
            @click="checkOutTrip(trip)"
          >
            Check Out Vehicle
          </v-btn>
          <v-btn
            v-if="trip.maintenanceIssue"
            class="oc-cta mt-4"
            color="primary"
            variant="elevated"
            :loading="loading"
            @click="returnTrip(trip)"
          >
            Return for maintenance
          </v-btn>
        </v-card>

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
            <v-col v-if="reservation.return_history" cols="12">
              <div class="text-caption text-medium-emphasis">Return history</div>
              <div style="white-space: pre-line">{{ reservation.return_history }}</div>
            </v-col>
          </v-row>
        </v-sheet>
      </v-card-text>
      <v-card-actions class="px-4 pb-4">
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
      </v-card-actions>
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

        <v-table v-if="reservations.length" data-testid="reservation-list" hover>
          <thead>
            <tr>
              <th>Reservation</th>
              <th>Requestor</th>
              <th>Vehicle</th>
              <th>Status</th>
              <th>Checkout</th>
              <th>Return</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in reservations" :key="row.reservation_id">
              <td>{{ row.reservation_id }}</td>
              <td>{{ row.requester_name || row.requester_id }}</td>
              <td>{{ row.vehicle_name || row.vehicle_id }}</td>
              <td>
                <v-chip :color="statusColor(row.status)" size="small" variant="tonal">{{ row.status }}</v-chip>
              </td>
              <td>{{ displayWhen(row.checkout_datetime, "—") }}</td>
              <td>{{ displayWhen(row.return_datetime, "—") }}</td>
              <td>
                <v-btn variant="text" color="primary" class="oc-cta" @click="reservation = row">
                  View
                </v-btn>
              </td>
            </tr>
          </tbody>
        </v-table>

        <v-sheet
          v-if="reservation && isAdmin"
          rounded="lg"
          class="mt-6 pa-4"
          border
        >
          <div class="d-flex flex-wrap align-center justify-space-between ga-4 mb-4">
            <div>
              <div class="text-caption text-medium-emphasis">Reservation {{ reservation.reservation_id }}</div>
              <div class="text-h6">{{ reservation.vehicle_name || reservation.vehicle_id || "No vehicle" }}</div>
              <div class="text-body-2">{{ reservation.requester_name || reservation.requester_id }}</div>
            </div>
            <v-chip :color="statusColor(reservation.status)" variant="tonal">{{ reservation.status }}</v-chip>
          </div>
          <v-row class="mb-2">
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
            <v-col v-if="reservation.return_history" cols="12">
              <div class="text-caption text-medium-emphasis">Return history</div>
              <div style="white-space: pre-line">{{ reservation.return_history }}</div>
            </v-col>
          </v-row>
          <v-btn
            v-if="canReturn()"
            class="oc-cta"
            color="primary"
            variant="elevated"
            :loading="loading"
            @click="markAsReturned"
          >
            Mark as Returned
          </v-btn>
          <v-alert v-if="canAssignReplacement()" type="info" variant="tonal" class="mb-4">
            {{ reservation.vehicle_name || "This vehicle" }} was returned
            {{ displayWhen(reservation.return_datetime, "earlier") }}. Choose a different vehicle.
          </v-alert>
          <v-select
            v-if="canAssignReplacement()"
            v-model="replacementId"
            class="mt-4"
            :items="reservation.replacementVehicles || []"
            item-title="name"
            item-value="id"
            label="Replacement vehicle"
            density="comfortable"
            rounded="lg"
          />
          <v-btn
            v-if="canAssignReplacement()"
            class="oc-cta mt-2"
            color="primary"
            variant="elevated"
            :loading="loading"
            @click="assignReplacement"
          >
            Assign replacement
          </v-btn>
        </v-sheet>
      </v-card-text>
    </v-card>
  </v-container>
</template>
