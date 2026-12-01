// Service: logika bisnis sales order dan pembayaran (perhitungan uang dilakukan di server)
const db = require("../data");
const { outstandingOf, remainingOf } = require("./smartService");
const { toNum, isText } = require("../utils/validate");

class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const today = () => db.daysAgo(0);
const addDays = (dateStr, days) => {
  const d = new Date(dateStr + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
};
const rp = (n) => "Rp" + Number(n).toLocaleString("id-ID");

// Harga satuan sesuai level harga pelanggan (FR-06)
function unitPrice(product, customer) {
  return customer.price_level === "GROSIR" ? product.price_wholesale : product.price_retail;
}

// Catat mutasi stok (MASUK / KELUAR / BATAL)
function addMovement(product_id, type, qty, user_id, doc_no = null) {
  db.stockMovements.push({ id: db.nextId(db.stockMovements), product_id, type, qty, doc_no, user_id, created_at: new Date().toISOString() });
}

// Hitung baris item + validasi stok (FR-07, FR-08).
// Kode barang yang sama digabung jadi satu baris, stok dicek dari jumlah totalnya.
function buildItems(rawItems, customer) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) throw new AppError(400, "Minimal satu barang harus dipilih");
  const merged = new Map();
  rawItems.forEach((it) => {
    if (!it || typeof it !== "object") throw new AppError(400, "Format barang tidak valid");
    const id = toNum(it.product_id);
    const prev = merged.get(id) || { qty: 0, discount: 0 };
    const disc = it.discount === undefined || it.discount === "" ? 0 : toNum(it.discount);
    merged.set(id, { qty: prev.qty + toNum(it.qty), discount: prev.discount + disc });
  });
  return [...merged].map(([id, { qty, discount }]) => {
    const product = db.products.find((p) => p.id === id && p.is_active);
    if (!product) throw new AppError(404, "Barang tidak ditemukan");
    if (!Number.isInteger(qty) || qty < 1) throw new AppError(400, `Jumlah ${product.name} harus bilangan bulat minimal 1`);
    if (qty > product.stock) throw new AppError(409, `Stok ${product.name} tidak cukup, tersedia ${product.stock}`);
    if (!(discount >= 0)) throw new AppError(400, "Diskon tidak boleh negatif");
    const price = unitPrice(product, customer);
    if (discount > qty * price) throw new AppError(400, `Diskon ${product.name} melebihi subtotal baris`);
    return { product_id: product.id, qty, unit_price: price, discount, line_total: qty * price - discount };
  });
}

// UC-03: simpan order baru berstatus DRAFT. Order yang sudah tersimpan TIDAK dapat diedit.
function createOrder({ customer_id, items }, user) {
  const customer = db.customers.find((c) => c.id === toNum(customer_id) && c.is_active);
  if (!customer) throw new AppError(404, "Pelanggan tidak ditemukan");
  const built = buildItems(items, customer);
  const date = today();
  const seq = db.salesOrders.filter((o) => o.order_date === date).length + 1;
  const order = {
    id: db.nextId(db.salesOrders),
    order_no: `SO-${date.replace(/-/g, "")}-${String(seq).padStart(3, "0")}`,
    order_date: date, customer_id: customer.id, user_id: user.id,
    items: built, total: built.reduce((s, i) => s + i.line_total, 0),
    payment_type: null, status: "DRAFT", due_date: null,
  };
  db.salesOrders.push(order);
  return order;
}

// Pembatalan order oleh Admin (alasan wajib). Stok dikembalikan hanya untuk order PIUTANG.
function cancelOrder(order, reason, user) {
  if (!["DRAFT", "PIUTANG"].includes(order.status)) throw new AppError(409, "Order Lunas atau Batal tidak dapat dibatalkan");
  if (!isText(reason) || !reason.trim()) throw new AppError(400, "Alasan pembatalan wajib diisi");
  if (order.status === "PIUTANG") {
    order.items.forEach((it) => {
      db.products.find((p) => p.id === it.product_id).stock += it.qty;
      addMovement(it.product_id, "BATAL", it.qty, user.id, order.order_no);
    });
  }
  Object.assign(order, { status: "BATAL", cancel_reason: String(reason).trim(), cancelled_by: user.id, cancelled_at: new Date().toISOString() });
  return order;
}

// UC-04: pembayaran pertama sebuah order (FR-10, FR-12) – aturan nominal sesuai User Manual 5.2
function payOrder(order, { payment_type, amount, method = "TUNAI" }, user) {
  if (order.status !== "DRAFT") throw new AppError(409, "Order sudah dibayar atau dibatalkan");
  if (!["TUNAI", "KREDIT"].includes(payment_type)) throw new AppError(400, "Jenis pembayaran harus Tunai atau Kredit");
  if (!["TUNAI", "TRANSFER"].includes(method)) throw new AppError(400, "Metode bayar harus Tunai atau Transfer");
  const paid = toNum(amount);
  if (!Number.isFinite(paid) || paid < 0) throw new AppError(400, "Nominal harus berupa angka dan tidak negatif");
  if (payment_type === "TUNAI" && paid < order.total) throw new AppError(400, `Nominal kurang ${rp(order.total - paid)}`);
  if (method === "TRANSFER" && paid > order.total) throw new AppError(400, "Transfer tidak memiliki kembalian, nominal paling banyak sama dengan total");

  const customer = db.customers.find((c) => c.id === order.customer_id);
  const remaining = Math.max(order.total - paid, 0);
  if (payment_type === "KREDIT" && remaining > 0) {
    const sisaLimit = Math.max(customer.credit_limit - outstandingOf(customer.id), 0);
    if (remaining > sisaLimit) throw new AppError(409, `Melebihi limit kredit. Sisa limit kredit pelanggan ${rp(sisaLimit)}`);
  }

  // Cek ulang stok SEBELUM mengubah data apa pun (tidak ada perubahan setengah-setengah)
  const short = order.items.map((it) => ({ it, p: db.products.find((x) => x.id === it.product_id) }))
    .filter(({ it, p }) => it.qty > p.stock).map(({ p }) => `${p.name} (tersedia ${p.stock})`);
  if (short.length) throw new AppError(409, `Stok tidak cukup: ${short.join(", ")}. Order tetap Draft.`);

  // Semua valid -> simpan perubahan
  order.items.forEach((it) => {
    db.products.find((x) => x.id === it.product_id).stock -= it.qty;
    addMovement(it.product_id, "KELUAR", it.qty, user.id, order.order_no);
  });
  const change = Math.max(paid - order.total, 0); // kredit >= total juga dapat kembalian
  order.payment_type = payment_type;
  order.processed_by = user.id; // Kasir yang memproses (tampil di invoice)
  order.status = remaining > 0 ? "PIUTANG" : "LUNAS";
  order.due_date = remaining > 0 ? addDays(today(), customer.payment_term_days) : null;
  const payment = {
    id: db.nextId(db.payments), sales_order_id: order.id, user_id: user.id,
    paid_at: new Date().toISOString(), amount: paid, change_amount: change, method, note: "",
  };
  if (paid > 0) db.payments.push(payment); // kredit tanpa uang muka tidak mencatat pembayaran
  return { order, payment: paid > 0 ? payment : null, change, remaining };
}

// UC-06: pelunasan piutang (minimal Rp1, tidak boleh melebihi sisa piutang)
function payReceivable(order, { amount, method = "TUNAI", note = "" }, user) {
  if (order.status !== "PIUTANG") throw new AppError(409, "Order ini bukan piutang");
  if (!["TUNAI", "TRANSFER"].includes(method)) throw new AppError(400, "Metode bayar harus Tunai atau Transfer");
  const paid = toNum(amount);
  const remaining = remainingOf(order);
  if (!Number.isFinite(paid) || paid < 1) throw new AppError(400, "Nominal pelunasan minimal Rp1");
  if (paid > remaining) throw new AppError(400, `Nominal melebihi sisa piutang ${rp(remaining)}`);
  const payment = {
    id: db.nextId(db.payments), sales_order_id: order.id, user_id: user.id,
    paid_at: new Date().toISOString(), amount: paid, change_amount: 0, method, note: (isText(note) && note.trim()) || "Pelunasan piutang",
  };
  db.payments.push(payment);
  if (remainingOf(order) === 0) {
    // simpan jatuh tempo asli untuk perhitungan skor risiko (dibayar setelah jatuh tempo?)
    Object.assign(order, { status: "LUNAS", original_due_date: order.due_date, paid_off_at: today(), due_date: null });
  }
  return { order, payment, remaining: remainingOf(order) };
}

module.exports = { AppError, today, addMovement, createOrder, cancelOrder, payOrder, payReceivable, unitPrice };
