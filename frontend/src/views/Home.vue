<script setup>
import { computed } from "vue";
import { useRouter } from "vue-router";
import Utils from "../config/utils.js";

const router = useRouter();
const user = computed(() => Utils.getStore("user"));
const role = computed(() => user.value?.role || "");

const canManageArea = computed(() =>
  ["area_admin", "system_admin", "admin"].includes(role.value)
);
const canMaintain = computed(() =>
  ["maintenance", "area_admin", "system_admin", "admin"].includes(role.value)
);
</script>

<template>
  <v-container class="py-10">
    <h1 class="text-h4 mb-2">Vehicle Reservation</h1>
    <p class="text-body-1 mb-6">
      Open the tools available for your role.
    </p>
    <v-btn class="oc-cta mr-4 mb-2" color="primary" variant="elevated" @click="router.push({ name: 'checkoutReturn' })">
      Checkout and Return
    </v-btn>
    <v-btn
      class="oc-cta mr-4 mb-2"
      color="primary"
      variant="elevated"
      @click="router.push({ name: 'vehicleIssueReporting' })"
    >
      Vehicle issues
    </v-btn>
    <v-btn
      v-if="canMaintain"
      class="oc-cta mr-4 mb-2"
      color="primary"
      variant="elevated"
      @click="router.push({ name: 'vehicleMaintenance' })"
    >
      Vehicle maintenance
    </v-btn>
    <v-btn
      v-if="canMaintain"
      class="oc-cta mr-4 mb-2"
      color="primary"
      variant="elevated"
      @click="router.push({ name: 'vehicleMileageService' })"
    >
      Mileage and service logs
    </v-btn>
    <v-btn
      v-if="canManageArea"
      class="oc-cta mr-4 mb-2"
      color="primary"
      variant="elevated"
      @click="router.push({ name: 'areaInstructions' })"
    >
      Area instructions
    </v-btn>
    <v-btn
      v-if="canManageArea"
      class="oc-cta mb-2"
      color="primary"
      variant="elevated"
      @click="router.push({ name: 'notificationHistory' })"
    >
      Notification history
    </v-btn>
  </v-container>
</template>
