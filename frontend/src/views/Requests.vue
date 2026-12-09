<!-- TODO: split by concern -->
<script setup>
import { computed, onMounted, ref } from "vue";
import Utils from "../config/utils.js";
import { canReturnVehicle, isRequestor as roleIsRequestor } from "../config/roles.js";
import checkoutServices from "../services/checkoutServices.js";
import reservationServices from "../services/reservationServices.js";
import vehicleServices from "../services/vehicleServices.js";
import { canCancelTrip, canEditTrip } from "../config/reservationRules.js";
import CancelReservationDialog from "../components/CancelReservationDialog.vue";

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
const checkoutById = ref({});
const returningId = ref(null);
const returnNotice = ref({});
const returnError = ref({});
const pageNotice = ref("");
const cancelOpen = ref(false);
const cancelTarget = ref(null);
const user = computed(() => Utils.getStore("user"));
const canMarkReturned = computed(() => canReturnVehicle(user.value));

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
  Cancelled: "Cancelled",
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

  if (status === "Cancelled") {
    return "error";
  }

  return "secondary";
}

const viewer = computed(() => Utils.getStore("user"));

const seesPickupInstructions = computed(
  () => !["admin", "area_admin", "system_admin"].includes(viewer.value?.role)
);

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

function driverLabel(row) {
  if (row.driverName) {
    return row.driverName;
  }

  const driver = drivers.value.find((item) => item.id === row.driverId);
  if (driver) {
    return `${driver.name || ""} ${driver.lastName || ""}`.trim() || `Driver ${row.driverId}`;
  }

  return row.driverId ? `Driver ${row.driverId}` : "No driver";
}

function areaLabel(row) {
  if (row.areaName) {
    return row.areaName;
  }

  if (row.driverArea) {
    return row.driverArea;
  }

  return "No area yet";
}

function destinationName(id) {
  return destinations.value.find((item) => item.id === id)?.name || `Destination ${id}`;
}

function historyLines(row) {
  return String(row.returnHistory || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseHistoryLine(line) {
  const parts = String(line)
    .split(" — ")
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length >= 3) {
    return {
      stamp: parts[0],
      vehicle: parts[1],
      note: parts.slice(2).join(" — "),
    };
  }

  if (parts.length === 2) {
    return { stamp: parts[0], vehicle: null, note: parts[1] };
  }

  return { stamp: null, vehicle: null, note: line };
}

function historyGroups(row) {
  const groups = [];

  for (const entry of historyLines(row).map(parseHistoryLine)) {
    const last = groups[groups.length - 1];

    if (entry.vehicle && last && last.vehicle === entry.vehicle) {
      last.items.push({ stamp: entry.stamp, note: entry.note });
      continue;
    }

    groups.push({
      vehicle: entry.vehicle,
      items: [{ stamp: entry.stamp, note: entry.note }],
    });
  }

  return groups;
}

function onPanels(ids) {
  (ids || []).forEach((id) => loadCheckout(id));
}

async function loadCheckout(id) {
  const current = checkoutById.value[id];

  if (!id || current?.loaded || current?.loading) {
    return;
  }

  checkoutById.value = { ...checkoutById.value, [id]: { loading: true } };

  try {
    const response = await checkoutServices.getCheckoutReturn(id);
    checkoutById.value = {
      ...checkoutById.value,
      [id]: { loaded: true, reservation: response.data?.reservation || response.data },
    };
  } catch {
    checkoutById.value = { ...checkoutById.value, [id]: { loaded: true, reservation: null } };
  }
}

function returnOffer(row) {
  const detail = checkoutById.value[row.id]?.reservation;

  if (!detail || detail.status !== "Checked Out") {
    return null;
  }

  if (canMarkReturned.value) {
    return {
      label: "Mark as Returned",
      text: `${vehicleLabel(row)} is checked out. Confirm it is back.`,
    };
  }

  if (roleIsRequestor(user.value) && detail.maintenanceIssue) {
    return {
      label: "Return for maintenance",
      text: `${vehicleLabel(row)} is not safe to drive. Return it so another vehicle can be assigned.`,
    };
  }

  return null;
}

async function returnRow(row) {
  returningId.value = row.id;
  returnError.value = { ...returnError.value, [row.id]: "" };

  try {
    const response = await checkoutServices.returnVehicle(row.id);
    const reservation = response.data?.reservation || {};
    const index = reservations.value.findIndex((item) => item.id === row.id);

    if (index >= 0) {
      reservations.value[index] = {
        ...reservations.value[index],
        status: reservation.status || reservations.value[index].status,
        returnDatetime: reservation.return_datetime ?? reservations.value[index].returnDatetime,
        returnHistory: reservation.return_history ?? reservations.value[index].returnHistory,
      };
    }

    checkoutById.value = {
      ...checkoutById.value,
      [row.id]: { loaded: true, reservation },
    };
    returnNotice.value = {
      ...returnNotice.value,
      [row.id]: response.data?.message || "Vehicle return recorded.",
    };
  } catch (err) {
    returnError.value = {
      ...returnError.value,
      [row.id]: err.response?.data?.message || "Unable to record vehicle return.",
    };
  } finally {
    returningId.value = null;
  }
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
      replaceRow(response.data);
      pageNotice.value = response.data.vehicleReleased
        ? `${response.data.vehicleReleased} is already booked at the new time, so it was released. The trip is back to Requested.`
        : "";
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

function replaceRow(updated) {
  reservations.value = reservations.value.map((row) => (row.id === updated.id ? { ...row, ...updated } : row));
}

function openCancel(row) {
  cancelTarget.value = row;
  cancelOpen.value = true;
}

function onCancelled(updated) {
  replaceRow(updated);
  pageNotice.value = `Reservation ${updated.id} was cancelled.`;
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

    <v-alert v-if="pageNotice" type="info" variant="tonal" closable class="mb-4" @click:close="pageNotice = ''">
      {{ pageNotice }}
    </v-alert>
    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-4" />
    <v-alert v-else-if="loadError" type="error" variant="tonal">{{ loadError }}</v-alert>
    <v-alert v-else-if="reservations.length === 0" type="info" variant="tonal">
      No requests yet. Create your first request.
    </v-alert>

    <v-expansion-panels multiple variant="accordion" @update:model-value="onPanels">
      <v-expansion-panel
        v-for="row in reservations"
        :key="row.id"
        :value="row.id"
        class="mb-4"
        elevation="2"
        rounded="lg"
      >
        <v-expansion-panel-title>
          <div class="d-flex flex-wrap align-center justify-space-between ga-4 w-100 pr-4">
            <div>
              <div class="text-h6">{{ row.partyName || "Request" }}</div>
              <div class="text-body-2">
                Reservation {{ row.id }} · {{ destinationName(row.destinationId) }}
              </div>
            </div>
            <v-chip :color="statusColor(row.status)" variant="tonal" @click.stop>
              {{ statusLabel[row.status] || row.status }}
            </v-chip>
          </div>
        </v-expansion-panel-title>
        <v-expansion-panel-text eager>
          <v-sheet rounded="lg" border class="pa-4">
            <v-row>
              <v-col cols="12" sm="6" md="3">
                <div class="text-caption text-medium-emphasis">Driver</div>
                <div class="text-body-1">{{ driverLabel(row) }}</div>
              </v-col>
              <v-col cols="12" sm="6" md="3">
                <div class="text-caption text-medium-emphasis">Area</div>
                <div class="text-body-1">{{ areaLabel(row) }}</div>
              </v-col>
              <v-col cols="12" sm="6" md="3">
                <div class="text-caption text-medium-emphasis">Vehicle</div>
                <div class="text-body-1">{{ vehicleLabel(row) }}</div>
              </v-col>
              <v-col cols="12" sm="6" md="3">
                <div class="text-caption text-medium-emphasis">People</div>
                <div class="text-body-1">
                  {{ row.passengerCount }} {{ Number(row.passengerCount) === 1 ? "person" : "people" }}
                </div>
              </v-col>
              <v-col cols="12" sm="6" md="3">
                <div class="text-caption text-medium-emphasis">Start</div>
                <div class="text-body-1">{{ displayWhen(row.startAt) }}</div>
              </v-col>
              <v-col cols="12" sm="6" md="3">
                <div class="text-caption text-medium-emphasis">End</div>
                <div class="text-body-1">{{ displayWhen(row.endAt) }}</div>
              </v-col>
              <v-col v-if="row.returnDatetime" cols="12" sm="6" md="3">
                <div class="text-caption text-medium-emphasis">Returned</div>
                <div class="text-body-1">{{ displayWhen(row.returnDatetime) }}</div>
              </v-col>
            </v-row>
            <div v-if="row.noteText" class="text-body-2 mt-2">{{ row.noteText }}</div>
          </v-sheet>

          <v-sheet
            v-if="seesPickupInstructions && (row.pickupInstructions || row.returnInstructions)"
            rounded="lg"
            border
            class="pa-4 mt-4"
          >
            <div class="text-subtitle-2 mb-2">Pickup and return instructions</div>
            <div v-if="row.pickupInstructions" class="text-body-2 mb-2">
              <span class="text-caption text-medium-emphasis d-block">Pickup</span>
              {{ row.pickupInstructions }}
            </div>
            <div v-if="row.returnInstructions" class="text-body-2 mb-2">
              <span class="text-caption text-medium-emphasis d-block">Return</span>
              {{ row.returnInstructions }}
            </div>
            <div v-if="row.instructionContact" class="text-body-2">
              <span class="text-caption text-medium-emphasis d-block">Contact</span>
              {{ row.instructionContact }}
            </div>
          </v-sheet>

          <v-sheet v-if="historyGroups(row).length" rounded="lg" border class="pa-4 mt-4">
            <div class="text-subtitle-2 mb-3">Return history</div>
            <div
              v-for="(group, groupIndex) in historyGroups(row)"
              :key="`${row.id}-history-${groupIndex}`"
              :class="{ 'mt-4': groupIndex > 0 }"
            >
              <div v-if="group.vehicle" class="text-body-2 font-weight-medium mb-2">
                Returned vehicle: {{ group.vehicle }}
              </div>
              <div
                v-for="(item, itemIndex) in group.items"
                :key="`${row.id}-history-${groupIndex}-${itemIndex}`"
                :class="{ 'mt-3': itemIndex > 0 }"
              >
                <div v-if="item.stamp" class="text-caption text-medium-emphasis">
                  {{ item.stamp }}
                </div>
                <div class="text-body-2">{{ item.note }}</div>
              </div>
            </div>
          </v-sheet>

          <v-alert v-if="returnNotice[row.id]" type="success" variant="tonal" class="mt-4">
            {{ returnNotice[row.id] }}
          </v-alert>
          <v-alert v-if="returnError[row.id]" type="error" variant="tonal" class="mt-4">
            {{ returnError[row.id] }}
          </v-alert>

          <div
            v-if="returnOffer(row)"
            class="d-flex flex-wrap align-center justify-space-between ga-4 mt-4"
          >
            <div class="text-body-2">{{ returnOffer(row).text }}</div>
            <v-btn
              color="primary"
              variant="elevated"
              class="oc-cta"
              :loading="returningId === row.id"
              @click.stop="returnRow(row)"
            >
              {{ returnOffer(row).label }}
            </v-btn>
          </div>

          <div class="d-flex flex-wrap align-center ga-2 mt-4">
            <v-btn
              v-if="canEditTrip(viewer, row)"
              icon="mdi-pencil"
              size="small"
              variant="text"
              aria-label="Edit request"
              @click.stop="openEdit(row)"
            />
            <v-btn
              v-if="canCancelTrip(viewer, row)"
              color="error"
              variant="text"
              prepend-icon="mdi-cancel"
              aria-label="Cancel reservation"
              @click.stop="openCancel(row)"
            >
              Cancel
            </v-btn>
            <v-btn
              v-if="canReassign(row)"
              color="primary"
              variant="elevated"
              class="oc-cta"
              @click.stop="openAssign(row)"
            >
              Assign vehicle
            </v-btn>
            <v-btn
              v-if="canReassign(row)"
              color="secondary"
              variant="outlined"
              class="oc-cta"
              @click.stop="markAwaiting(row)"
            >
              Mark awaiting vehicle
            </v-btn>
          </div>
        </v-expansion-panel-text>
      </v-expansion-panel>
    </v-expansion-panels>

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
    <CancelReservationDialog v-model="cancelOpen" :trip="cancelTarget" @cancelled="onCancelled" />
  </v-container>
</template>
