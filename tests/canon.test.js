import { describe, expect, it } from "vitest";
import { canon, stripSize } from "../src/search.js";

// canon() turns typed, spoken and sheet text into one form. These are the cases the finder relies on.
describe("canon", () => {
  const cases = [
    ['½"', "0.5 inch"], ["half inch", "0.5 inch"], ["1/2 inch", "0.5 inch"], ["அரை இஞ்ச்", "0.5 inch"],
    ["முக்கால் இஞ்ச்", "0.75 inch"], ['1 1/2"', "1.5 inch"], ['1½"', "1.5 inch"],
    ["one and a half inch", "1.5 inch"], ["ஒன்றரை இஞ்ச்", "1.5 inch"],
    ["50ml", "50 ml"], ["fifty ml", "50 ml"], ["50 மில்லி", "50 ml"],
    ["1 point 5 sq mm", "1.5 sqmm"], ["2.5 sqmm", "2.5 sqmm"],
    ["ரெண்டு", "2"], ["இருபது", "20"], ["16A", "16 a"], ["9W", "9 w"],
    ["  Elbow!! ", "elbow"],
  ];
  it.each(cases)("%s → %s", (input, out) => expect(canon(input)).toBe(out));
});

describe("stripSize", () => {
  it("drops the size and keeps the name", () => {
    expect(stripSize(canon("elbow ¾ inch"))).toBe("elbow");
    expect(stripSize(canon("solvent 50 ml"))).toBe("solvent");
  });
});
