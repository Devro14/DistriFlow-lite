// Keamanan: hash password (scrypt) dan token JWT (HMAC-SHA256)
// Hanya memakai modul crypto bawaan Node.js, tanpa library tambahan.
const crypto = require("crypto");

const SECRET = process.env.JWT_SECRET || "distriflow-dev-secret-ganti-di-produksi";
if (!process.env.JWT_SECRET) {
  console.warn("PERINGATAN: JWT_SECRET belum diatur, memakai secret bawaan (hanya untuk development). Di EC2 gunakan scripts/setup_ec2.sh.");
}
const TOKEN_TTL_SECONDS = 30 * 60; // sesi 30 menit (sesuai FR-02 SKPL)

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(plain, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(plain, stored) {
  if (typeof plain !== "string") return false; // input non-teks langsung dianggap salah
  const [salt, hash] = stored.split(":");
  const test = crypto.scryptSync(plain, salt, 32);
  return crypto.timingSafeEqual(test, Buffer.from(hash, "hex"));
}

const b64url = (buf) => Buffer.from(buf).toString("base64url");

// JWT dipakai agar login dikenali oleh back-end mana pun di belakang load balancer
function signToken(payload) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
  const body = b64url(JSON.stringify({ ...payload, exp }));
  const sig = crypto.createHmac("sha256", SECRET).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  const [header, body, sig] = (token || "").split(".");
  if (!header || !body || !sig) return null;
  const expected = crypto.createHmac("sha256", SECRET).update(`${header}.${body}`).digest("base64url");
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const payload = JSON.parse(Buffer.from(body, "base64url").toString());
  if (payload.exp < Math.floor(Date.now() / 1000)) return null; // token kedaluwarsa
  return payload;
}

module.exports = { hashPassword, verifyPassword, signToken, verifyToken };
