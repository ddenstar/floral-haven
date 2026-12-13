function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

// Orders saved before the rewards columns existed have total = 0 (the migration default),
// so the amount charged is always derived as subtotal minus any rewards discount.
// For newer orders this equals the stored total.
export function orderTotals(order) {
  const subtotal = Math.max(0, finiteNumber(order?.subtotal));
  const discount = Math.min(subtotal, Math.max(0, finiteNumber(order?.discount)));
  const pointsRedeemed = Math.max(0, Math.trunc(finiteNumber(order?.points_redeemed)));
  const total = Math.round((subtotal - discount) * 100) / 100;
  return { subtotal, discount, pointsRedeemed, total };
}

export function formatMoney(value) {
  return `$${finiteNumber(value).toFixed(2)}`;
}
