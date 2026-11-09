import { createRouter, createWebHistory } from "vue-router";
import Home from "./views/Home.vue";
import Login from "./views/Login.vue";
import Account from "./views/Account.vue";
import AreaInstructions from "./views/AreaInstructions.vue";
import NotificationHistory from "./views/NotificationHistory.vue";
import CheckoutReturn from "./views/CheckoutReturn.vue";
import VehicleIssueReporting from "./views/VehicleIssueReporting.vue";
import VehicleMaintenance from "./views/VehicleMaintenance.vue";
import VehicleMileageService from "./views/VehicleMileageService.vue";
import Utils from "./config/utils.js";

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: "/login", name: "login", component: Login },
    { path: "/", name: "home", component: Home },
    { path: "/account", name: "account", component: Account },
    { path: "/area-instructions", name: "areaInstructions", component: AreaInstructions },
    { path: "/notification-history", name: "notificationHistory", component: NotificationHistory },
    { path: "/checkout-return", name: "checkoutReturn", component: CheckoutReturn },
    { path: "/issues", name: "vehicleIssueReporting", component: VehicleIssueReporting },
    { path: "/maintenance", name: "vehicleMaintenance", component: VehicleMaintenance },
    { path: "/mileage-service", name: "vehicleMileageService", component: VehicleMileageService },
    { path: "/:pathMatch(.*)*", redirect: { name: "home" } },
  ],
});

router.beforeEach((to) => {
  const user = Utils.getStore("user");

  if (!user && to.name !== "login") {
    return { name: "login" };
  }

  if (user && to.name === "login") {
    return { name: "home" };
  }

  const role = user?.role;
  const areaAdminRoutes = ["areaInstructions", "notificationHistory"];
  if (
    areaAdminRoutes.includes(to.name) &&
    !["area_admin", "system_admin", "admin"].includes(role)
  ) {
    return { name: "home" };
  }

  return true;
});

export default router;
