import { describe, expect, it } from "vitest";
import { z } from "zod";
import { FixtureModelProvider } from "../src/fixture-provider.js";
import { runStructuredGeneration } from "../src/output-validation.js";

const OutputSchema = z.object({ title: z.string().min(1), score: z.number() });

describe("runStructuredGeneration (CLAUDE.md 11.3 flow)", () => {
  it("succeeds on the first attempt when the output is already valid", async () => {
    const provider = new FixtureModelProvider([{ title: "Idea A", score: 0.5 }]);
    const result = await runStructuredGeneration(provider, OutputSchema, {
      role: "IDEA_SCOUT",
      promptText: "generate an idea",
      input: {},
    });

    expect(result.status).toBe("COMPLETE");
    expect(result.output).toEqual({ title: "Idea A", score: 0.5 });
    expect(result.rawResponses).toHaveLength(1);
  });

  it("retries exactly once with the validation errors, then succeeds", async () => {
    const provider = new FixtureModelProvider([
      { title: "", score: "not-a-number" }, // invalid: empty title, wrong type
      { title: "Idea B", score: 0.8 },
    ]);
    const result = await runStructuredGeneration(provider, OutputSchema, {
      role: "IDEA_SCOUT",
      promptText: "generate an idea",
      input: {},
    });

    expect(result.status).toBe("COMPLETE");
    expect(result.output).toEqual({ title: "Idea B", score: 0.8 });
    expect(result.rawResponses).toHaveLength(2);
  });

  it("marks the run FAILED if the retry is still invalid, without a third attempt", async () => {
    const provider = new FixtureModelProvider([
      { title: "", score: 1 },
      { title: "", score: 2 },
      { title: "would never be reached", score: 3 },
    ]);
    const result = await runStructuredGeneration(provider, OutputSchema, {
      role: "IDEA_SCOUT",
      promptText: "generate an idea",
      input: {},
    });

    expect(result.status).toBe("FAILED");
    expect(result.rawResponses).toHaveLength(2);
    expect(result.validationErrors).toBeDefined();
    expect(result.validationErrors!.some((e) => e.includes("title"))).toBe(true);
  });

  it("parses a JSON string response, not just already-structured objects", async () => {
    const provider = new FixtureModelProvider(['{"title":"From JSON","score":1}']);
    const result = await runStructuredGeneration(provider, OutputSchema, {
      role: "IDEA_SCOUT",
      promptText: "generate an idea",
      input: {},
    });

    expect(result.status).toBe("COMPLETE");
    expect(result.output).toEqual({ title: "From JSON", score: 1 });
  });
});
