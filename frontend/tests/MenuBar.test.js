import { describe, it, expect, beforeEach } from "vitest";
import { flushPromises } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import MenuBar from "../src/components/MenuBar.vue";
import Utils from "../src/config/utils.js";
import { mountWithPlugins } from "./testUtils.js";

async function routerWithAccount() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", name: "home", component: { template: "<div>Home</div>" } },
      { path: "/account", name: "account", component: { template: "<div>Account</div>" } },
      { path: "/login", name: "login", component: { template: "<div>Login</div>" } },
    ],
  });

  await router.push("/");
  await router.isReady();
  return router;
}

describe("MenuBar", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("shows the signed-in user on the top right and opens account on click", async () => {
    Utils.setStore("user", {
      userId: 1,
      fName: "Riley",
      lName: "Requestor",
      role: "area_admin",
      token: "test-token",
    });

    const router = await routerWithAccount();
    const { wrapper } = await mountWithPlugins(
      { template: "<v-app><MenuBar /></v-app>", components: { MenuBar } },
      { router }
    );

    expect(wrapper.find("[data-testid='oc-nav-bar']").exists()).toBe(true);
    expect(wrapper.find("[data-testid='nav-user']").text()).toContain("Riley Requestor");
    expect(wrapper.find("[data-testid='nav-role']").text()).toContain("area_admin");

    await wrapper.find("[data-testid='nav-user']").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.name).toBe("account");
  });
});
