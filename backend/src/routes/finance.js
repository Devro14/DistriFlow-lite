// Pembayaran, piutang (UC-06), barang masuk (UC-05), dashboard & laporan (UC-07)
const express = require("express");
const db = require("../data");
const { requireRole } = require("../middleware/auth");
const svc = require("../services/orderService");
const { toNum, isText } = require("../utils/validate");
const { remainingOf, paidOf, restockInfo, riskOf } = require("../services/smartService");

const payments = express.Router();
const receivables = express.Router();
const stockIn = express.Router();
const dashboard = express.Router();
const reports = express.Router();
const nameOf = (id) => (db.users.find((u) => u.id === id) || {}).name || "-";
const SOLD = ["LUNAS", "PIUTANG"];

// ---------- Riwayat pembayaran (menu Pembayaran Kasir) ----------
function paymentDetail(p) {
  const o = db.salesOrders.find((x) => x.id === p.sales_order_id);
  const c = o && db.customers.find((x) => x.id === o.customer_id);
  return { ...p, order_no: o ? o.order_no : "-", customer_name: c ? c.name : "-", kasir_name: nameOf(p.user_id),
    order_total: o ? o.total : 0, order_status: o ? o.status : "-", remaining: o ? remainingOf(o) : 0 };
}

payments.get("/", requireRole("ADMIN", "KASIR"), (req, res) => {
  res.json({ success: true, data: db.payments.map(paymentDetail).sort((a, b) => b.id - a.id) });
});

// Detail satu pembayaran (dipakai bukti pembayaran)
payments.get("/:id", requireRole("ADMIN", "KASIR"), (req, res) => {
  const p = db.payments.find((x) => x.id === Number(req.params.id));
  if (!p) return res.status(404).json({ success: false, message: "Pembayaran tidak ditemukan" });
  res.json({ success: true, data: paymentDetail(p) });
});

// ---------- Piutang ----------
receivables.get("/", requireRole("KASIR"), (req, res) => {
  const todayStr = svc.today();
  const rows = db.salesOrders.filter((o) => o.status === "PIUTANG").map((o) => {
    const c = db.customers.find((x) => x.id === o.customer_id);
    return { id: o.id, order_no: o.order_no, customer_name: c.name, total: o.total, paid: paidOf(o),
      remaining: remainingOf(o), due_date: o.due_date, overdue: o.due_date < todayStr, ...riskOf(c) };
  });
  res.json({ success: true, data: rows.sort((a, b) => a.due_date.localeCompare(b.due_date)) });
});

receivables.post("/:orderId/pay", requireRole("KASIR"), (req, res) => {
  const order = db.salesOrders.find((o) => o.id === Number(req.params.orderId));
  if (!order) return res.status(404).json({ success: false, message: "Order tidak ditemukan" });
  res.status(201).json({ success: true, data: svc.payReceivable(order, req.body || {}, req.user) });
});

// ---------- Barang Masuk (Petugas Gudang) ----------
stockIn.get("/", requireRole("ADMIN", "GUDANG"), (req, res) => {
  const rows = db.stockMovements.filter((m) => m.type === "MASUK").map((m) => {
    const p = db.products.find((x) => x.id === m.product_id);
    return { ...m, code: p.code, name: p.name, unit: p.unit, user_name: nameOf(m.user_id) };
  });
  res.json({ success: true, data: rows.sort((a, b) => b.id - a.id) });
});

stockIn.post("/", requireRole("GUDANG"), (req, res) => {
  const { product_id, qty, doc_no, confirm } = req.body || {};
  const product = db.products.find((p) => p.id === toNum(product_id) && p.is_active);
  if (!product) return res.status(404).json({ success: false, message: "Barang tidak ditemukan" });
  const n = toNum(qty);
  if (!Number.isInteger(n) || n < 1) return res.status(400).json({ success: false, message: "Jumlah masuk minimal 1" });
  if (!isText(doc_no) || !doc_no.trim()) return res.status(400).json({ success: false, message: "No. dokumen pemasok wajib diisi" });
  // Peringatan kemungkinan input ganda: dokumen yang sama untuk barang yang sama
  const dup = db.stockMovements.some((m) => m.type === "MASUK" && m.product_id === product.id && m.doc_no === String(doc_no).trim());
  if (dup && confirm !== true) {
    return res.status(409).json({ success: false, duplicate: true,
      message: `No. dokumen ${doc_no} sudah pernah dicatat untuk ${product.name}. Kemungkinan input ganda.` });
  }
  product.stock += n;
  svc.addMovement(product.id, "MASUK", n, req.user.id, String(doc_no).trim());
  res.status(201).json({ success: true, data: { product, stock: product.stock } });
});

// ---------- Dashboard Admin ----------
dashboard.get("/", requireRole("ADMIN"), (req, res) => {
  const todayStr = svc.today();
  const overdue = db.salesOrders.filter((o) => o.status === "PIUTANG" && o.due_date < todayStr);
  const products = db.products.filter((p) => p.is_active).map((p) => ({ ...p, ...restockInfo(p) }));
  res.json({ success: true, data: {
    omzet_hari_ini: db.salesOrders.filter((o) => SOLD.includes(o.status) && o.order_date === todayStr).reduce((s, o) => s + o.total, 0),
    order_hari_ini: db.salesOrders.filter((o) => o.order_date === todayStr && o.status !== "BATAL").length,
    status_hari_ini: ["DRAFT", "LUNAS", "PIUTANG"].reduce((acc, st) => ({ ...acc,
      [st]: db.salesOrders.filter((o) => o.order_date === todayStr && o.status === st).length }), {}),
    jatuh_tempo_jumlah: overdue.length,
    jatuh_tempo_nominal: overdue.reduce((s, o) => s + remainingOf(o), 0),
    stok_menipis: products.filter((p) => p.stock < p.min_stock),
    perlu_restock: products.filter((p) => p.need_restock),
  } });
});

// ---------- Laporan Penjualan (Admin) ----------
reports.get("/", requireRole("ADMIN"), (req, res) => {
  const { type = "day" } = req.query;
  const todayStr = svc.today();
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().startsWith(s);
  if ((req.query.from && !isDate(req.query.from)) || (req.query.to && !isDate(req.query.to))) {
    return res.status(400).json({ success: false, message: "Format tanggal tidak valid (YYYY-MM-DD)" });
  }
  const from = req.query.from || todayStr;
  const to = req.query.to && req.query.to < todayStr ? req.query.to : todayStr; // tanggal akhir dibatasi sampai hari ini
  if (from > to) return res.status(400).json({ success: false, message: "Tanggal awal tidak boleh setelah tanggal akhir" });
  const maxFrom = new Date(to + "T00:00:00Z"); maxFrom.setUTCFullYear(maxFrom.getUTCFullYear() - 1);
  if (from < maxFrom.toISOString().slice(0, 10)) return res.status(400).json({ success: false, message: "Periode paling lama 12 bulan" });

  // Hanya order Lunas dan Piutang; Draft dan Batal tidak dihitung
  const orders = db.salesOrders.filter((o) => SOLD.includes(o.status) && o.order_date >= from && o.order_date <= to);
  const groups = new Map();
  const add = (key, label, qty, total) => {
    const g = groups.get(key) || { label, orders: new Set(), qty: 0, total: 0 };
    g.qty += qty; g.total += total; groups.set(key, g); return g;
  };
  orders.forEach((o) => {
    if (type === "product") {
      o.items.forEach((it) => { const p = db.products.find((x) => x.id === it.product_id);
        add(p.id, `${p.code} – ${p.name}`, it.qty, it.line_total).orders.add(o.id); });
    } else {
      const key = type === "customer" ? o.customer_id : type === "sales" ? o.user_id : o.order_date;
      const label = type === "customer" ? db.customers.find((c) => c.id === o.customer_id).name
        : type === "sales" ? nameOf(o.user_id) : o.order_date;
      add(key, label, o.items.reduce((s, it) => s + it.qty, 0), o.total).orders.add(o.id);
    }
  });
  const rows = [...groups.values()].map((g) => ({ label: g.label, order_count: g.orders.size, qty: g.qty, total: g.total }))
    .sort((a, b) => (type === "day" ? a.label.localeCompare(b.label) : b.total - a.total));
  res.json({ success: true, data: { type, from, to, rows,
    total: { order_count: orders.length, qty: rows.reduce((s, r) => s + r.qty, 0), total: rows.reduce((s, r) => s + r.total, 0) } } });
});

module.exports = { payments, receivables, stockIn, dashboard, reports };
