/*
  A sound key for names, the same for Tamil script and English letters:
  "முருகன்" and "Murugan" → "murukan";  "கண்ணன்" and "Kannan" → "kanan".
  Used only to match names (customers), never shown.
*/
const CONS = { க: "k", ங: "ng", ச: "s", ஞ: "nj", ட: "t", ண: "n", த: "t", ந: "n", ப: "p", ம: "m", ய: "y", ர: "r", ல: "l", வ: "v",
  ழ: "l", ள: "l", ற: "r", ன: "n", ஜ: "j", ஷ: "s", ஸ: "s", ஹ: "h", க்ஷ: "ks" };
const VOW = { அ: "a", ஆ: "aa", இ: "i", ஈ: "ii", உ: "u", ஊ: "uu", எ: "e", ஏ: "ee", ஐ: "ai", ஒ: "o", ஓ: "oo", ஔ: "au" };
const SIGN = { "ா": "aa", "ி": "i", "ீ": "ii", "ு": "u", "ூ": "uu", "ெ": "e", "ே": "ee", "ை": "ai", "ொ": "o", "ோ": "oo", "ௌ": "au", "்": "" };

export function toLatin(s) {
  let out = "";
  const ch = [...String(s).normalize("NFC")];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    if (CONS[c]) {
      const next = ch[i + 1];
      if (next in SIGN) { out += CONS[c] + SIGN[next]; i++; } else out += CONS[c] + "a";
    } else if (VOW[c]) out += VOW[c];
    else out += c;
  }
  return out;
}

export function soundKey(s) {
  return toLatin(String(s).toLowerCase())
    .replace(/[^a-z ]/g, "")
    .replace(/zh/g, "l").replace(/th/g, "t").replace(/dh/g, "t").replace(/d/g, "t").replace(/sh|ch/g, "s")
    .replace(/g/g, "k").replace(/b/g, "p").replace(/w/g, "v").replace(/ph|f/g, "p").replace(/z/g, "s")
    .replace(/ts/g, "ks")         // லட்சுமி / Lakshmi
    .replace(/(.)\1+/g, "$1")   // aa → a, nn → n
    .replace(/\s+/g, " ").trim();
}
