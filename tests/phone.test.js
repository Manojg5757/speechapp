import { describe, expect, it } from "vitest";
import { phoneCode } from "../src/phone.js";

describe("phone code", () => {
  it("makes a short upper-case code from the id", () => {
    expect(phoneCode("aB3x-9kLmnop")).toBe("AB3X9K");
    expect(phoneCode("")).toBe("");
  });
});
