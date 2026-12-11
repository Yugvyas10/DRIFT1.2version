import { describe, expect, it } from "vitest";
import { NO_COMMIT, shortCommit } from "./commit";

describe("shortCommit", () => {
  it("shows the first seven characters of a commit", () => {
    expect(shortCommit("7e85e552bc4b52ad487310e06de848d37cae09dc")).toBe("7e85e55");
  });

  it('shows "none" for a run started without a commit, never a made-up hash', () => {
    expect(NO_COMMIT).toMatch(/^0{40}$/);
    expect(shortCommit(NO_COMMIT)).toBe("none");
  });

  it("does not mistake a real commit that starts with zeros for none", () => {
    expect(shortCommit(`000000${"a".repeat(34)}`)).toBe("000000a");
  });
});
