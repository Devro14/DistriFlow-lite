// Fitur cerdas (User Manual Bab IX): rekomendasi restock & skor risiko pelanggan
const db = require("../data");

const SOLD = ["LUNAS", "PIUTANG"]; // hanya order yang benar-benar terjual

// Total piutang berjalan milik satu pelanggan
function outstandingOf(customerId) {
  return db.salesOrders.filter((o) => o.customer_id === customerId && o.status === "PIUTANG")
    .reduce((sum, o) => sum + remainingOf(o), 0);
}

// Uang yang sudah masuk untuk satu order (nominal dikurangi kembalian)
const paidOf = (order) => db.payments.filter((p) => p.sales_order_id === order.id)
  .reduce((s, p) => s + p.amount - p.change_amount, 0);

const remainingOf = (order) => Math.max(order.total - paidOf(order), 0);

// 9.1 Rekomendasi restock
function restockInfo(product) {
  const from = db.daysAgo(30);
  const sold30 = db.salesOrders.filter((o) => SOLD.includes(o.status) && o.order_date > from)
    .flatMap((o) => o.items).filter((it) => it.product_id === product.id)
    .reduce((s, it) => s + it.qty, 0);
  const avgDaily = sold30 / 30;                                          // rata-rata terjual per hari
  const daysLeft = avgDaily > 0 ? Math.floor(product.stock / avgDaily) : null; // null = tidak terjual 30 hari
  const needRestock = (daysLeft !== null && daysLeft <= 7) || product.stock < product.min_stock;
  const suggestion = needRestock
    ? Math.max(Math.ceil(avgDaily * 14 - product.stock), product.min_stock - product.stock, 0) : 0;
  return { sold_30d: sold30, avg_daily: Number(avgDaily.toFixed(2)), days_left: daysLeft, need_restock: needRestock, restock_suggestion: suggestion };
}

// 9.2 Skor risiko pelanggan 0–3 (satu poin per kondisi)
function riskOf(customer) {
  const today = db.daysAgo(0);
  const outstanding = outstandingOf(customer.id);
  const overdue = db.salesOrders.some((o) => o.customer_id === customer.id && o.status === "PIUTANG" && o.due_date < today);
  const nearLimit = customer.credit_limit > 0 && outstanding >= 0.8 * customer.credit_limit;
  const latePaid = db.salesOrders.filter((o) => o.customer_id === customer.id && o.payment_type === "KREDIT"
    && o.paid_off_at && o.original_due_date && o.paid_off_at > o.original_due_date && o.paid_off_at >= db.daysAgo(90)).length >= 2;
  const score = [overdue, nearLimit, latePaid].filter(Boolean).length;
  return { risk_score: score, risk_label: score === 0 ? "Aman" : score === 1 ? "Waspada" : "Berisiko" };
}

module.exports = { outstandingOf, paidOf, remainingOf, restockInfo, riskOf };
