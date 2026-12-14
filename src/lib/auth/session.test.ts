import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";
import { signSessionToken, verifySessionToken } from "./session";

describe("auth password and session", () => {
  it("hashes and verifies passwords with bcryptjs", async () => {
    const hash = await hashPassword("rahasia-k3-2026");
    expect(hash).not.toBe("rahasia-k3-2026");
    expect(await verifyPassword("rahasia-k3-2026", hash)).toBe(true);
    expect(await verifyPassword("salah", hash)).toBe(false);
  });

  it("signs and verifies JWT session payloads", async () => {
    const token = await signSessionToken({
      userId: "user-k3",
      name: "Siti Rahmawati",
      email: "k3@hazmap.local",
      role: "petugas_k3",
    });

    const verified = await verifySessionToken(token);
    expect(verified).toEqual({
      userId: "user-k3",
      name: "Siti Rahmawati",
      email: "k3@hazmap.local",
      role: "petugas_k3",
    });

    expect(await verifySessionToken("invalid.token.value")).toBeNull();
  });
});
