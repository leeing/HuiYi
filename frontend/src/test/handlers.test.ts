import { describe, expect, it } from "vitest";
import { handlers } from "./handlers";

describe("MSW handlers", () => {
  it("exports an array with all endpoint handlers", () => {
    expect(Array.isArray(handlers)).toBe(true);
    expect(handlers.length).toBeGreaterThanOrEqual(25);
  });
});
