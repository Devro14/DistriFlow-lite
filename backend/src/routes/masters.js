// UC-02 Kelola Pengguna, UC-05 Kelola Barang, UC-06 Kelola Pelanggan (aturan validasi sesuai User Manual Bab VII)
const db = require("../data");
const crudRouter = require("./crud");
const { hashPassword } = require("../utils/security");
const { outstandingOf, restockInfo, riskOf } = require("../services/smartService");

const ROLES = ["ADMIN", "SALES", "KASIR", "GUDANG"];
const UNITS = ["pcs", "dus", "karung", "liter", "kg"];
const isNum = (v) => v !== "" && v !== null && Number.isFinite(Number(v));

// Jumlah Admin aktif selain pengguna tertentu
const otherActiveAdmins = (id) => db.users.filter((u) => u.id !== id && u.role === "ADMIN" && u.is_active).length;

// ---------- Pengguna (Admin) ----------
const users = crudRouter(db.users, {
  fields: ["name", "username", "password", "role"], required: ["name", "username", "password", "role"],
  unique: "username", uniqueMessage: "Username sudah terdaftar",
  readRoles: ["ADMIN"], writeRoles: ["ADMIN"],
  validate: (b, item) => {
    if (["name", "username", "password", "role"].some((k) => b[k] !== undefined && typeof b[k] !== "string")) return "Format data tidak valid";
    if (b.name && b.name.length > 100) return "Nama maksimal 100 karakter";
    if (b.username !== undefined && (/\s/.test(b.username) || b.username.length > 50)) return "Username tanpa spasi, maksimal 50 karakter";
    if (b.password && b.password.length < 8) return "Password minimal 8 karakter";
    if (b.role !== undefined && !ROLES.includes(b.role)) return "Peran tidak valid";
    // Mengubah peran Admin aktif terakhir menjadi peran lain dilarang
    if (item && item.role === "ADMIN" && item.is_active && b.role && b.role !== "ADMIN" && otherActiveAdmins(item.id) === 0) {
      return "Minimal harus ada satu Admin aktif";
    }
    return null;
  },
  prepare: (b, item) => {
    const out = { ...b, name: b.name?.trim() ?? item?.name };
    if (out.password) {
      out.password = hashPassword(out.password);
      if (item) out.token_version = item.token_version + 1; // reset password -> semua sesi pengguna diakhiri
    } else delete out.password;
    if (!item) Object.assign(out, { failed_attempts: 0, locked_until: 0, token_version: 0 });
    return out;
  },
  present: ({ password, failed_attempts, locked_until, token_version, ...rest }) => rest, // password tidak pernah dikirim
  canDeactivate: (u) => (u.role === "ADMIN" && otherActiveAdmins(u.id) === 0 ? "Minimal harus ada satu Admin aktif" : null),
  onDeactivate: (u) => { u.token_version += 1; },  // penonaktifan langsung menghapus semua sesi aktif
});

// ---------- Barang (kelola: Admin; lihat: Petugas Gudang; Sales butuh data untuk sales order) ----------
const products = crudRouter(db.products, {
  fields: ["code", "name", "unit", "price_retail", "price_wholesale", "min_stock"],
  required: ["code", "name", "unit", "price_retail", "price_wholesale"],
  unique: "code", uniqueMessage: "Kode barang sudah terdaftar",
  readRoles: ["ADMIN", "GUDANG", "SALES"], writeRoles: ["ADMIN"],
  validate: (b, item) => {
    const v = { ...item, ...b };
    if (String(v.code).length > 20) return "Kode barang maksimal 20 karakter";
    if (!UNITS.includes(v.unit)) return "Satuan harus pcs, dus, karung, liter, atau kg";
    if (!isNum(v.price_retail) || Number(v.price_retail) <= 0 || !isNum(v.price_wholesale) || Number(v.price_wholesale) <= 0) {
      return "Harga retail dan harga grosir harus lebih dari 0";
    }
    if (v.min_stock !== undefined && v.min_stock !== "" && (!Number.isInteger(Number(v.min_stock)) || Number(v.min_stock) < 0)) {
      return "Stok minimum harus 0 atau lebih";
    }
    return null;
  },
  // Stok TIDAK diubah dari form master; stok hanya bertambah lewat Barang Masuk dan berkurang lewat penjualan
  prepare: (b, item) => {
    const out = { ...b };
    ["price_retail", "price_wholesale", "min_stock"].forEach((k) => { if (out[k] !== undefined) out[k] = out[k] === "" ? 0 : Number(out[k]); });
    if (!item) { out.stock = 0; out.min_stock = out.min_stock ?? 0; }
    return out;
  },
  present: (p) => ({ ...p, ...restockInfo(p) }),
});

// ---------- Pelanggan (kelola: Admin; lihat: Kasir; Sales butuh data untuk sales order) ----------
const customers = crudRouter(db.customers, {
  fields: ["code", "name", "address", "phone", "price_level", "credit_limit", "payment_term_days"],
  required: ["code", "name", "phone", "price_level"],
  unique: "code", uniqueMessage: "Kode pelanggan sudah terdaftar",
  readRoles: ["ADMIN", "SALES", "KASIR"], writeRoles: ["ADMIN"],
  validate: (b, item) => {
    const v = { ...item, ...b };
    if (!/^\d{10,14}$/.test(String(v.phone).replace(/[\s-]/g, ""))) return "No. HP harus 10 sampai 14 digit";
    if (!["RETAIL", "GROSIR"].includes(v.price_level)) return "Level harga harus Retail atau Grosir";
    if (v.credit_limit !== undefined && v.credit_limit !== "" && (!isNum(v.credit_limit) || Number(v.credit_limit) < 0)) return "Limit kredit tidak boleh negatif";
    const term = v.payment_term_days;
    if (term !== undefined && term !== "" && (!Number.isInteger(Number(term)) || term < 0 || term > 90)) return "Tempo harus 0 sampai 90 hari";
    return null;
  },
  prepare: (b, item) => {
    const out = { ...b };
    if (out.phone !== undefined) out.phone = String(out.phone).replace(/[\s-]/g, "");
    ["credit_limit", "payment_term_days"].forEach((k) => {
      if (out[k] !== undefined) out[k] = out[k] === "" ? 0 : Number(out[k]); // kosong = 0 (limit 0 = hanya tunai)
      else if (!item) out[k] = 0;
    });
    return out;
  },
  present: (c) => {
    const outstanding = outstandingOf(c.id);
    return { ...c, outstanding, remaining_limit: Math.max(c.credit_limit - outstanding, 0), ...riskOf(c) };
  },
});

module.exports = { users, products, customers };
