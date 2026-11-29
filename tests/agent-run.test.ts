// P6-06: the Agent Trace must never store a karigar's phone number or a whole
// prompt, and a failed trace write must never fail the agent.
import { describe, expect, it, vi, beforeEach } from "vitest";

const created: Array<Record<string, unknown>> = [];
let failNext = false;

vi.mock("@/lib/db", () => ({
  db: {
    agentRun: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (failNext) throw new Error("db is down");
        created.push(data);
        return data;
      },
    },
  },
}));

import { MAX_AGENT_INPUT, logAgentRun, redactAgentInput } from "@/lib/agent-log";

describe("Agent trace logging", () => {
  beforeEach(() => {
    created.length = 0;
    failNext = false;
  });

  it("redacts phone numbers and collapses whitespace", () => {
    const input = "Ravi Kumar +91 98450 11223 said 25.4 grams\n22K necklace";
    const safe = redactAgentInput(input);
    expect(safe).not.toContain("98450");
    expect(safe).not.toContain("11223");
    expect(safe).toContain("Ravi Kumar");
    expect(safe).toContain("25.4 grams");
    expect(safe).not.toContain("\n");
  });

  it("truncates to 200 characters", () => {
    const safe = redactAgentInput("x".repeat(500));
    expect(safe).toHaveLength(MAX_AGENT_INPUT);
    expect(MAX_AGENT_INPUT).toBe(200);
  });

  it("writes one row with the agent, provider, latency and fallback flag", async () => {
    await logAgentRun("Settler", "Slip #42 · Necklace set", "llm · Rs 9650", "openai", 88.6, false);

    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      agent: "Settler",
      input: "Slip #42 · Necklace set",
      decision: "llm · Rs 9650",
      provider: "openai",
      latencyMs: 89,
      fallback: false,
    });
  });

  it("swallows a failing write so the agent still answers", async () => {
    failNext = true;
    await expect(logAgentRun("Watcher", "1 alert", null, "rule", 0, true)).resolves.toBeUndefined();
    expect(created).toHaveLength(0);
  });
});
