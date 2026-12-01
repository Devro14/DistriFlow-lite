// Entry point REST API DistriFlow Lite
// Komunikasi front-end <-> back-end memakai protokol HTTP dengan format JSON.
const express = require("express");
const os = require("os");
const db = require("./data");
const { requireAuth, requireRole } = require("./middleware/auth");
const masters = require("./routes/masters");
const { payments, receivables, stockIn, dashboard, reports } = require("./routes/finance");
const svc = require("./services/orderService");

const app = express();
const PORT = process.env.PORT || 3000;
const ALLOWED_ORIGIN = process.env.CORS_ORIGIN || "*";

app.disable("x-powered-by");   // jangan bocorkan teknologi server
app.use(express.json());

// Header keamanan dasar untuk setiap respons
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");   // browser tidak menebak tipe file
  res.setHeader("X-Frame-Options", "DENY");             // cegah clickjacking (halaman disisipkan di iframe)
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Cache-Control", "no-store");            // data API (order, piutang) tidak disimpan di cache
  next();
});

// CORS sederhana: dibutuhkan saat front-end dijalankan di origin/port berbeda (mode development)
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Expose-Headers", "X-Token"); // token sesi yang diperpanjang
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// Health check untuk load balancer; menampilkan nama server yang melayani
app.get("/api/health", (req, res) => res.json({ success: true, data: { status: "UP", server: os.hostname(), time: new Date().toISOString() } }));

app.use("/api/auth", require("./routes/auth"));

// Semua endpoint di bawah ini wajib login
app.use("/api", requireAuth);

// Cari barang berdasarkan kode + harga sesuai level pelanggan (FR-06)
app.get("/api/products/by-code/:code", requireRole("ADMIN", "SALES"), (req, res) => {
  const p = db.products.find((x) => x.code.toLowerCase() === req.params.code.toLowerCase() && x.is_active);
  if (!p) return res.status(404).json({ success: false, message: "Barang tidak ditemukan" });
  const customer = db.customers.find((c) => c.id === Number(req.query.customer_id));
  const price = customer ? svc.unitPrice(p, customer) : p.price_retail;
  res.json({ success: true, data: { ...p, price } });
});

app.use("/api/users", masters.users);
app.use("/api/customers", masters.customers);
app.use("/api/products", masters.products);
app.use("/api/orders", require("./routes/orders"));
app.use("/api/payments", payments);
app.use("/api/receivables", receivables);
app.use("/api/stock-in", stockIn);
app.use("/api/dashboard", dashboard);
app.use("/api/reports", reports);

// 404 untuk endpoint yang tidak dikenal
app.use("/api", (req, res) => res.status(404).json({ success: false, message: "Endpoint tidak ditemukan" }));

// Penanganan error terpusat (error dari service membawa kode HTTP)
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ success: false, message: "Format data JSON tidak valid" });
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ success: false, message: status === 500 ? "Terjadi kesalahan pada server" : err.message });
});

app.listen(PORT, "0.0.0.0", () => console.log(`DistriFlow API berjalan di http://0.0.0.0:${PORT}`));
