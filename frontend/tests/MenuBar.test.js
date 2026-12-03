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
      { path: "/requests", name: "requests", component: { template: "<div>Requests</div>" } },
      { path: "/emails", name: "emails", component: { template: "<div>Emails</div>" } },
      { path: "/checkout-return", name: "checkoutReturn", component: { template: "<div>Checkout</div>" } },
      {
        path: "/area-instructions",
        name: "areaInstructions",
        component: { template: "<div>Instructions</div>" },
      },
      {
        path: "/notification-history",
        name: "notificationHistory",
        component: { template: "<div>History</div>" },
      },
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
      email: "riley@oc.edu",
      role: "area_admin",
      token: "test-token",
    });

    const router = await routerWithAccount();
    const { wrapper } = await mountWithPlugins(
      { template: "<v-app><MenuBar /></v-app>", components: { MenuBar } },
      { router, attachTo: document.body }
    );

    await wrapper.find('[aria-label="Open profile menu"]').trigger("click");
    await flushPromises();
    expect(document.body.textContent).toContain("Riley Requestor");
    expect(document.body.textContent).toContain("riley@oc.edu");

    const accountLink = [...document.querySelectorAll("a")].find((link) =>
      link.textContent.includes("My account")
    );
    expect(accountLink.getAttribute("href")).toBe("/account");
    wrapper.unmount();
    document.body.innerHTML = "";
  });
});
