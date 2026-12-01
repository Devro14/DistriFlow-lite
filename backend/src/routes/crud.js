// Pembuat route CRUD generik untuk data master (Pengguna, Pelanggan, Barang)
// Delete dilakukan sebagai soft delete (is_active = false) agar data transaksi lama tetap utuh.
const express = require("express");
const db = require("../data");
const { requireRole } = require("../middleware/auth");
const { isScalar } = require("../utils/validate");

/**
 * @param {Array} list  array data di memori
 * @param {Object} opt  { fields, required, unique, uniqueMessage, readRoles, writeRoles,
 *                        validate(body, item), prepare(body, item), present(row), canDeactivate(item) }
 *                      validate / canDeactivate mengembalikan pesan error (string) atau null
 */
function crudRouter(list, opt) {
  const router = express.Router();
  const pick = (body) => Object.fromEntries(opt.fields.filter((f) => body[f] !== undefined).map((f) => [f, body[f]]));
  const badType = (body) => Object.values(body).some((v) => !isScalar(v)); // null, boolean, objek, array ditolak
  const present = opt.present || ((x) => x);
  const find = (id) => list.find((x) => x.id === Number(id));
  const bad = (res, status, message) => res.status(status).json({ success: false, message });
  const isTaken = (value, exceptId) => list.some((x) => x.id !== exceptId && String(x[opt.unique]).toLowerCase() === String(value).toLowerCase());

  // READ: daftar + pencarian ?q= (?all=1 juga menampilkan data nonaktif, khusus peran penulis)
  router.get("/", requireRole(...opt.readRoles), (req, res) => {
    const q = (req.query.q || "").toLowerCase();
    const showAll = req.query.all === "1" && opt.writeRoles.includes(req.user.role);
    const rows = list.filter((x) => showAll || x.is_active).map(present)
      .filter((x) => !q || JSON.stringify(x).toLowerCase().includes(q));
    res.json({ success: true, data: rows });
  });

  // READ: detail
  router.get("/:id", requireRole(...opt.readRoles), (req, res) => {
    const item = find(req.params.id);
    if (!item) return bad(res, 404, "Data tidak ditemukan");
    res.json({ success: true, data: present(item) });
  });

  // CREATE
  router.post("/", requireRole(...opt.writeRoles), (req, res) => {
    const body = pick(req.body || {});
    if (badType(body)) return bad(res, 400, "Format data tidak valid");
    if (opt.required.some((f) => body[f] === undefined || String(body[f]).trim() === "")) return bad(res, 400, "Field wajib diisi");
    if (opt.unique && isTaken(body[opt.unique])) return bad(res, 409, opt.uniqueMessage);
    const error = opt.validate && opt.validate(body, null);
    if (error) return bad(res, 400, error);
    const item = { id: db.nextId(list), ...(opt.prepare ? opt.prepare(body, null) : body), is_active: true };
    list.push(item);
    res.status(201).json({ success: true, data: present(item) });
  });

  // UPDATE
  router.put("/:id", requireRole(...opt.writeRoles), (req, res) => {
    const item = find(req.params.id);
    if (!item) return bad(res, 404, "Data tidak ditemukan");
    const body = pick(req.body || {});
    if (badType(body)) return bad(res, 400, "Format data tidak valid");
    if (opt.required.some((f) => body[f] !== undefined && String(body[f]).trim() === "" && f !== "password")) return bad(res, 400, "Field wajib diisi");
    if (opt.unique && body[opt.unique] && isTaken(body[opt.unique], item.id)) return bad(res, 409, opt.uniqueMessage);
    const error = opt.validate && opt.validate(body, item);
    if (error) return bad(res, 400, error);
    Object.assign(item, opt.prepare ? opt.prepare(body, item) : body);
    res.json({ success: true, data: present(item) });
  });

  // DELETE = nonaktifkan (soft delete)
  router.delete("/:id", requireRole(...opt.writeRoles), (req, res) => {
    const item = find(req.params.id);
    if (!item) return bad(res, 404, "Data tidak ditemukan");
    const error = opt.canDeactivate && opt.canDeactivate(item);
    if (error) return bad(res, 409, error);
    item.is_active = false;
    if (opt.onDeactivate) opt.onDeactivate(item);
    res.json({ success: true, message: "Data dinonaktifkan" });
  });

  // Aktifkan kembali data yang nonaktif
  router.post("/:id/activate", requireRole(...opt.writeRoles), (req, res) => {
    const item = find(req.params.id);
    if (!item) return bad(res, 404, "Data tidak ditemukan");
    item.is_active = true;
    res.json({ success: true, data: present(item) });
  });

  return router;
}

module.exports = crudRouter;
