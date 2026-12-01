// UC-03 Buat Sales Order, UC-04 Pembayaran & Cetak Invoice
const express = require("express");
const db = require("../data");
const { requireRole } = require("../middleware/auth");
const svc = require("../services/orderService");
const { remainingOf, paidOf, outstandingOf } = require("../services/smartService");

const router = express.Router();
const nameOf = (id) => (db.users.find((u) => u.id === id) || {}).name || "-";

// Lengkapi order dengan nama pelanggan, nama barang, dan sisa tagihan
function detail(order) {
  const customer = db.customers.find((c) => c.id === order.customer_id);
  const payments = db.payments.filter((p) => p.sales_order_id === order.id).map((p) => ({ ...p, kasir_name: nameOf(p.user_id) }));
  return {
    ...order,
    customer_name: customer ? customer.name : "-",
    customer_address: customer ? customer.address : "",
    sales_name: nameOf(order.user_id),
    kasir_name: order.processed_by ? nameOf(order.processed_by) : null,
    cancelled_by_name: order.cancelled_by ? nameOf(order.cancelled_by) : null,
    paid: paidOf(order),
    remaining: ["DRAFT", "PIUTANG"].includes(order.status) ? remainingOf(order) : 0,
    items: order.items.map((it) => {
      const p = db.products.find((x) => x.id === it.product_id);
      return { ...it, code: p.code, name: p.name, unit: p.unit };
    }),
    payments,
  };
}

const findOrder = (req, res) => {
  const order = db.salesOrders.find((o) => o.id === Number(req.params.id));
  if (!order) res.status(404).json({ success: false, message: "Order tidak ditemukan" });
  // Sales hanya boleh membuka order miliknya sendiri
  if (order && req.user.role === "SALES" && order.user_id !== req.user.id) {
    res.status(403).json({ success: false, message: "Order ini bukan milik Anda" });
    return null;
  }
  return order;
};

// READ daftar order: filter tanggal awal-akhir, status, dan pencarian (Sales hanya melihat order miliknya)
router.get("/", requireRole("ADMIN", "SALES", "KASIR"), (req, res) => {
  const { status, q, from, to } = req.query;
  let rows = db.salesOrders.map(detail);
  if (req.user.role === "SALES") rows = rows.filter((o) => o.user_id === req.user.id);
  if (from) rows = rows.filter((o) => o.order_date >= from);
  if (to) rows = rows.filter((o) => o.order_date <= to);
  if (status) rows = rows.filter((o) => o.status === status);
  if (q) rows = rows.filter((o) => (o.order_no + o.customer_name).toLowerCase().includes(q.toLowerCase()));
  res.json({ success: true, data: rows.sort((a, b) => b.id - a.id) });
});

router.get("/:id", requireRole("ADMIN", "SALES", "KASIR"), (req, res) => {
  const order = findOrder(req, res); if (!order) return;
  const customer = db.customers.find((c) => c.id === order.customer_id);
  const outstanding = outstandingOf(customer.id);
  // info limit kredit dipakai halaman pembayaran Kasir
  res.json({ success: true, data: { ...detail(order),
    customer: { ...customer, outstanding, remaining_limit: Math.max(customer.credit_limit - outstanding, 0) } } });
});

// CREATE order DRAFT (tidak ada endpoint edit: order tersimpan tidak bisa diubah)
router.post("/", requireRole("ADMIN", "SALES"), (req, res) => {
  const order = svc.createOrder(req.body || {}, req.user);
  res.status(201).json({ success: true, data: detail(order) });
});

// Batalkan order (Admin, alasan wajib)
router.post("/:id/cancel", requireRole("ADMIN"), (req, res) => {
  const order = findOrder(req, res); if (!order) return;
  res.json({ success: true, data: detail(svc.cancelOrder(order, (req.body || {}).reason, req.user)) });
});

// Pembayaran pertama (Kasir)
router.post("/:id/payments", requireRole("KASIR"), (req, res) => {
  const order = findOrder(req, res); if (!order) return;
  const result = svc.payOrder(order, req.body || {}, req.user);
  res.status(201).json({ success: true, data: { ...result, order: detail(result.order) } });
});

// Data invoice (dipakai halaman cetak invoice A4 / struk 80 mm)
router.get("/:id/invoice", requireRole("ADMIN", "KASIR"), (req, res) => {
  const order = findOrder(req, res); if (!order) return;
  if (!["LUNAS", "PIUTANG"].includes(order.status)) {
    return res.status(409).json({ success: false, message: "Invoice hanya untuk order yang sudah dibayar" });
  }
  const customer = db.customers.find((c) => c.id === order.customer_id);
  res.json({ success: true, data: { ...detail(order), customer } });
});

module.exports = router;
