import { afterEach, describe, expect, it } from "vitest";
import { PRODUCTS } from "../src/products.js";
import { search, setProducts } from "../src/search.js";
import { sheetToProducts } from "../src/sheet.js";
import { docsToCSV, fromDoc, toDoc } from "../src/productDocs.js";
import { speechText } from "../src/speak.js";

// The shop's own product list layout (Drive sheet "Hardware shop product list").
// Made-up prices: the repo is public.
const HEAD = "id,name,local_names,category,subcategory,brand,variant,unit,price_min,price_max,shelf,stock_qty,customer_answer,aliases,popularity,price_source";
const ROWS = [
  'P1,PVC Agri Pipe 1 inch (32mm) 4 kg,"பைப் (pipe), PVC pipe",Plumbing - Agriculture,PVC Pipe,Finolex,"32mm 4 kg/cm2, 6 m length",length (6 m),100,150,,,"4 kg is normal pressure","pipe, 1 inch pipe",Medium,estimate',
  'P2,PVC Agri Pipe 1 inch (32mm) 6 kg,"பைப் (pipe), PVC pipe",Plumbing - Agriculture,PVC Pipe,Finolex,"32mm 6 kg/cm2, 6 m length",length (6 m),120,170,,,"6 kg near the pump","pipe, 1 inch pipe",Medium,estimate',
  'P3,PVC Agri Pipe 1.5 inch (50mm) 4 kg,"பைப் (pipe), PVC pipe",Plumbing - Agriculture,PVC Pipe,Finolex,"50mm 4 kg/cm2, 6 m length",length (6 m),200,250,,,,"pipe, 1.5 inch pipe",High,estimate',
  'P4,PVC Agri Pipe 1.5 inch (50mm) 6 kg,"பைப் (pipe), PVC pipe",Plumbing - Agriculture,PVC Pipe,Finolex,"50mm 6 kg/cm2, 6 m length",length (6 m),220,280,3,5,,"pipe, 1.5 inch pipe",High,web',
  'P5,PVC Elbow 90° 63mm,"எல்போ (elbow), bend",Plumbing - Agriculture,Elbow,local,63mm,piece,10,20,,,,elbow,High,estimate',
  'P6,PVC Elbow 90° 75mm,"எல்போ (elbow), bend",Plumbing - Agriculture,Elbow,local,75mm,piece,15,30,,,,elbow,High,estimate',
  'P7,MCB 6A Single Pole C-Curve,"எம்சிபி (MCB), breaker",Electrical,MCB,Havells,6A SP,piece,100,150,,,,mcb,High,estimate',
  'P8,MCB 16A Single Pole C-Curve,"எம்சிபி (MCB), breaker",Electrical,MCB,Havells,16A SP,piece,110,160,,,,mcb,High,estimate',
  'P9,Concealed Metal Box 2M,"பெட்டி (petti), metal box",Electrical,Switch Box,local,2M,piece,20,40,,,,box,Medium,estimate',
  'P10,Concealed Metal Box 3M,"பெட்டி (petti), metal box",Electrical,Switch Box,local,3M,piece,25,45,,,,box,Medium,estimate',
  'P11,Surface PVC Switch Board Box 6x4 inch,"பெட்டி (petti), metal box",Electrical,Switch Box,local,6x4,piece,30,50,,,,board box,Medium,estimate',
  'P12,Claw Hammer,"சுத்தி (suthi), hammer",Tools,Hand Tools,Taparia,,piece,200,400,,,For nails,"hammer, சுத்தியல்",High,estimate',
];
const CSV = [HEAD, ...ROWS].join("\n");
const docs = () => sheetToProducts(CSV).map(toDoc);
const load = () => setProducts(docs().map(({ id, doc }) => fromDoc({ id, ...doc })));
const top = q => { const r = search(q)[0]; return r && [r.it.name, r.vi != null ? r.it.vars[r.vi].label : null]; };

afterEach(() => setProducts(PRODUCTS));

describe("shop product list import", () => {
  it("puts the sizes of one item together", () => {
    const names = docs().map(d => [d.doc.name, d.doc.variants.length]);
    expect(names).toEqual([["PVC Agri Pipe", 4], ["PVC Elbow 90°", 2], ["MCB", 2], ["Concealed Metal Box", 2],
      ["Surface PVC Switch Board Box 6x4 inch", 1], ["Claw Hammer", 1]]);
  });

  it("keeps every column", () => {
    const pipe = docs()[0].doc, v = pipe.variants[3];
    expect(pipe).toMatchObject({ cat: "plumbing", subcat: "PVC Pipe", ta: ["பைப்"], img: "pipe" }); // a drawing when the sheet has no picture
    expect(pipe.aliases).toContain("pipe");
    expect(v).toMatchObject({ label: "1.5 inch (50mm) 6 kg", price: 280, minPrice: 220, shelf: 3, openingQty: 5, sku: "P4",
      brand: "Finolex", popularity: "High", priceSource: "web", spec: "50mm 6 kg/cm2, 6 m length", unit: "length (6 m)" });
    const hammer = docs()[5].doc;
    expect(hammer).toMatchObject({ cat: "hardware", subcat: "Hand Tools" });
    expect(hammer.variants[0]).toMatchObject({ label: "", price: 400, minPrice: 200, sku: "P12", note: "For nails" });
  });

  it("gives the same ids when imported again", () => {
    expect(docs().map(d => d.id)).toEqual(docs().map(d => d.id));
    const ids = docs().flatMap(d => d.doc.variants.map(v => v.id));
    expect(new Set(ids).size).toBe(ROWS.length);
  });

  it("exports to CSV and imports back the same", () => {
    const again = sheetToProducts(docsToCSV(docs().map(({ id, doc }) => ({ id, ...doc })))).map(toDoc);
    expect(again).toEqual(docs());
  });

  it.each([
    ["pipe 1 inch", ["PVC Agri Pipe", "1 inch (32mm) 4 kg"]],
    ["ஒன்றரை இஞ்ச் 6 கிலோ பைப்", ["PVC Agri Pipe", "1.5 inch (50mm) 6 kg"]],
    ["elbow 75", ["PVC Elbow 90°", "75mm"]],
    ["mcb 16", ["MCB", "16A Single Pole C-Curve"]],
    ["சுத்தி", ["Claw Hammer", ""]],
  ])("finds %s", (q, want) => { load(); expect(top(q)).toEqual(want); });

  it("doesn't say an empty shelf or box", () => {
    load();
    const said = speechText(search("elbow 75")[0], null, "ta");
    expect(said).toBe("அம்மா, எல்போ 75 எம்எம் இருக்கு. விலை 30 ரூபாய்.");
    expect(speechText(search("elbow")[0], null, "en")).not.toMatch(/undefined/);
  });
});
