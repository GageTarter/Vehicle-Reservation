<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useRouter } from "vue-router";
import Utils from "../config/utils.js";
import accountServices from "../services/accountServices.js";
import { isSystemAdmin } from "../config/roles.js";

const router = useRouter();
const user = ref(Utils.getStore("user"));
const showAccountOnHome = computed(() => user.value && !isSystemAdmin(user.value));

function refreshUser() {
  user.value = Utils.getStore("user");
}

async function loadArea() {
  if (!Utils.getStore("user")) {
    return;
  }

  try {
    const response = await accountServices.getAccount();
    const stored = Utils.getStore("user");

    if (!stored) {
      return;
    }

    Utils.setStore("user", {
      ...stored,
      role: response.data.role,
      area_id: response.data.area_id ?? null,
      areaName: response.data.areaName ?? null,
    });
    refreshUser();
  } catch {
    refreshUser();
  }
}

function openAccount() {
  router.push({ name: "account" });
}

onMounted(() => {
  window.addEventListener("user-logged-in", refreshUser);
  loadArea();
});

onUnmounted(() => {
  window.removeEventListener("user-logged-in", refreshUser);
});
</script>

<template>
  <v-container class="fill-height" fluid>
    <v-row justify="center" align="center">
      <v-col cols="12" sm="8" md="6" class="text-center">
        <h1 class="text-h4 mb-4">Welcome, {{ user?.fName }}</h1>
        <div class="d-flex justify-center ga-2 mb-6">
          <v-chip color="primary" variant="tonal">{{ user?.role }}</v-chip>
          <v-chip v-if="user?.areaName" color="primary" variant="tonal">{{ user.areaName }}</v-chip>
        </div>
        <div>
          <v-btn
            v-if="showAccountOnHome"
            color="primary"
            variant="elevated"
            class="oc-cta"
            @click="openAccount"
          >
            My account
          </v-btn>
        </div>
      </v-col>
    </v-row>
  </v-container>
</template>
