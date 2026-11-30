<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import authServices from "../services/authServices.js";
import Utils from "../config/utils.js";

const router = useRouter();
const user = ref(Utils.getStore("user"));
const signingOut = ref(false);
const switchingRole = ref(false);
const errorMessage = ref("");

async function toggleRole() {
  switchingRole.value = true;
  errorMessage.value = "";

  try {
    const response = await authServices.toggleRole();
    Utils.setStore("user", response.data);
    user.value = response.data;
  } catch (error) {
    errorMessage.value = error.response?.data?.message || "Could not change role.";
  } finally {
    switchingRole.value = false;
  }
}

async function signOut() {
  signingOut.value = true;

  try {
    await authServices.logoutUser();
    Utils.removeItem("user");
    await router.push({ name: "login" });
  } finally {
    signingOut.value = false;
  }
}
</script>

<template>
  <v-container class="fill-height" fluid>
    <v-row justify="center" align="center">
      <v-col cols="12" sm="8" md="6" class="text-center">
        <h1 class="text-h4 mb-4">Welcome, {{ user?.fName }}</h1>
        <v-chip class="mb-6">{{ user?.role }}</v-chip>
        <v-alert v-if="errorMessage" type="error" density="compact" class="mb-4 text-left">
          {{ errorMessage }}
        </v-alert>
        <div>
          <v-btn class="mr-2" variant="outlined" :loading="switchingRole" @click="toggleRole">
            {{ user?.role === "admin" ? "Switch to user" : "Switch to admin" }}
          </v-btn>
          <v-btn :loading="signingOut" @click="signOut">Sign out</v-btn>
        </div>
      </v-col>
    </v-row>
  </v-container>
</template>
