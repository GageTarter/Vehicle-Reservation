<script setup>
import { useRouter } from "vue-router";

const router = useRouter();
</script>

<template>
  <v-container class="py-10">
    <h1 class="text-h4 mb-2">Email notifications and pickup instructions</h1>
    <p class="text-body-1 mb-6">
      Manage area pickup instructions and review reservation email history.
    </p>
    <v-btn
      class="oc-cta mr-4"
      color="primary"
      variant="elevated"
      @click="router.push({ name: 'areaInstructions' })"
    >
      Area instructions
    </v-btn>
    <v-btn
      class="oc-cta"
      color="primary"
      variant="elevated"
      @click="router.push({ name: 'notificationHistory' })"
    >
      Notification history
    </v-btn>
  </v-container>
</template>
