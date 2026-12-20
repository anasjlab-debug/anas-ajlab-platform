import { afterEach, describe, expect, it, vi } from "vitest";
import { loadOptionalReaderData } from "../reader-optional";

describe("optional reader data", () => {
  afterEach(() => vi.restoreAllMocks());

  it("uses the supplied fallback and logs a failed optional query", async () => {
    const failure = new Error("query unavailable");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(loadOptionalReaderData("comments", async () => {
      throw failure;
    }, [])).resolves.toEqual({ data: [], ok: false });
    expect(log).toHaveBeenCalledWith("Optional reader query failed: comments", failure);
  });

  it("returns successful data without logging", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(loadOptionalReaderData("stats", async () => 3, 0)).resolves.toEqual({ data: 3, ok: true });
    expect(log).not.toHaveBeenCalled();
  });
});
