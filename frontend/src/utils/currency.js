export function formatMoney(value, storeProfile) {
  const num = Number(value || 0);
  const symbol = storeProfile?.currency_symbol || '₹';
  return `${symbol}${num.toFixed(2)}`;
}
