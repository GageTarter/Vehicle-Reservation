<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import Utils from "../config/utils.js";

const user = ref(Utils.getStore("user"));

const displayName = computed(() => {
  const first = user.value?.fName?.trim() || "";
  const last = user.value?.lName?.trim() || "";
  const full = `${first} ${last}`.trim();
  return full || user.value?.email || "My account";
});

function refreshUser() {
  user.value = Utils.getStore("user");
}

onMounted(() => {
  refreshUser();
  window.addEventListener("user-logged-in", refreshUser);
  window.addEventListener("user-logged-out", refreshUser);
});

onUnmounted(() => {
  window.removeEventListener("user-logged-in", refreshUser);
  window.removeEventListener("user-logged-out", refreshUser);
});
</script>

<template>
  <v-app-bar color="primary" density="comfortable" data-testid="oc-nav-bar">
    <div class="d-flex align-center w-100 px-4">
      <span class="text-subtitle-1">OC Vehicle Scheduling</span>
      <v-spacer />
      <v-chip
        v-if="user?.role"
        class="mr-2"
        size="small"
        color="primary-container"
        data-testid="nav-role"
      >
        {{ user.role }}
      </v-chip>
      <v-btn
        variant="text"
        color="on-primary"
        data-testid="nav-user"
        :to="{ name: 'account' }"
      >
        <v-icon start>mdi-account-circle</v-icon>
        <span class="text-none">{{ displayName }}</span>
      </v-btn>
    </div>
  </v-app-bar>
</template>
