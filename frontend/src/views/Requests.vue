<script setup>
import { computed, onMounted, ref } from "vue";
import Utils from "../config/utils.js";
import reservationServices from "../services/reservationServices.js";
import vehicleServices from "../services/vehicleServices.js";

const loading = ref(true);
const loadError = ref("");
const formError = ref("");
const dialog = ref(false);
const assignDialog = ref(false);
const saving = ref(false);
const editingId = ref(null);
const assignTarget = ref(null);
const assignVehicleId = ref(null);
const assignError = ref("");
const reservations = ref([]);
const drivers = ref([]);
const destinations = ref([]);
const vehicles = ref([]);

const emptyForm = () => ({
  partyName: "",
  driverId: null,
  destinationId: null,
  startAt: "",
  endAt: "",
  passengerCount: "",
  noteType: "",
  noteText: "",
});

const requestNotes = [
  { type: "vehicle", text: "Need a larger vehicle" },
  { type: "pickup", text: "Early pickup" },
  { type: "return", text: "Late return" },
  { type: "cargo", text: "Transporting equipment" },
  { type: "route", text: "Multiple stops" },
];

const form = ref(emptyForm());
const isRequestor = computed(() => Utils.getStore("user")?.role !== "admin");
const isAdmin = computed(() => Utils.getStore("user")?.role === "admin");

function canReassign(row) {
  return isAdmin.value && !["reserved", "Checked Out", "Returned"].includes(row.status);
}

const statusLabel = {
  requested: "Requested",
  awaiting_vehicle: "Awaiting vehicle",
  reserved: "Reserved",
  "Checked Out": "Checked out",
  Returned: "Returned",
};

function statusColor(status) {
  if (status === "Checked Out" || status === "reserved") {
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

function displayWhen(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value || "";
  }

  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (part) => String(part).padStart(2, "0");

  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} · ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function vehicleLabel(row) {
  if (row.vehicleName) {
    return row.vehicleName;
  }

  if (row.vehicleId) {
    return `Vehicle ${row.vehicleId}`;
  }

  return "No vehicle assigned";
}

function destinationName(id) {
  return destinations.value.find((item) => item.id === id)?.name || `Destination ${id}`;
}

function openCreate() {
  editingId.value = null;
  form.value = emptyForm();
  formError.value = "";
  dialog.value = true;
}

function openEdit(row) {
  editingId.value = row.id;
  form.value = {
    partyName: row.partyName || "",
    driverId: row.driverId,
    destinationId: row.destinationId,
    startAt: toLocalInput(row.startAt),
    endAt: toLocalInput(row.endAt),
    passengerCount: row.passengerCount,
    noteType: row.noteType || "",
    noteText: row.noteText || "",
  };
  formError.value = "";
  dialog.value = true;
}

function toLocalInput(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function validate() {
  if (!form.value.driverId) {
    return "Driver is required.";
  }

  if (!form.value.destinationId) {
    return "Destination is required.";
  }

  const passengers = Number(form.value.passengerCount);

  if (!Number.isInteger(passengers) || passengers < 1) {
    return "Number of people must be at least 1.";
  }

  const start = new Date(form.value.startAt);
  const end = new Date(form.value.endAt);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return "End must be after start.";
  }

  return "";
}

function chooseNote(text) {
  const match = requestNotes.find((note) => note.text === text);
  form.value.noteType = match?.type || "";
  form.value.noteText = text || "";
}

function payload() {
  return {
    partyName: form.value.partyName,
    driverId: form.value.driverId,
    destinationId: form.value.destinationId,
    startAt: new Date(form.value.startAt).toISOString(),
    endAt: new Date(form.value.endAt).toISOString(),
    passengerCount: Number(form.value.passengerCount),
    noteType: form.value.noteType,
    noteText: form.value.noteText,
  };
}

async function submit() {
  formError.value = validate();

  if (formError.value) {
    return;
  }

  saving.value = true;

  try {
    if (editingId.value) {
      const response = await reservationServices.update(editingId.value, payload());
      reservations.value = reservations.value.map((row) =>
        row.id === response.data.id ? response.data : row,
      );
    } else {
      const response = await reservationServices.create(payload());
      reservations.value = [...reservations.value, response.data];
    }

    dialog.value = false;
  } catch (err) {
    formError.value = err.response?.data?.message || "Unable to save the reservation.";
  } finally {
    saving.value = false;
  }
}

function selectedVehicleName() {
  return vehicles.value.find((vehicle) => vehicle.id === assignVehicleId.value)?.name || "";
}

function openAssign(row) {
  assignTarget.value = row;
  assignVehicleId.value = null;
  assignError.value = "";
  assignDialog.value = true;
}

async function reserveVehicle() {
  if (!assignVehicleId.value) {
    assignError.value = "Vehicle is required.";
    return;
  }

  saving.value = true;
  assignError.value = "";

  try {
    const response = await reservationServices.assign(assignTarget.value.id, {
      vehicleId: assignVehicleId.value,
    });
    const vehicleName = selectedVehicleName();
    reservations.value = reservations.value.map((row) =>
      row.id === response.data.id
        ? { ...response.data, vehicleName: response.data.vehicleName || vehicleName }
        : row,
    );
    assignDialog.value = false;
  } catch (err) {
    assignError.value = err.response?.data?.message || "Unable to assign the vehicle.";
  } finally {
    saving.value = false;
  }
}

async function markAwaiting(row) {
  try {
    const response = await reservationServices.assign(row.id, { vehicleId: null });
    reservations.value = reservations.value.map((item) =>
      item.id === response.data.id ? response.data : item,
    );
  } catch (err) {
    loadError.value = err.response?.data?.message || "Unable to mark awaiting vehicle.";
  }
}

onMounted(async () => {
  try {
    const requests = [
      reservationServices.list(),
      reservationServices.listDrivers(),
      reservationServices.listDestinations(),
    ];

    if (isAdmin.value) {
      requests.push(vehicleServices.getAll());
    }

    const [reservationResponse, driverResponse, destinationResponse, vehicleResponse] =
      await Promise.all(requests);
    reservations.value = reservationResponse.data;
    drivers.value = driverResponse.data;
    destinations.value = destinationResponse.data;
    vehicles.value = vehicleResponse?.data || [];
  } catch (err) {
    loadError.value = err.response?.data?.message || "Unable to load requests.";
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <v-container class="py-8">
    <div class="d-flex flex-wrap align-center justify-space-between ga-4 mb-6">
      <div>
        <h1 class="text-h4 mb-1">My Requests</h1>
        <p class="text-body-1 mb-0">Ask for a vehicle, then follow the trip from here.</p>
      </div>
      <v-btn v-if="isRequestor" color="primary" variant="elevated" class="oc-cta" @click="openCreate">
        + New Request
      </v-btn>
    </div>

    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-4" />
    <v-alert v-else-if="loadError" type="error" variant="tonal">{{ loadError }}</v-alert>
    <v-alert v-else-if="reservations.length === 0" type="info" variant="tonal">
      No requests yet. Create your first request.
    </v-alert>

    <v-card
      v-for="row in reservations"
      :key="row.id"
      class="mb-4"
      elevation="2"
      rounded="lg"
    >
      <v-card-text>
        <div class="d-flex flex-wrap align-start justify-space-between ga-4">
          <div>
            <div class="text-h6">{{ row.partyName || "Request" }}</div>
            <div class="text-body-2">
              Reservation {{ row.id }} · {{ destinationName(row.destinationId) }}
            </div>
          </div>
          <v-chip :color="statusColor(row.status)" variant="tonal">
            {{ statusLabel[row.status] || row.status }}
          </v-chip>
        </div>

        <v-row class="mt-2">
          <v-col cols="12" sm="6" md="3">
            <div class="text-caption text-medium-emphasis">Vehicle</div>
            <div>{{ vehicleLabel(row) }}</div>
          </v-col>
          <v-col cols="12" sm="6" md="3">
            <div class="text-caption text-medium-emphasis">People</div>
            <div>{{ row.passengerCount }} people</div>
          </v-col>
          <v-col cols="12" sm="6" md="3">
            <div class="text-caption text-medium-emphasis">Start</div>
            <div>{{ displayWhen(row.startAt) }}</div>
          </v-col>
          <v-col cols="12" sm="6" md="3">
            <div class="text-caption text-medium-emphasis">End</div>
            <div>{{ displayWhen(row.endAt) }}</div>
          </v-col>
          <v-col v-if="row.returnDatetime" cols="12" sm="6" md="3">
            <div class="text-caption text-medium-emphasis">Returned</div>
            <div>{{ displayWhen(row.returnDatetime) }}</div>
          </v-col>
        </v-row>

        <div v-if="row.noteText" class="text-body-2 mt-2">{{ row.noteText }}</div>
        <div v-if="row.returnHistory" class="mt-4">
          <div class="text-caption text-medium-emphasis">Return history</div>
          <div class="text-body-2" style="white-space: pre-line">{{ row.returnHistory }}</div>
        </div>

        <div class="d-flex flex-wrap align-center ga-2 mt-4">
          <v-btn
            v-if="isRequestor && row.status === 'requested'"
            icon="mdi-pencil"
            size="small"
            variant="text"
            aria-label="Edit request"
            @click="openEdit(row)"
          />
          <v-btn
            v-if="canReassign(row)"
            color="primary"
            variant="elevated"
            class="oc-cta"
            @click="openAssign(row)"
          >
            Assign vehicle
          </v-btn>
          <v-btn
            v-if="canReassign(row)"
            color="secondary"
            variant="outlined"
            class="oc-cta"
            @click="markAwaiting(row)"
          >
            Mark awaiting vehicle
          </v-btn>
        </div>
      </v-card-text>
    </v-card>

    <v-dialog v-model="dialog" max-width="560">
      <v-card rounded="lg">
        <v-card-title>{{ editingId ? "Edit request" : "New request" }}</v-card-title>
        <v-card-text>
          <v-alert v-if="formError" type="error" variant="tonal" class="mb-4">{{ formError }}</v-alert>
          <v-text-field v-model="form.partyName" label="Party or team name" density="comfortable" rounded="lg" />
          <v-select v-model="form.driverId" :items="drivers" item-title="name" item-value="id" label="Driver" density="comfortable" rounded="lg" />
          <v-select
            v-model="form.destinationId"
            :items="destinations"
            item-title="name"
            item-value="id"
            label="Destination"
            density="comfortable"
            rounded="lg"
          />
          <v-text-field v-model="form.startAt" label="Start" type="datetime-local" density="comfortable" rounded="lg" />
          <v-text-field v-model="form.endAt" label="End" type="datetime-local" density="comfortable" rounded="lg" />
          <v-text-field v-model="form.passengerCount" label="Number of people" type="number" density="comfortable" rounded="lg" />
          <v-select
            :model-value="form.noteText"
            :items="requestNotes"
            item-title="text"
            item-value="text"
            label="Note"
            clearable
            density="comfortable"
            rounded="lg"
            @update:model-value="chooseNote"
          />
        </v-card-text>
        <v-card-actions class="px-4 pb-4">
          <v-spacer />
          <v-btn color="secondary" variant="text" @click="dialog = false">Cancel</v-btn>
          <v-btn color="primary" variant="elevated" class="oc-cta" :loading="saving" @click="submit">
            {{ editingId ? "Save" : "Submit" }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="assignDialog" max-width="480">
      <v-card rounded="lg">
        <v-card-title>Assign vehicle</v-card-title>
        <v-card-text>
          <p v-if="assignTarget" class="mb-4">
            Reservation {{ assignTarget.id }} · {{ assignTarget.partyName || "Request" }}
          </p>
          <p v-if="assignTarget?.returnDatetime" class="mb-4">
            {{ assignTarget.vehicleName || "The vehicle" }} was returned
            {{ displayWhen(assignTarget.returnDatetime) }}.
          </p>
          <v-alert v-if="assignError" type="error" variant="tonal" class="mb-4">{{ assignError }}</v-alert>
          <v-select
            v-model="assignVehicleId"
            :items="vehicles"
            item-title="name"
            item-value="id"
            label="Vehicle"
            density="comfortable"
            rounded="lg"
          />
          <p v-if="selectedVehicleName()" class="mt-2">You are assigning {{ selectedVehicleName() }}.</p>
        </v-card-text>
        <v-card-actions class="px-4 pb-4">
          <v-spacer />
          <v-btn color="secondary" variant="text" @click="assignDialog = false">Cancel</v-btn>
          <v-btn color="primary" variant="elevated" class="oc-cta" :loading="saving" @click="reserveVehicle">Reserve</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>
