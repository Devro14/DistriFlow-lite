// Middleware autentikasi (token JWT) dan otorisasi (peran pengguna)
const db = require("../data");
const { verifyToken, signToken } = require("../utils/security");

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  const payload = verifyToken(token);
  if (!payload) return res.status(401).json({ success: false, message: "Sesi berakhir, silakan login kembali" });

  // Akun dinonaktifkan atau password direset Admin -> semua sesi lama langsung tidak berlaku
  const user = db.users.find((u) => u.id === payload.id);
  if (!user || !user.is_active || user.token_version !== payload.tv) {
    return res.status(401).json({ success: false, message: "Sesi berakhir, silakan login kembali" });
  }

  req.user = { id: payload.id, name: payload.name, role: payload.role };
  // Sesi geser (sliding): setiap aktivitas memperpanjang sesi 30 menit lagi
  res.setHeader("X-Token", signToken({ ...req.user, tv: user.token_version }));
  next();
}

// Contoh: requireRole("ADMIN", "KASIR")
const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ success: false, message: "Peran Anda tidak berhak mengakses fitur ini" });
  }
  next();
};

module.exports = { requireAuth, requireRole };
