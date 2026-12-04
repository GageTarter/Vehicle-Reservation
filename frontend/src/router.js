import { createRouter, createWebHistory } from "vue-router";
import Home from "./views/Home.vue";
import VehicleMileageService from "./views/VehicleMileageService.vue";
import VehicleIssueReporting from "./views/VehicleIssueReporting.vue";
import VehicleMaintenance from "./views/VehicleMaintenance.vue";
import DestinationList from "./views/destinationList.vue";
import AreaList from "./views/areaList.vue";
import Login from "./views/Login.vue";
import Account from "./views/Account.vue";
import CheckoutReturn from "./views/CheckoutReturn.vue";
import Requests from "./views/Requests.vue";
import RequestServicing from "./views/RequestServicing.vue";
import Calendar from "./views/Calendar.vue";
import VehicleList from "./views/VehicleList.vue";
import DriverList from "./views/driverList.vue";
import Users from "./views/Users.vue";
import Emails from "./views/Emails.vue";
import AreaInstructions from "./views/AreaInstructions.vue";
import NotificationHistory from "./views/NotificationHistory.vue";
import Utils from "./config/utils.js";
import { canManageUsers, isRequestor, isSystemAdmin } from "./config/roles.js";

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: "/login",
      name: "login",
      component: Login,
    },
    {
      path: "/",
      name: "home",
      component: Home,
    },
    {
      path: "/account",
      name: "account",
      component: Account,
    },
    {
      path: "/requests",
      name: "requests",
      component: Requests,
    },
    {
      path: "/request-servicing",
      name: "requestServicing",
      component: RequestServicing,
    },
    {
      path: "/calendar",
      name: "calendar",
      component: Calendar,
    },
    {
      path: "/vehicles",
      name: "vehicles",
      component: VehicleList,
    },
    {
      path: "/drivers",
      name: "drivers",
      component: DriverList,
    },
    {
      path: "/destinations",
      name: "destinations",
      component: DestinationList,
    },
    {
      path: "/areas",
      name: "areas",
      component: AreaList,
    },
    {
      path: "/users",
      name: "users",
      component: Users,
    },
    {
      path: "/issues",
      name: "vehicleIssueReporting",
      component: VehicleIssueReporting,
    },
    {
      path: "/maintenance",
      name: "vehicleMaintenance",
      component: VehicleMaintenance,
    },
    {
      path: "/mileage-service",
      name: "vehicleMileageService",
      component: VehicleMileageService,
    },
    {
      path: "/checkout-return",
      name: "checkoutReturn",
      component: CheckoutReturn,
    },
    {
      path: "/emails",
      name: "emails",
      component: Emails,
    },
    {
      path: "/area-instructions",
      name: "areaInstructions",
      component: AreaInstructions,
    },
    {
      path: "/notification-history",
      name: "notificationHistory",
      component: NotificationHistory,
    },
    {
      path: "/:pathMatch(.*)*",
      redirect: { name: "home" },
    },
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

  if ((to.name === "requestServicing" || to.name === "calendar") && !isSystemAdmin(user)) {
    return { name: "home" };
  }

  if (to.name === "users" && !canManageUsers(user)) {
    return { name: "home" };
  }

  if (to.name === "emails" && !isRequestor(user)) {
    return { name: "home" };
  }

  if (to.name === "notificationHistory" && !["area_admin", "system_admin", "admin"].includes(user?.role)) {
    return { name: "home" };
  }

  if (
    to.name === "areaInstructions" &&
    !(
      ["area_admin", "system_admin", "admin"].includes(user?.role) ||
      (user?.role === "maintenance" && user?.area_id != null)
    )
  ) {
    return { name: "home" };
  }

  return true;
});

export default router;
