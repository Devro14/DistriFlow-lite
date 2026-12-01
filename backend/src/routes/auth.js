// UC-01 Autentikasi: login (dengan penguncian akun), data pengguna aktif, ganti password
const express = require("express");
const db = require("../data");
const { verifyPassword, hashPassword, signToken } = require("../utils/security");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
const MAX_FAILED = 5;                 // batas salah password berturut-turut
const LOCK_MS = 5 * 60 * 1000;        // lama akun terkunci: 5 menit
const fail = (res, status, message) => res.status(status).json({ success: false, message });

router.post("/login", (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== "string" || typeof password !== "string" || !username || !password) return fail(res, 400, "Username dan password wajib diisi");

  const user = db.users.find((u) => u.username === username);
  // Pesan sengaja sama agar tidak membocorkan bagian mana yang salah
  if (!user) return fail(res, 401, "Username atau password salah");
  if (user.locked_until > Date.now()) return fail(res, 423, "Akun terkunci sementara, coba lagi dalam 5 menit");

  if (!verifyPassword(password, user.password)) {
    user.failed_attempts += 1;
    if (user.failed_attempts >= MAX_FAILED) {            // salah ke-5 -> kunci 5 menit
      user.failed_attempts = 0;
      user.locked_until = Date.now() + LOCK_MS;
      return fail(res, 423, "Akun terkunci sementara, coba lagi dalam 5 menit");
    }
    return fail(res, 401, "Username atau password salah");
  }

  user.failed_attempts = 0;
  if (!user.is_active) return fail(res, 403, "Akun tidak aktif, hubungi Admin"); // password benar, akun nonaktif

  const profile = { id: user.id, name: user.name, role: user.role };
  res.json({ success: true, data: { token: signToken({ ...profile, tv: user.token_version }), user: profile } });
});

router.get("/me", requireAuth, (req, res) => res.json({ success: true, data: req.user }));

router.put("/password", requireAuth, (req, res) => {
  const { old_password, new_password, confirm_password } = req.body || {};
  const user = db.users.find((u) => u.id === req.user.id);
  if (![old_password, new_password, confirm_password].every((v) => typeof v === "string")) return fail(res, 400, "Semua field password wajib diisi");
  if (!verifyPassword(old_password, user.password)) return fail(res, 400, "Password lama salah");
  if (!new_password || new_password.length < 8) return fail(res, 400, "Password baru minimal 8 karakter");
  if (new_password === old_password) return fail(res, 400, "Password baru harus berbeda dari password lama");
  if (new_password !== confirm_password) return fail(res, 400, "Konfirmasi password tidak sama");
  user.password = hashPassword(new_password);
  res.json({ success: true, message: "Password berhasil diganti" });
});

module.exports = router;
