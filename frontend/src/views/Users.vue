<script setup>
import { onMounted, ref } from "vue";
import accountServices from "../services/accountServices.js";
import areaServices from "../services/areaServices.js";

const roles = ["user", "admin", "area_admin", "maintenance"];
const users = ref([]);
const areas = ref([]);
const drafts = ref({});
const areaDrafts = ref({});
const loading = ref(false);
const savingId = ref(null);
const errorMessage = ref("");

function serverMessage(error, fallback) {
  return error.response?.data?.message || fallback;
}

function needsArea(role) {
  return role === "area_admin";
}

async function loadUsers() {
  loading.value = true;
  errorMessage.value = "";

  try {
    const [userResponse, areaResponse] = await Promise.all([
      accountServices.getUsers(),
      areaServices.getAll(),
    ]);
    users.value = userResponse.data;
    areas.value = areaResponse.data;
    drafts.value = Object.fromEntries(userResponse.data.map((user) => [user.userId, user.role]));
    areaDrafts.value = Object.fromEntries(userResponse.data.map((user) => [user.userId, user.area_id]));
  } catch (error) {
    errorMessage.value = serverMessage(error, "Failed to load users.");
  } finally {
    loading.value = false;
  }
}

async function saveRole(user) {
  const role = drafts.value[user.userId];
  const areaId = areaDrafts.value[user.userId];

  if (needsArea(role) && !areaId) {
    errorMessage.value = "Choose an area for an area admin.";
    return;
  }

  savingId.value = user.userId;
  errorMessage.value = "";

  try {
    const response = await accountServices.updateUserRole(user.userId, {
      role,
      area_id: needsArea(role) ? areaId : null,
    });
    const index = users.value.findIndex((row) => row.userId === user.userId);

    if (index >= 0) {
      users.value[index] = response.data;
      areaDrafts.value[user.userId] = response.data.area_id;
    }
  } catch (error) {
    errorMessage.value = serverMessage(error, "Failed to update the role.");
  } finally {
    savingId.value = null;
  }
}

onMounted(loadUsers);
</script>

<template>
  <v-container class="py-8">
    <h1 class="text-h4 mb-4">Users</h1>
    <v-progress-linear v-if="loading" indeterminate class="mb-4" />
    <v-alert v-if="errorMessage" type="error" density="compact" class="mb-4">{{ errorMessage }}</v-alert>
    <v-table v-if="!loading && users.length > 0">
      <thead>
        <tr>
          <th class="text-left">Name</th>
          <th class="text-left">Email</th>
          <th class="text-left">Role</th>
          <th class="text-left">Area</th>
          <th class="text-left">Actions</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="user in users" :key="user.userId">
          <td>{{ user.fName }} {{ user.lName }}</td>
          <td>{{ user.email }}</td>
          <td>
            <v-select
              v-model="drafts[user.userId]"
              :items="roles"
              :aria-label="`Role for ${user.email}`"
              density="comfortable"
              hide-details
            />
          </td>
          <td>
            <v-select
              v-if="needsArea(drafts[user.userId])"
              v-model="areaDrafts[user.userId]"
              :items="areas"
              item-title="name"
              item-value="id"
              label="Area"
              :aria-label="`Area for ${user.email}`"
              density="comfortable"
              hide-details
            />
          </td>
          <td>
            <v-btn
              color="primary"
              variant="elevated"
              class="oc-cta"
              :loading="savingId === user.userId"
              @click="saveRole(user)"
            >
              Save
            </v-btn>
          </td>
        </tr>
      </tbody>
    </v-table>
  </v-container>
</template>
