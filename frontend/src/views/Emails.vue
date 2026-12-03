<script setup>
import { computed, onMounted, ref } from "vue";
import Utils from "../config/utils.js";
import reservationServices from "../services/reservationServices.js";

const loading = ref(true);
const loadError = ref("");
const reservations = ref([]);
const destinations = ref([]);
const viewer = computed(() => Utils.getStore("user"));

const emails = computed(() =>
  reservations.value.filter((row) => viewer.value?.userId && row.requestorUserId === viewer.value.userId)
);

const statusLabel = {
  requested: "Requested",
  awaiting_vehicle: "Awaiting vehicle",
  reserved: "Reserved",
  "Checked Out": "Checked out",
  Returned: "Returned",
};

function displayWhen(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value || "";
  }

  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (part) => String(part).padStart(2, "0");

  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} · ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function destinationName(id) {
  return destinations.value.find((item) => item.id === id)?.name || `Destination ${id}`;
}

function statusEmailBody(row) {
  const status = statusLabel[row.status] || row.status;
  return `Status: ${status}. Destination: ${destinationName(row.destinationId)}. Start: ${displayWhen(row.startAt)}.`;
}

onMounted(async () => {
  try {
    const [reservationResponse, destinationResponse] = await Promise.all([
      reservationServices.list(),
      reservationServices.listDestinations(),
    ]);
    reservations.value = reservationResponse.data;
    destinations.value = destinationResponse.data;
  } catch (error) {
    loadError.value = error.response?.data?.message || "Unable to load emails.";
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <v-container class="py-8">
    <h1 class="text-h4 mb-6">Emails</h1>
    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-4" />
    <v-alert v-else-if="loadError" type="error" variant="tonal">{{ loadError }}</v-alert>
    <v-alert v-else-if="emails.length === 0" type="info" variant="tonal">
      No emails yet.
    </v-alert>

    <v-sheet
      v-for="row in emails"
      :key="row.id"
      rounded="lg"
      border
      class="mb-4 overflow-hidden"
    >
      <div class="d-flex align-center ga-2 px-4 py-3 bg-primary">
        <v-icon color="white" size="small">mdi-email-outline</v-icon>
        <span class="text-subtitle-2 text-white">Email</span>
      </div>
      <div class="px-4 py-3">
        <div class="text-body-2"><span class="text-medium-emphasis">From:</span> OC Vehicle Scheduling</div>
        <div class="text-body-2"><span class="text-medium-emphasis">To:</span> {{ viewer?.email }}</div>
        <div class="text-body-2 mb-3">
          <span class="text-medium-emphasis">Subject:</span> Reservation status updated
        </div>
        <v-divider class="mb-3" />
        <p class="text-body-1 mb-0">{{ statusEmailBody(row) }}</p>
      </div>
    </v-sheet>
  </v-container>
</template>
