import { afterEach, describe, expect, it } from "vitest";
import BASE from "../src/vision/base.json";
import TYPES from "../src/types.json";
import { PRODUCTS } from "../src/products.js";
import { hasFirebase } from "../src/db.js";
import { ITEMS, search, setLearnedWords } from "../src/search.js";
import { LINES } from "../src/speak.js";
import { dot, LOOKS, lookOf, packLook, rankPhoto, typeOf, unpackLook } from "../src/vision/match.js";
import { productImage } from "../src/icons.js";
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
    ["PVC Agri Pipe", "pipe"], ["Surface PVC Switch Board Box", "dbox"], ["Claw Hammer", "hammer"],
    ["Socket 6A 3-Pin", "socket"], ["Socket 6/16A Twin (2M)", "socket"], ["Flexible Cable", "wire"], ["Cable Ties 200 mm (pack of 100)", "cabletie"], ["Indicator / Neon (1M)", "indicator"],
    ["PVC Casing Capping", "casing"], ["Casing Elbow", "casing"], ["Junction Box Extension Ring", "jbox"], ["Extension Board (4+1)", "board"], ["Conduit Female Bush Adaptor", "adapter"]])("the shop's %s is a %s", (name, k) => expect(typeOf({ name })).toBe(k));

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
  // A raw model output that is exactly one product's picture in the supplier's catalogue
  const own = (id, last) => {
    const i = last ? BASE.itemIds.lastIndexOf(id) : BASE.itemIds.indexOf(id), all = new Int8Array(Uint8Array.from(atob(BASE.items), c => c.charCodeAt(0)).buffer);
    const p = Array.from(all.subarray(i * BASE.dim, (i + 1) * BASE.dim)), n = Math.hypot(...p);
    return Float32Array.from(p, (x, k) => (x / n) * 0.6 + mean[k]);
  };
  const shop = names => names.map(([id, name]) => ({ id, name, vars: [{}] }));
  it("tells products of one kind apart by their catalogue pictures", () => {
    const items = shop([["casing-elbow", "Casing Elbow"], ["casing-tee", "Casing Tee"], ["casing-internal-bend", "Casing Internal Bend"], ["mcb", "MCB"], ["isolator", "Isolator"], ["mini-mcb", "Mini MCB"]]);
    for (const { id } of items) expect(rankPhoto(own(id), items).list[0].it.id, id).toBe(id);
  });
  it("knows a product by any of its pictures", () => {
    const items = shop([["mcb", "MCB"], ["isolator", "Isolator"], ["mini-mcb", "Mini MCB"], ["rccb-40a-30ma-double-pole", "RCCB 40A"]]);
    for (const { id } of items.filter(x => BASE.itemIds.indexOf(x.id) !== BASE.itemIds.lastIndexOf(x.id)))
      for (const last of [false, true]) expect(rankPhoto(own(id, last), items).list[0].it.id, id).toBe(id);
    expect(BASE.itemIds.filter(x => x === "mcb")).toHaveLength(3);
  });
  it("shows another kind that is nearly as likely, not a third one alike", () => {
    const items = shop([["a", "Socket A"], ["b", "Socket B"], ["c", "Socket C"], ["d", "Modular Switch"]]);
    const s = words("socket"), w = words("switch"), n = v => Math.hypot(...v), raw = s.map((x, i) => x / n(s) + w[i] / n(w));
    expect(rankPhoto(raw, items).list.slice(0, 3).map(x => typeOf(x.it))).toContain("switch");
    expect(rankPhoto(raw, items).list).toHaveLength(4);
  });
  it("shows a photo kept in the product, and nothing that only looks like one", () => {
    expect(productImage("data:image/webp;base64,UklGRg==", "pic")).toContain('src="data:image/webp;base64,UklGRg=="');
    expect(productImage('data:image/webp;base64,x" onerror="alert(1)', "pic")).not.toContain('src="data:');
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
