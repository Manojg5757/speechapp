import { describe, expect, it } from "vitest";
import { sayLabel, speechText } from "../src/speak.js";
import { search } from "../src/search.js";

// Sizes are said the way people say them at the counter
describe("sayLabel (Tamil)", () => {
  const cases = [
    ["16A", "16 ஆம்ப்ஸ்"], ["6A", "6 ஆம்ப்ஸ்"], ["9W", "9 வாட்ஸ்"], ["50 ml", "50 எம்எல்"],
    ['½"', "அரை இன்ச்"], ['¾"', "முக்கால் இன்ச்"], ['1"', "ஒரு இன்ச்"], ['1½"', "ஒன்றரை இன்ச்"], ['18"', "18 இன்ச்"],
    ["0.75 sq mm", "முக்கால் ஸ்கொயர்"], ["1.0 sq mm", "ஒரு ஸ்கொயர்"], ["1.5 sq mm", "ஒன்றரை ஸ்கொயர்"], ["2.5 sq mm", "இரண்டரை ஸ்கொயர்"],
    ["4 socket", "4 சாக்கெட்"], ["Black", "கருப்பு"], ["1 kg", "ஒரு கிலோ"], ["0.5 kg", "அரை கிலோ"], ["10 ft", "10 அடி"],
  ];
  it.each(cases)("%s → %s", (label, said) => expect(sayLabel(label, "", "ta")).toBe(said));
  it("uses the sheet's Tamil label when there is one", () => expect(sayLabel("Red", "சிவப்பு", "ta")).toBe("சிவப்பு"));
  it("never says a bare A / W after a number", () => {
    for (const l of ["16A", "32A", "9W", "15W"]) expect(sayLabel(l, "", "ta")).not.toMatch(/\d [aw]$|அ$/i);
  });
});

describe("sayLabel (English voice)", () => {
  it.each([["16A", "16 amps"], ["9W", "9 watts"], ['¾"', "three fourth inch"], ["1.5 sq mm", "one and a half square mm"]])(
    "%s → %s", (label, said) => expect(sayLabel(label, "", "en")).toBe(said));
});

describe("spoken answer", () => {
  it("MCB 16A", () => expect(speechText(search("mcb 16")[0], null, "ta")).toBe("அம்மா, எம்சிபி 16 ஆம்ப்ஸ் இருக்கு. அலமாரி 6, பெட்டி 6. விலை 210 ரூபாய்."));
});
