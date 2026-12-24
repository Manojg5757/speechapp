import { afterEach, describe, expect, it } from "vitest";
import BASE from "../src/vision/base.json";
import { PRODUCTS } from "../src/products.js";
import { ITEMS, search, setLearnedWords } from "../src/search.js";
import { dot, lookOf, packLook, rankPhoto, typeOf, unpackLook } from "../src/vision/match.js";
import { nameOnly } from "../src/learn.js";
import { setBrands, splitQuality } from "../src/nlu/quality.js";

const item = n => ITEMS.find(x => x.name.startsWith(n));
// A raw model output that is exactly one catalogue photo
const mean = new Float32Array(Uint8Array.from(atob(BASE.mean), c => c.charCodeAt(0)).buffer);
const photo = kind => {
  const i = BASE.photoTypes.indexOf(kind), all = new Int8Array(Uint8Array.from(atob(BASE.photos), c => c.charCodeAt(0)).buffer);
  const p = Array.from(all.subarray(i * 512, (i + 1) * 512)), n = Math.hypot(...p);
  return Float32Array.from(p, (x, k) => (x / n) * 0.6 + mean[k]);
};

describe("camera finder", () => {
  it.each([["PVC elbow", "elbow"], ["Connection pipe", "hose"], ["Pipe clamp", "clamp"], ["Fuse wire", "fuse"], ["Copper wire", "wire"],
    ["Extension board", "board"], ["Rawl plug", "rawl"], ["Nails", "nail"], ["3-pin socket", "socket"]])("%s is a %s", (n, k) => expect(typeOf(item(n))).toBe(k));
  it.each([["PVC Coupler / Socket 63mm", "coupler"], ["PVC MTA (Male Thread Adapter)", "adapter"], ["Foot Valve", "footvalve"], ["PVC Long Bend 90°", "bend"],
    ["PVC Agri Pipe", "pipe"], ["Surface PVC Switch Board Box", "dbox"], ["Claw Hammer", "hammer"]])("the shop's %s is a %s", (name, k) => expect(typeOf({ name })).toBe(k));

  it("finds the kind of part from a catalogue photo, before anything is taught", () => {
    expect(rankPhoto(photo("elbow"), ITEMS)[0].it.name).toBe("PVC elbow");
    expect(rankPhoto(photo("valve"), ITEMS)[0].it.name).toBe("Ball valve");
  });
  it("one tap teaches it: the same look then finds what was tapped", () => {
    const raw = photo("elbow"), tap = item("Bib tap"), looks = new Map([[tap.id || tap.name, [unpackLook(packLook(lookOf(raw)))]]]);
    expect(rankPhoto(raw, ITEMS, looks)[0]).toMatchObject({ it: tap, learned: true });
    expect(rankPhoto(photo("mcb"), ITEMS, looks)[0].it.name).toBe("MCB"); // and doesn't disturb the rest
  });
  it("keeps a look in under 700 letters without spoiling it", () => {
    const l = lookOf(photo("tee")), s = packLook(l);
    expect(s.length).toBeLessThan(700);
    expect(dot(l, unpackLook(s))).toBeGreaterThan(0.999);
  });
});

describe("learning names and qualities", () => {
  afterEach(() => { setLearnedWords([]); setBrands([]); });
  it("a local name taught once finds the product", () => {
    expect((search("மூக்கு குழாய்")[0] || { it: {} }).it.name).not.toBe("Shower head");
    setLearnedWords([{ phrase: "மூக்கு குழாய்", targetId: "Shower head" }]);
    expect(search("மூக்கு குழாய்")[0]).toMatchObject({ it: { name: "Shower head" } });
    expect(ITEMS.length).toBe(PRODUCTS.length);
  });
  it.each([["ரெண்டு நல்ல தண்ணி பைப் 2 inch", "தண்ணி பைப்"], ["cheap nose tap", "nose tap"], ["50 ml", ""], ["அம்மா", ""]])("remembers only the name in “%s”", (t, n) => expect(nameOnly(t)).toBe(n));
  it("hears the quality and the brand", () => {
    setBrands(["Finolex / Supreme / local"]);
    expect(splitQuality("நல்ல எல்போ")).toEqual({ rest: "எல்போ", want: ["good"] });
    expect(splitQuality("finolex pipe")).toEqual({ rest: "pipe", want: ["brand Finolex"] });
    expect(splitQuality("பினோலெக்ஸ் பைப்")).toEqual({ rest: "பைப்", want: ["brand Finolex"] });
    expect(splitQuality("LED light").want).toEqual([]);
  });
});
