import { canon, sameItem } from "./search.js";
import { typeOf } from "./vision/match.js";
/*
  What goes with what at a hardware counter. Pure. At most two things that this shop
  really stocks, in the same size when there is one.
  Left: kind of item (types.json). Right: what to offer, best first. Edit freely.
*/
const GOES_WITH = {
  pipe: ["solvent", "coupler", "elbow"], elbow: ["solvent", "pipe"], bend: ["solvent", "pipe"], tee: ["solvent", "pipe"], coupler: ["solvent", "pipe"],
  endcap: ["solvent"], reducer: ["solvent", "coupler"], adapter: ["teflon", "solvent"], union: ["teflon", "solvent"],
  footvalve: ["teflon", "clamp", "adapter"], valve: ["teflon", "solvent", "adapter"], tap: ["teflon", "hose"], shower: ["teflon"], hose: ["clamp", "teflon"],
  wire: ["instape", "switch", "clamp"], switch: ["dbox", "wire"], socket: ["dbox", "plugtop", "wire"], dbox: ["switch", "socket"], mcb: ["dbox", "wire"],
  changeover: ["wire", "fuse"], holder: ["bulb", "wire"], bulb: ["holder"], tubelight: ["wire", "screw"], rose: ["wire", "holder"], fan: ["wire", "switch"], motor: ["footvalve", "changeover"],
  rawl: ["screw"], screw: ["rawl", "screwdriver"], hinge: ["screw"], lock: ["screw"], paint: ["brush"], clamp: ["screw", "rawl"], nail: ["hammer"],
};
const sizes = v => new Set([...v.has, v.label && canon(v.label)].filter(Boolean));

export function goesWith(it, vi, items, inBill = new Set()) {
  const out = [], mine = vi != null ? sizes(it.vars[vi]) : new Set();
  for (const kind of GOES_WITH[typeOf(it)] || []) {
    const got = items.filter(x => typeOf(x) === kind && !sameItem(x, it) && !x.vars.some(v => inBill.has(v.id)))
      .sort((a, b) => b.sellCount - a.sellCount)[0];
    if (!got) continue;
    const same = got.vars.findIndex(v => [...sizes(v)].some(z => mine.has(z)));
    // a fitting in the wrong size is no help: offer it only when the size is right or doesn't matter
    if (same < 0 && got.multi && /^(pipe|elbow|coupler|adapter|clamp|footvalve)$/.test(kind)) continue;
    out.push({ it: got, vi: same >= 0 ? same : 0 });
    if (out.length === 2) break;
  }
  return out;
}

// The advice stored with the product (customer_answer): of the size chosen, or the one all sizes share
export function noteOf(it, vi) {
  if (vi != null) return it.vars[vi].note || "";
  const n = new Set(it.vars.map(v => v.note || ""));
  return n.size === 1 ? [...n][0] : "";
}
