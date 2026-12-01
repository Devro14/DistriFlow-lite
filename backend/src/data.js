// Data DistriFlow di-hardcode dalam struktur JSON (array of object).
// Sesuai ketentuan mata kuliah: TIDAK memakai database.
// Data hidup di memori, sehingga kembali ke kondisi awal setiap server di-restart.
// Tanggal contoh dibuat relatif terhadap hari ini supaya dashboard, piutang, dan fitur cerdas selalu punya data.
const { hashPassword } = require("./utils/security");

// Tanggal "n hari yang lalu" dalam format YYYY-MM-DD (n negatif = n hari ke depan)
// Tanggal mengikuti zona waktu Indonesia (WIB), bukan UTC: server EC2 umumnya memakai UTC,
// sehingga order pukul 00.00–07.00 WIB tidak tercatat pada tanggal kemarin.
const APP_TZ = process.env.APP_TZ || "Asia/Jakarta";
const localToday = () => new Date().toLocaleDateString("sv-SE", { timeZone: APP_TZ }); // format YYYY-MM-DD
const daysAgo = (n) => { const d = new Date(localToday() + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
const soNo = (date, seq) => `SO-${date.replace(/-/g, "")}-${String(seq).padStart(3, "0")}`;

const users = [
  { id: 1, name: "Devrosan", username: "admin", password: hashPassword("admin123"), role: "ADMIN", is_active: true },
  { id: 2, name: "Raihan Haryo", username: "sales1", password: hashPassword("sales123"), role: "SALES", is_active: true },
  { id: 3, name: "Zuriel Egan", username: "kasir1", password: hashPassword("kasir123"), role: "KASIR", is_active: true },
  { id: 4, name: "Wulan Agustin", username: "gudang1", password: hashPassword("gudang123"), role: "GUDANG", is_active: true },
].map((u) => ({ ...u, failed_attempts: 0, locked_until: 0, token_version: 0 })); // data penguncian login & sesi

const customers = [
  { id: 1, code: "PLG-001", name: "Toko Makmur", address: "Jl. Astana Anyar No. 120, Bandung", phone: "081234567890",
    price_level: "GROSIR", credit_limit: 2500000, payment_term_days: 14, is_active: true },
  { id: 2, code: "PLG-007", name: "Toko Berkah", address: "Jl. Cibadak No. 44, Bandung", phone: "081398765432",
    price_level: "RETAIL", credit_limit: 5000000, payment_term_days: 14, is_active: true },
  { id: 3, code: "PLG-012", name: "Toko Sumber Rejeki", address: "Jl. Kopo No. 8, Bandung", phone: "085711223344",
    price_level: "RETAIL", credit_limit: 3000000, payment_term_days: 7, is_active: true },
];

// Satuan yang diizinkan: pcs, dus, karung, liter, kg
const products = [
  { id: 1, code: "BRS-05", name: "Beras Premium 5 kg", unit: "karung", price_retail: 75000, price_wholesale: 72000, stock: 30, min_stock: 50, is_active: true },
  { id: 2, code: "MYK-01", name: "Minyak Goreng 1 L", unit: "liter", price_retail: 18000, price_wholesale: 17000, stock: 120, min_stock: 20, is_active: true },
  { id: 3, code: "SBN-08", name: "Sabun Cuci 800 g", unit: "pcs", price_retail: 15000, price_wholesale: 14000, stock: 9, min_stock: 10, is_active: true },
  { id: 4, code: "KCP-01", name: "Kecap Manis 600 ml", unit: "pcs", price_retail: 22000, price_wholesale: 20000, stock: 75, min_stock: 10, is_active: true },
];

// Helper pembuat baris item order
const item = (product_id, qty, unit_price, discount = 0) => ({ product_id, qty, unit_price, discount, line_total: qty * unit_price - discount });

const salesOrders = [
  // Penjualan Beras 30 hari terakhir = 10 + 140 = 150 karung -> contoh perhitungan restock di User Manual
  { id: 1, order_no: soNo(daysAgo(13), 1), order_date: daysAgo(13), customer_id: 2, user_id: 2,
    items: [item(1, 10, 75000)], total: 750000, payment_type: "TUNAI", status: "LUNAS", processed_by: 3, due_date: null },
  { id: 2, order_no: soNo(daysAgo(20), 1), order_date: daysAgo(20), customer_id: 2, user_id: 2,
    items: [item(1, 140, 75000)], total: 10500000, payment_type: "TUNAI", status: "LUNAS", processed_by: 3, due_date: null },
  // Piutang Toko Makmur yang sudah lewat jatuh tempo (risiko: terlambat + piutang >= 80% limit)
  { id: 3, order_no: soNo(daysAgo(30), 1), order_date: daysAgo(30), customer_id: 1, user_id: 2,
    items: [item(2, 120, 17000, 40000)], total: 2000000, payment_type: "KREDIT", status: "PIUTANG", processed_by: 3, due_date: daysAgo(16) },
  // Dua order kredit Toko Sumber Rejeki yang dilunasi setelah jatuh tempo (risiko: Waspada)
  { id: 4, order_no: soNo(daysAgo(60), 1), order_date: daysAgo(60), customer_id: 3, user_id: 2,
    items: [item(4, 20, 22000)], total: 440000, payment_type: "KREDIT", status: "LUNAS", processed_by: 3, due_date: null, original_due_date: daysAgo(53), paid_off_at: daysAgo(45) },
  { id: 5, order_no: soNo(daysAgo(40), 1), order_date: daysAgo(40), customer_id: 3, user_id: 2,
    items: [item(4, 10, 22000)], total: 220000, payment_type: "KREDIT", status: "LUNAS", processed_by: 3, due_date: null, original_due_date: daysAgo(33), paid_off_at: daysAgo(25) },
  // Order hari ini yang menunggu pembayaran Kasir
  { id: 6, order_no: soNo(daysAgo(0), 1), order_date: daysAgo(0), customer_id: 2, user_id: 2,
    items: [item(3, 4, 15000), item(4, 5, 22000)], total: 170000, payment_type: null, status: "DRAFT", due_date: null },
];

const payments = [
  { id: 1, sales_order_id: 1, user_id: 3, paid_at: daysAgo(13) + "T14:32:00", amount: 800000, change_amount: 50000, method: "TUNAI", note: "" },
  { id: 2, sales_order_id: 2, user_id: 3, paid_at: daysAgo(20) + "T10:05:00", amount: 10500000, change_amount: 0, method: "TRANSFER", note: "" },
  { id: 3, sales_order_id: 4, user_id: 3, paid_at: daysAgo(45) + "T09:00:00", amount: 440000, change_amount: 0, method: "TUNAI", note: "Pelunasan piutang" },
  { id: 4, sales_order_id: 5, user_id: 3, paid_at: daysAgo(25) + "T09:00:00", amount: 220000, change_amount: 0, method: "TUNAI", note: "Pelunasan piutang" },
];

// Mutasi stok: MASUK (barang masuk), KELUAR (penjualan), BATAL (stok kembali karena order dibatalkan)
const stockMovements = [
  { id: 1, product_id: 1, type: "MASUK", qty: 180, doc_no: "SJ-0915", user_id: 4, created_at: daysAgo(25) + "T08:00:00" },
];

// Penghitung ID berikutnya untuk setiap entitas
const nextId = (list) => (list.length ? Math.max(...list.map((x) => x.id)) + 1 : 1);

module.exports = { users, customers, products, salesOrders, payments, stockMovements, nextId, daysAgo };
