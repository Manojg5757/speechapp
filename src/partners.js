/*
  Plumbers, electricians and others who send customers: what they brought in a month and
  what is due to them. Pure (tested in tests/partners.test.js); money is whole rupees.
  A partner is a `customers` doc with partner: true, so one person is one name in the shop.
*/
export const TRADES = {
  plumber: { ta: "பிளம்பர்", en: "Plumber", img: "tap" },
  electrician: { ta: "எலக்ட்ரீசியன்", en: "Electrician", img: "bulb" },
  other: { ta: "மற்றவர்", en: "Other", img: "screw" },
};

export function monthOf(now, back = 0) {
  const d = new Date(now), a = new Date(d.getFullYear(), d.getMonth() - back, 1), b = new Date(d.getFullYear(), d.getMonth() - back + 1, 1);
  return { from: a.getTime(), to: b.getTime(), key: `${a.getFullYear()}-${String(a.getMonth() + 1).padStart(2, "0")}` };
}

// bills of the month + commission entries for the month (an undone payment is a minus entry)
export function partnerTotals(bills, paid = [], rate = 0) {
  const by = new Map(), get = (id, name) => { if (!by.has(id)) by.set(id, { id, name: name || "", bills: 0, sales: 0, paid: 0 }); return by.get(id); };
  for (const b of bills) {
    if (!b.partnerId || b.status === "void") continue;
    const p = get(b.partnerId, b.partnerName); p.bills++; p.sales += b.total;
  }
  for (const e of paid) if (e.kind === "commission") get(e.customerId, e.name).paid += e.amount;
  return [...by.values()].map(p => { const commission = Math.round((p.sales * (Number(rate) || 0)) / 100); return { ...p, commission, due: Math.max(0, commission - p.paid) }; })
    .filter(p => p.bills || p.paid).sort((a, b) => b.sales - a.sales);
}
