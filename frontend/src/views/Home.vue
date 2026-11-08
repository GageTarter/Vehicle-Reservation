<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import Utils from "../config/utils.js";

const router = useRouter();
const user = ref(Utils.getStore("user"));

function openAccount() {
  router.push({ name: "account" });
}
</script>

<template>
  <v-container class="py-10">
    <h1 class="text-h4 mb-2">Welcome, {{ user?.fName }}</h1>
    <v-chip class="mb-6">{{ user?.role }}</v-chip>
    <p class="text-body-1 mb-6">
      Manage your account, area pickup instructions, and reservation email history.
    </p>
    <v-btn class="oc-cta mr-4 mb-2" color="primary" variant="elevated" @click="openAccount">
      My account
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
