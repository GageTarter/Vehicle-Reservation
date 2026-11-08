<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import Utils from "../config/utils.js";

const router = useRouter();
const user = ref(Utils.getStore("user"));
</script>

<template>
  <v-container class="py-10">
    <h1 class="text-h4 mb-2">Welcome, {{ user?.fName }}</h1>
    <v-chip class="mb-6">{{ user?.role }}</v-chip>
    <p class="text-body-1 mb-6">
      Manage reservations, issues, maintenance, mileage, instructions, and your account.
    </p>
    <v-btn class="oc-cta mr-4 mb-2" color="primary" variant="elevated" @click="router.push({ name: 'account' })">
      My account
    </v-btn>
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
      class="oc-cta mr-4 mb-2"
      color="primary"
      variant="elevated"
      @click="router.push({ name: 'vehicleMaintenance' })"
    >
      Vehicle maintenance
    </v-btn>
    <v-btn
      class="oc-cta mr-4 mb-2"
      color="primary"
      variant="elevated"
      @click="router.push({ name: 'vehicleMileageService' })"
    >
      Mileage and service logs
    </v-btn>
    <v-btn
      class="oc-cta mr-4 mb-2"
      color="primary"
      variant="elevated"
      @click="router.push({ name: 'areaInstructions' })"
    >
      Area instructions
    </v-btn>
    <v-btn
      class="oc-cta mb-2"
      color="primary"
      variant="elevated"
      @click="router.push({ name: 'notificationHistory' })"
    >
      Notification history
    </v-btn>
  </v-container>
</template>
