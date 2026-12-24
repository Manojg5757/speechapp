// A stand-in for the shop's own product sheet: same columns and naming, made-up prices (the repo is public).
import { setProducts } from "../src/search.js";
import { sheetToProducts } from "../src/sheet.js";
import { fromDoc, toDoc } from "../src/productDocs.js";

const HEAD = "id,name,local_names,category,subcategory,brand,variant,unit,price_min,price_max,shelf,stock_qty,customer_answer,aliases,popularity,price_source,metre_price";
const rows = []; const PL = "Plumbing - Agriculture";
const add = (name, local, sub, unit, aliases, price = 10, cat = PL, metre = "") =>
  rows.push(`P${rows.length + 1},"${name}","${local}",${cat},${sub},Finolex / local,,"${unit}",${price},${price},,,"Advice about ${sub}.","${aliases}",High,estimate,${metre}`);
for (const [i, m] of [["1", 32], ["1.25", 40], ["1.5", 50], ["2", 63], ["2.5", 75], ["3", 90], ["4", 110]])
  for (const k of [4, 6]) add(`PVC Agri Pipe ${i} inch (${m}mm) ${k} kg`, "பைப் (pipe), PVC pipe", "PVC Pipe", "length (6 m)", "pipe, PVC pipe, பைப்", 100 + m + k);
for (const m of [63, 75, 90, 110]) {
  add(`PVC Elbow 90° ${m}mm`, "எல்போ (elbow), L bend, 90 bend", "Elbow", "piece", `elbow, L, L bend, எல்போ, ${m}mm elbow`);
  add(`PVC Long Bend 90° ${m}mm`, "பெண்ட் (bend), long bend, வளைவு", "Bend", "piece", "bend, long bend, வளைவு, பெண்ட்");
  add(`PVC Tee ${m}mm`, m === 110 ? "டீ (T), T joint" : "டீ (T), T joint, மூணு வழி", "Tee", "piece", "tee, T, T joint, டீ, டி");
  add(`PVC Coupler / Socket ${m}mm`, "கப்ளர் (coupler), socket, joint", "Coupler", "piece", "coupler, socket, joint, கப்ளர்");
  add(`PVC End Cap ${m}mm`, "கேப் (cap), end cap, மூடி", "End Cap", "piece", "end cap, cap, மூடி");
  add(`PVC MTA (Male Thread Adapter) ${m}mm`, "MTA, male thread, thread socket", "MTA", "piece", "MTA, male adapter, thread adapter");
}
for (const m of ["75x63", "90x75", "110x90"]) add(`PVC Reducer ${m}mm`, "ரெடியூசர் (reducer), reducing socket", "Reducer", "piece", "reducer, reducing socket, ரெடியூசர்");
for (const i of ["2", "2.5", "3", "4"]) add(`Foot Valve ${i} inch`, "புட் வால்வு (foot valve), அடி வால்வு, சக்ஷன் வால்வு", "Foot Valve", "piece", "foot valve, புட் வால்வு, அடி வால்வு, suction valve");
for (const i of ["1", "1.5"]) add(`PVC Ball Valve ${i} inch`, "வால்வு (valve), ball valve, gate valve, tap", "Ball Valve", "piece", "ball valve, valve, வால்வு, tap, gate valve");
add("PVC Solvent Cement 100 ml", "பசை (gum), solvent", "Solvent Cement", "tin", "solvent, pvc gum, பசை", 90);
add("Insulation Tape", "டேப் (tape), இன்சுலேஷன் டேப்", "Tape", "roll", "tape, insulation tape, டேப்", 20, "Electrical");
add("House Wire 1.5 sq mm (90 m)", "வயர் (wire)", "Wire", "coil", "wire, house wire, வயர்", 1800, "Electrical", 25);
add("House Wire 2.5 sq mm (90 m)", "வயர் (wire)", "Wire", "coil", "wire, house wire, வயர்", 2700, "Electrical");
add("Wall Plug", "கிட்டி (gitti)", "Fixings", "pack", "wall plug, gitti", 20, "Hardware");
add("3 Pin Socket 6A", "பிளக் பாயிண்ட்", "Socket", "piece", "plug point, plug பாயிண்ட்", 45, "Electrical");
add("Wire Nails 2 inch", "ஆணி (nail)", "Nails", "kg", "nails, nail, ஆணி", 110, "Hardware");
add("Garden Hose 0.5 inch", "ஹோஸ் (hose)", "Hose", "metre", "hose, ஹோஸ்", 30);
add("Bib Tap", "குழாய் டேப்", "Tap", "piece", "bib tap, water tap", "");

export const shopProducts = () => sheetToProducts([HEAD, ...rows].join("\n")).map(toDoc).map(({ id, doc }) => fromDoc({ id, ...doc }));
export const loadShop = () => setProducts(shopProducts());
