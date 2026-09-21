import { describe, expect, it } from "vitest";
import { resolveShareLink } from "./shareLinksDb";

describe("share links", () => {
  it("does not resolve unknown tokens", async () => {
    const result = await resolveShareLink("token-that-does-not-exist-1234567890");
    expect(result).toBeNull();
  }, 10000);
});
