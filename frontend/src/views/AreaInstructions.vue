<script setup>
import { computed, onMounted, ref } from "vue";
import Utils from "../config/utils.js";
import areaServices from "../services/areaServices.js";
import notificationServices from "../services/notificationServices.js";

const user = computed(() => Utils.getStore("user"));
const isAreaAdmin = computed(() => user.value?.role === "area_admin");
const isMaintenance = computed(() => user.value?.role === "maintenance");
const isSystemAdmin = computed(() =>
  ["system_admin", "admin"].includes(user.value?.role)
);
const isAreaScoped = computed(() => isAreaAdmin.value || isMaintenance.value);
const canManage = computed(
  () =>
    isSystemAdmin.value ||
    (isAreaScoped.value && user.value?.area_id != null)
);

const loading = ref(false);
const successMessage = ref("");
const errorMessage = ref("");
const areas = ref([]);
const areaId = ref("");
const areaName = ref("");
const pickup = ref("");
const returnInstructions = ref("");
const contact = ref("");

const areaOptions = computed(() =>
  areas.value.map((area) => ({
    title: area.name,
    subtitle: `Area ${area.id}`,
    value: String(area.id),
  }))
);

const selectedAreaName = computed(() => {
  if (areaName.value) {
    return areaName.value;
  }

  const match = areas.value.find((area) => String(area.id) === String(areaId.value));
  return match?.name || "";
});

function apiMessage(error, fallback) {
  return error?.response?.data?.message || fallback;
}

async function loadAreas() {
  try {
    const res = await areaServices.getAll();
    areas.value = Array.isArray(res.data) ? res.data : [];
  } catch {
    areas.value = [];
  }
}

async function loadInstructions() {
  errorMessage.value = "";

  if (!canManage.value) {
    errorMessage.value = "You cannot manage area instructions.";
    return;
  }

  if (areaId.value === "") {
    errorMessage.value = "Select an area to view instructions.";
    return;
  }

  loading.value = true;

  try {
    const res = await notificationServices.getInstructions(areaId.value);
    pickup.value = res.data?.pickup_instructions || "";
    returnInstructions.value = res.data?.return_instructions || "";
    contact.value = res.data?.contact_information || "";
    areaName.value = res.data?.area_name || "";
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to load area instructions.");
  } finally {
    loading.value = false;
  }
}

async function saveInstructions() {
  errorMessage.value = "";
  successMessage.value = "";

  if (!pickup.value?.trim() || !returnInstructions.value?.trim()) {
    errorMessage.value = "Required instruction information is missing.";
    return;
  }

  loading.value = true;

  try {
    const res = await notificationServices.saveInstructions(areaId.value, {
      pickup_instructions: pickup.value.trim(),
      return_instructions: returnInstructions.value.trim(),
      contact_information: contact.value.trim(),
    });
    successMessage.value = res.data?.message || "Area instructions updated successfully.";
  } catch (error) {
    errorMessage.value = apiMessage(error, "Unable to save area instructions.");
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  await loadAreas();

  if (isAreaScoped.value && user.value?.area_id != null) {
    areaId.value = String(user.value.area_id);
    await loadInstructions();
  }
});
</script>

<template>
  <v-container class="py-8">
    <h1 class="text-h4 mb-4">Area Pickup and Return Instructions</h1>

    <v-progress-linear v-if="loading" indeterminate class="mb-4" data-testid="loading" />

    <v-alert v-if="successMessage" type="success" class="mb-4" data-testid="success-alert">
      {{ successMessage }}
    </v-alert>
    <v-alert v-if="errorMessage" type="error" class="mb-4" data-testid="error-alert">
      {{ errorMessage }}
    </v-alert>

    <v-card v-if="canManage" class="pa-4" elevation="2">
      <v-card-title>Instructions</v-card-title>
      <v-card-text>
        <v-select
          v-if="isSystemAdmin"
          id="area-id"
          v-model="areaId"
          :items="areaOptions"
          item-title="title"
          item-value="value"
          label="Area"
          clearable
        />
        <div
          v-else-if="areaId !== ''"
          id="area-id"
          class="d-flex align-center flex-wrap ga-3 mb-4"
          data-testid="area-label"
        >
          <span class="text-h6" data-testid="area-name-line">
            {{ selectedAreaName || "Area" }}
          </span>
          <v-chip size="small" variant="tonal" color="primary">
            Area {{ areaId }}
          </v-chip>
        </div>
        <v-btn
          v-if="isSystemAdmin"
          class="mb-4"
          variant="outlined"
          @click="loadInstructions"
        >
          Load instructions
        </v-btn>
        <v-textarea id="pickup-instructions" v-model="pickup" label="Pickup instructions" />
        <v-textarea
          id="return-instructions"
          v-model="returnInstructions"
          label="Return instructions"
        />
        <v-text-field id="contact-information" v-model="contact" label="Contact information" />
      </v-card-text>
      <v-card-actions>
        <v-btn class="oc-cta" color="primary" variant="elevated" @click="saveInstructions">
          Save
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-container>
</template>
