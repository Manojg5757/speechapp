import { describe, expect, it } from "vitest";
import { phoneCode, deviceName } from "../src/phone.js";

describe("phone approval helpers", () => {
  it("makes a short upper-case code from the id", () => {
    expect(phoneCode("aB3x-9kLmnop")).toBe("AB3X9K");
    expect(phoneCode("")).toBe("");
  });
  it("names the phone from its browser", () => {
    expect(deviceName("Mozilla/5.0 (Linux; Android 13; SM-A145F Build/TP1A.220624.014) AppleWebKit")).toBe("Android · SM-A145F");
    expect(deviceName("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36")).toBe("Android phone");
    expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe("iPhone");
    expect(deviceName("")).toBe("Phone");
    expect(deviceName("Mozilla/5.0 (Linux; Android 13; " + "X".repeat(80) + " Build/1)").length <= 40).toBe(true);
  });
});
