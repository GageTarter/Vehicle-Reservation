/**
 * Feature 1 — Google Authentication
 * Spec: features/feature-1-google-auth.md
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { flushPromises } from "@vue/test-utils";
import Home from "../src/views/Home.vue";
import Utils from "../src/config/utils.js";
import { mountWithPlugins, createTestRouter } from "./testUtils.js";
import authServices from "../src/services/authServices.js";

vi.mock("../src/services/authServices.js", () => ({
  default: {
    googleSignIn: vi.fn(),
    logoutUser: vi.fn(),
    toggleRole: vi.fn(),
  },
}));

const signedInUser = {
  userId: 1,
  email: "jane@example.com",
  fName: "Jane",
  lName: "Doe",
  role: "user",
  token: "token-1",
};

describe("Feature 1 — Google Authentication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  describe("US-1.6 — Distinguish admins from users", () => {
    it("Home button switches the displayed role", async () => {
      Utils.setStore("user", signedInUser);
      authServices.toggleRole.mockResolvedValue({
        data: { ...signedInUser, role: "admin" },
      });
      const router = await createTestRouter("/");
      const { wrapper } = await mountWithPlugins(Home, { router });

      expect(wrapper.get(".v-chip").text()).toBe("user");

      const switchButton = wrapper.findAll("button").find((button) => button.text() === "Switch to admin");
      await switchButton.trigger("click");
      await flushPromises();

      expect(authServices.toggleRole).toHaveBeenCalledOnce();
      expect(wrapper.get(".v-chip").text()).toBe("admin");
      expect(Utils.getStore("user").role).toBe("admin");
      expect(wrapper.text()).toContain("Switch to user");
    });
  });
});
