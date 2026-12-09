import { purchaseLineBreakdown, validTaxRate } from './itbms.js';

const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .trim().toLowerCase().replace(/\s+/g, ' ');
const dateKey = purchase => String(purchase.date || '') + '|' + String(purchase.createdAt || '') + '|' + String(purchase.id || '');
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const round = n => Math.round((n + Number.EPSILON) * 100) / 100;

/** Compare effective price per recorded unit. Never convert names, sizes, or missing tax fields. */
export function comparePaidPrices(purchases, activeStores) {
  const allowed = new Map(activeStores.filter(store => store.active !== false).map(store => [store.id, store.name]));
  const products = new Map();
  for (const purchase of purchases) {
    if (purchase.paid !== true || !allowed.has(purchase.storeId) || !dayPattern.test(String(purchase.date || ''))) continue;
    const local = new Map();
    for (const item of purchase.items || []) {
      const name = normalize(item.name);
      const unit = normalize(item.unit);
      const qty = Number(item.quantity), price = Number(item.unitPrice), discount = Number(item.discount || 0);
      if (!name || !unit || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0 ||
          !Number.isFinite(discount) || discount < 0 || discount >= price * qty || !validTaxRate(item.taxRate)) continue;
      const key = JSON.stringify([name, unit]);
      const row = local.get(key) || { label: item.name, unit: item.unit, qty: 0, amount: 0 };
      row.qty += qty; row.amount += purchaseLineBreakdown(item).total;
      local.set(key, row);
    }
    for (const [key, row] of local) {
      if (!products.has(key)) products.set(key, { name: row.label, unit: row.unit, observations: new Map() });
      const obs = products.get(key).observations;
      const stamp = dateKey(purchase);
      if (!obs.has(purchase.storeId) || obs.get(purchase.storeId).stamp < stamp) {
        obs.set(purchase.storeId, { price: row.amount / row.qty, date: purchase.date, stamp });
      }
    }
  }
  const comparable = [...products.values()].filter(p => p.observations.size >= 2);
  const stores = [...allowed].map(([id, name]) => ({ id, name, coverage: comparable.filter(p => p.observations.has(id)).length }))
    .filter(s => s.coverage > 0);
  // Use a common basket across fully covered stores. Never award a win using partial totals.
  const basket = comparable.filter(p => stores.every(s => p.observations.has(s.id)));
  const rows = stores.map(s => {
    const observations = (basket.length ? basket : comparable).map(p => p.observations.get(s.id)).filter(Boolean);
    const days = observations.map(o => o.date).sort();
    return { ...s, total: basket.length ? round(observations.reduce((sum, o) => sum + o.price, 0)) : null,
      from: days[0] || '', to: days.at(-1) || '' };
  }).sort((a,b) => a.total !== null && b.total !== null ? a.total-b.total || a.name.localeCompare(b.name,'es') : b.coverage-a.coverage || a.name.localeCompare(b.name,'es'));
  return { rows, comparable, basket };
}
