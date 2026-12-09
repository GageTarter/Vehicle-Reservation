<script setup>
import { ref, watch } from "vue";
import reservationServices from "../services/reservationServices.js";

const open = defineModel({ type: Boolean, default: false });
const props = defineProps({
  trip: { type: Object, default: null },
});
const emit = defineEmits(["cancelled"]);

const cancelling = ref(false);
const error = ref("");

watch(open, (isOpen) => {
  if (isOpen) {
    error.value = "";
  }
});

async function confirm() {
  cancelling.value = true;
  error.value = "";

  try {
    const { data } = await reservationServices.cancel(props.trip.id);
    emit("cancelled", data);
    open.value = false;
  } catch (err) {
    error.value = err.response?.data?.message || "Unable to cancel the reservation.";
  } finally {
    cancelling.value = false;
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="480">
    <v-card v-if="trip">
      <v-card-title>Cancel reservation {{ trip.id }}?</v-card-title>
      <v-card-text>
        <p class="mb-2">
          {{ trip.partyName || "This trip" }} will be marked Cancelled and the requestor will be emailed.
        </p>
        <p v-if="trip.vehicleName" class="mb-2">{{ trip.vehicleName }} will be free for other trips.</p>
        <v-alert v-if="error" type="error" variant="tonal" class="mt-2">{{ error }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn color="secondary" variant="text" @click="open = false">Keep trip</v-btn>
        <v-btn color="error" variant="elevated" :loading="cancelling" @click="confirm">Cancel trip</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
