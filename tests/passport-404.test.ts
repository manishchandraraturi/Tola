import { describe, it, expect, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock("@/lib/db", () => ({
  db: {
    karigar: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}));

import { default as PassportPage } from "@/app/passport/[token]/page";

describe("P11-04b passport 404", () => {
  it("calls notFound() for an unknown token", async () => {
    let thrown: unknown;
    try {
      await PassportPage({ params: Promise.resolve({ token: "invalid-token" }) });
    } catch (e) {
      thrown = e;
      console.log("THROWN:", JSON.stringify(e));
    }
    console.log("thrown defined?", thrown !== undefined);
    expect((thrown as { digest?: string })?.digest).toContain("404");
  });
});