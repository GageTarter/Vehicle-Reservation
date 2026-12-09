<script setup>
import { computed, ref, watch } from "vue";
import reservationServices from "../services/reservationServices.js";

const open = defineModel({ type: Boolean, default: false });
const emit = defineEmits(["sent"]);

const SKIP_REASONS = {
  already_sent: "already sent",
  not_due: "no longer due",
  no_email: "no email on file",
  no_vehicle: "no vehicle assigned",
  delivery_failed: "email failed",
};

const loading = ref(false);
const sending = ref(false);
const error = ref("");
const notices = ref([]);
const tripDate = ref(null);
const timeZone = ref(undefined);
const selectedIds = ref([]);

const sendable = computed(() => notices.value.filter((notice) => !notice.problem));
const count = computed(() => selectedIds.value.length);

function when(value) {
  return new Date(value).toLocaleString([], {
    timeZone: timeZone.value,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** The campus calendar day the server counts as tomorrow, e.g. "Wednesday, December 9". */
function tripDay() {
  if (!tripDate.value) {
    return "tomorrow";
  }
  // tripDate is a plain YYYY-MM-DD; read it at noon UTC so no time zone can shift the day.
  return new Date(`${tripDate.value}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

function toggle(id, checked) {
  selectedIds.value = checked
    ? [...selectedIds.value, id]
    : selectedIds.value.filter((selected) => selected !== id);
}

/** One line that says exactly who was emailed, and who was not and why. */
function summary(result) {
  const sent = result.notices || [];
  const parts = [];

  if (sent.length === 1) {
    const [notice] = sent;
    parts.push(`Pickup notice sent to ${notice.requestorName} (${notice.to}) for ${notice.vehicleName || "their trip"}.`);
  } else if (sent.length > 1) {
    const names = sent.map((notice) => `${notice.requestorName} (${notice.vehicleName || "no vehicle"})`).join(", ");
    parts.push(`Sent ${sent.length} pickup notices: ${names}.`);
  } else {
    parts.push("No pickup notices were sent.");
  }

  const skipped = (result.skipped || []).map((skip) => {
    const name = notices.value.find((notice) => notice.reservationId === skip.reservationId)?.requestorName;
    return `${name || `Reservation ${skip.reservationId}`} (${SKIP_REASONS[skip.reason] || skip.reason})`;
  });
  if (skipped.length) {
    parts.push(`Not sent: ${skipped.join(", ")}.`);
  }

  return parts.join(" ");
}

async function load() {
  loading.value = true;
  error.value = "";
  notices.value = [];

  try {
    const { data } = await reservationServices.previewPreTripNotices();
    notices.value = data.notices;
    tripDate.value = data.tripDate || null;
    timeZone.value = data.timeZone || undefined;
    selectedIds.value = sendable.value.map((notice) => notice.reservationId);
  } catch (err) {
    error.value = err.response?.data?.message || "Unable to load pickup notices.";
  } finally {
    loading.value = false;
  }
}

async function send() {
  sending.value = true;
  error.value = "";

  try {
    const { data } = await reservationServices.sendPreTripNotices({ reservationIds: selectedIds.value });
    emit("sent", summary(data));
    open.value = false;
  } catch (err) {
    error.value = err.response?.data?.message || "Unable to send pickup notices.";
  } finally {
    sending.value = false;
  }
}

watch(open, (isOpen) => {
  if (isOpen) {
    load();
  }
});
</script>

<template>
  <v-dialog v-model="open" max-width="640">
    <v-card>
      <v-card-title>Pickup notices</v-card-title>
      <v-card-text>
        <v-progress-linear v-if="loading" indeterminate color="primary" />
        <v-alert v-if="error" type="error" class="mb-4">{{ error }}</v-alert>

        <template v-if="!loading && !error">
          <p v-if="notices.length === 0">
            No reserved trips start tomorrow ({{ tripDay() }}) that still need a pickup notice.
          </p>

          <template v-else>
            <p class="mb-2">
              Choose who gets pickup and return instructions for trips on {{ tripDay() }}.
            </p>
            <v-list lines="three" density="compact">
              <v-list-item v-for="notice in notices" :key="notice.reservationId" :data-reservation-id="notice.reservationId">
                <template #prepend>
                  <v-checkbox-btn
                    :model-value="selectedIds.includes(notice.reservationId)"
                    :disabled="Boolean(notice.problem)"
                    :aria-label="`Send pickup notice to ${notice.requestorName}`"
                    @update:model-value="toggle(notice.reservationId, $event)"
                  />
                </template>
                <v-list-item-title>
                  {{ notice.requestorName }}
                  <span class="text-medium-emphasis">· {{ notice.requestorEmail || "no email" }}</span>
                </v-list-item-title>
                <v-list-item-subtitle>
                  {{ notice.vehicleName || "No vehicle" }} → {{ notice.destinationName || "No destination" }}
                  <span v-if="notice.partyName"> · {{ notice.partyName }}</span>
                  <div>{{ when(notice.startAt) }} – {{ when(notice.endAt) }}</div>
                  <div v-if="notice.problem" class="text-error">{{ notice.problem }}</div>
                </v-list-item-subtitle>
              </v-list-item>
            </v-list>
          </template>
        </template>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="open = false">Cancel</v-btn>
        <v-btn
          v-if="sendable.length"
          color="primary"
          class="oc-cta"
          :disabled="count === 0"
          :loading="sending"
          @click="send"
        >
          Send to {{ count }} {{ count === 1 ? "requestor" : "requestors" }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
