import { constantTimeEqual, staffDecision } from "./staff.ts";
import { assertEquals } from "jsr:@std/assert";

Deno.test("deactivation revokes staff, site-staff row or not", () => {
  assertEquals(staffDecision({ role: "admin", active: false }, true), false);
  assertEquals(staffDecision({ role: "admin", active: false }, false), false);
  assertEquals(staffDecision({ role: "admin", active: null }, true), false);
});

Deno.test("active staff roles and site staff pass, reps and members don't", () => {
  assertEquals(staffDecision({ role: "admin", active: true }, false), true);
  assertEquals(staffDecision({ role: "Super_Admin", active: true }, false), true);
  assertEquals(staffDecision({ role: "senior_rep", active: true }, false), false);
  assertEquals(staffDecision(null, true), true);
  assertEquals(staffDecision(null, false), false);
});

Deno.test("constantTimeEqual only accepts the exact secret", () => {
  assertEquals(constantTimeEqual("secret", "secret"), true);
  assertEquals(constantTimeEqual("secreu", "secret"), false);
  assertEquals(constantTimeEqual("secret2", "secret"), false);
  assertEquals(constantTimeEqual("", ""), false);
});
