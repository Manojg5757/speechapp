import { afterEach, describe, expect, it } from "vitest";
import BASE from "../src/vision/base.json";
import TYPES from "../src/types.json";
import { PRODUCTS } from "../src/products.js";
import { hasFirebase } from "../src/db.js";
import { ITEMS, search, setLearnedWords } from "../src/search.js";
import { LINES } from "../src/speak.js";
import { dot, LOOKS, lookOf, packLook, rankPhoto, typeOf, unpackLook } from "../src/vision/match.js";
import { learned, learnLook, nameOnly, watchLearned } from "../src/learn.js";
import { setBrands, splitQuality } from "../src/nlu/quality.js";

const item = n => ITEMS.find(x => x.name.startsWith(n));
// A raw model output that is exactly one catalogue photo
const mean = new Float32Array(Uint8Array.from(atob(BASE.mean), c => c.charCodeAt(0)).buffer);
const photo = kind => {
  const i = BASE.photoTypes.indexOf(kind), all = new Int8Array(Uint8Array.from(atob(BASE.photos), c => c.charCodeAt(0)).buffer);
  const p = Array.from(all.subarray(i * BASE.dim, (i + 1) * BASE.dim)), n = Math.hypot(...p);
  return Float32Array.from(p, (x, k) => (x / n) * 0.6 + mean[k]);
};

// A raw model output that is exactly one phrase of types.json
const words = (key, nth = 0) => {
  const i = BASE.types.indexOf(key) + nth, all = new Int8Array(Uint8Array.from(atob(BASE.text), c => c.charCodeAt(0)).buffer);
  return Float32Array.from(all.subarray(i * BASE.dim, (i + 1) * BASE.dim));
};
const top = (raw, looks) => rankPhoto(raw, ITEMS, looks).list[0];

describe("camera finder", () => {
  it.each([["PVC elbow", "elbow"], ["Connection pipe", "hose"], ["Pipe clamp", "clamp"], ["Fuse wire", "fuse"], ["Copper wire", "wire"],
    ["Extension board", "board"], ["Rawl plug", "rawl"], ["Nails", "nail"], ["3-pin socket", "socket"]])("%s is a %s", (n, k) => expect(typeOf(item(n))).toBe(k));
  it.each([["PVC Coupler / Socket 63mm", "coupler"], ["PVC MTA (Male Thread Adapter)", "adapter"], ["Foot Valve", "footvalve"], ["PVC Long Bend 90°", "bend"],
    ["PVC Agri Pipe", "pipe"], ["Surface PVC Switch Board Box", "dbox"], ["Claw Hammer", "hammer"]])("the shop's %s is a %s", (name, k) => expect(typeOf({ name })).toBe(k));

  it("finds the kind of part from a catalogue photo, before anything is taught", () => {
    expect(top(photo("elbow")).it.name).toBe("PVC elbow");
    expect(top(photo("valve")).it.name).toBe("Ball valve");
    expect(rankPhoto(photo("elbow"), ITEMS).inShop).toBe(true);
  });
  it("a bulb is a shop item; a mouse, a phone or a cup is not", () => {
    expect(rankPhoto(words("bulb"), ITEMS).inShop).toBe(true);
    expect(top(words("bulb")).it.name).toBe("LED bulb");
    const not = TYPES.find(t => t.key === "none").say;
    for (const w of ["a computer mouse", "a mobile phone", "a coffee mug", "a tv remote control", "a shoe", "house keys on a keyring"]) {
      expect(not).toContain(w);
      expect(rankPhoto(words("none", not.indexOf(w)), ITEMS).inShop, w).toBe(false);
    }
    expect(rankPhoto(words("bulb"), []).inShop).toBe(false); // an empty shop doesn't crash
  });
  it("something refused is found once it is taught", () => {
    const raw = words("none"), tap = item("Bib tap");
    expect(rankPhoto(raw, ITEMS).inShop).toBe(false);
    const { list, inShop } = rankPhoto(raw, ITEMS, new Map([[tap.id || tap.name, [lookOf(raw)]]]));
    expect(inShop).toBe(true); expect(list[0]).toMatchObject({ it: tap, learned: true });
  });
  it("ignores looks taught to the old model, and keeps new ones apart", () => {
    expect(hasFirebase).toBe(false); // tests must never write to the real shop
    const mem = {}, v = packLook(lookOf(photo("tee")));
    globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, x) => { mem[k] = x; } };
    mem.learnedLocal = JSON.stringify([["look-tap", { type: "look", targetId: "tap", ex: [{ v, at: 1 }] }]]);
    watchLearned();
    expect(learned.looks.size).toBe(0);
    learnLook(lookOf(photo("elbow")), "tap");
    expect(learned.looks.get("tap")).toHaveLength(1);
    const saved = new Map(JSON.parse(mem.learnedLocal));
    expect(saved.get(`look${LOOKS}-tap`).type).toBe("look" + LOOKS);
    expect(saved.get("look-tap").ex).toHaveLength(1); // the old one is left as it was
    delete globalThis.localStorage;
  });
  it("says so in both languages", () => {
    expect(LINES.ta.notInShop).toContain("நம்ம கடையில இல்ல"); expect(LINES.en.notInShop).toContain("not in our shop");
  });
  it("one tap teaches it: the same look then finds what was tapped", () => {
    const raw = photo("elbow"), tap = item("Bib tap"), looks = new Map([[tap.id || tap.name, [unpackLook(packLook(lookOf(raw)))]]]);
    expect(top(raw, looks)).toMatchObject({ it: tap, learned: true });
    expect(top(photo("mcb"), looks).it.name).toBe("MCB"); // and doesn't disturb the rest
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
