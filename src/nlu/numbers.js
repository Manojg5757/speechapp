/*
  Number words → values, for canon() in search.js. Tamil script, Tamil in Latin letters
  (what the recogniser sometimes writes), and English. Compounds add up or multiply:
  "இருநூத்தி ஐம்பது" → 200 + 50 = 250,  "rendu nooru" → 2 × 100,  "aayirathu anjooru" → 1500.
  A smaller number followed by a bigger one is NOT added ("two fifty" stays "2 50"),
  so the parser can read it as 250 for money or as qty 2 + size 50 for an item.
*/
const W = {
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, twentyfive: 25, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  hundred: 100, thousand: 1000, dozen: 12,

  // Tamil script (formal and spoken forms)
  ஒன்று: 1, ஒண்ணு: 1, ஒன்னு: 1, ஒரு: 1, இரண்டு: 2, ரெண்டு: 2, இரெண்டு: 2, மூன்று: 3, மூணு: 3, நான்கு: 4, நாலு: 4,
  ஐந்து: 5, அஞ்சு: 5, ஆறு: 6, ஏழு: 7, எட்டு: 8, ஒன்பது: 9, ஒம்போது: 9, பத்து: 10,
  பதினொன்று: 11, பதினொன்னு: 11, பன்னிரண்டு: 12, பன்னெண்டு: 12, பதிமூணு: 13, பதின்மூன்று: 13, பதினாலு: 14, பதினான்கு: 14,
  பதினஞ்சு: 15, பதினைந்து: 15, பதினாறு: 16, பதினேழு: 17, பதினெட்டு: 18, பத்தொன்பது: 19,
  இருபது: 20, இருவது: 20, இருபத்தி: 20, இருவத்தி: 20, முப்பது: 30, முப்பத்தி: 30, நாற்பது: 40, நாப்பது: 40, நாப்பத்தி: 40,
  ஐம்பது: 50, அம்பது: 50, ஐம்பத்தி: 50, அம்பத்தி: 50, அறுபது: 60, அறுவது: 60, எழுபது: 70, எழுவது: 70, எண்பது: 80, எம்பது: 80, தொண்ணூறு: 90,
  நூறு: 100, நூத்தி: 100, இருநூறு: 200, இருநூத்தி: 200, முன்னூறு: 300, முன்னூத்தி: 300, நானூறு: 400, நானூத்தி: 400,
  ஐநூறு: 500, அஞ்சுநூறு: 500, ஐநூத்தி: 500, அறுநூறு: 600, எழுநூறு: 700, எண்ணூறு: 800, தொள்ளாயிரம்: 900,
  ஆயிரம்: 1000, ஆயிரத்து: 1000, ஆயிரத்தி: 1000, இரண்டாயிரம்: 2000, ரெண்டாயிரம்: 2000, மூவாயிரம்: 3000, நாலாயிரம்: 4000, ஐயாயிரம்: 5000, அஞ்சாயிரம்: 5000,
  ரெண்டாயிரத்து: 2000, இரண்டாயிரத்து: 2000, மூவாயிரத்து: 3000, நாலாயிரத்து: 4000, ஐயாயிரத்து: 5000, அஞ்சாயிரத்து: 5000,
  // spoken run-together forms: "நூத்தம்பது" = 150
  நூத்தம்பது: 150, இருநூத்தம்பது: 250, முன்னூத்தம்பது: 350, நானூத்தம்பது: 450, ஐநூத்தம்பது: 550,
  டஜன்: 12,

  // Tamil in Latin letters
  onnu: 1, oru: 1, rendu: 2, irandu: 2, moonu: 3, munu: 3, naalu: 4, nalu: 4, anju: 5, aanju: 5, aaru: 6, ezhu: 7, elu: 7,
  ettu: 8, onbathu: 9, ombodhu: 9, pathu: 10, padhu: 10, irupathu: 20, iruvathu: 20, muppathu: 30, naapathu: 40, narpathu: 40,
  aimbathu: 50, ambathu: 50, arubathu: 60, ezhubathu: 70, enbathu: 80, thonnooru: 90, nooru: 100, noothi: 100,
  irunooru: 200, irunoothi: 200, munnooru: 300, naanooru: 400, ainooru: 500, anjooru: 500, aranooru: 600, ezhunooru: 700,
  ennooru: 800, thollaayiram: 900, aayiram: 1000, aayirathu: 1000, rendaayiram: 2000, moovaayiram: 3000, anjaayiram: 5000,
};
export const NUMBER_WORDS = W;

// Fraction words in Latin letters (Tamil script ones are in search.js PHRASES)
export const LATIN_FRACTIONS = [["onnarai", "1.5"], ["onnara", "1.5"], ["rendarai", "2.5"], ["mukkaal", "0.75"], ["mukkal", "0.75"], ["arai", "0.5"]];

// Add the next number word to a running total, or return null to start a new number
export function combine(total, v) {
  if (total == null) return v;
  if ((v === 100 || v === 1000) && total < v) return total * v;     // rendu nooru → 200
  if (v === 12 && total < 12) return total * 12;                    // rendu dozen → 24
  if (total > v && String(v).length < String(total).length) return total + v; // 200 + 50, 20 + 5, 1000 + 500
  if (total % 1000 === 0 && v < 1000 && total > v) return total + v; // 2000 + 500
  return null;
}
