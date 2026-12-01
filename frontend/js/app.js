// Fungsi bersama: pemanggilan API, sesi login, layout (sidebar + header), format angka, dialog konfirmasi
const Session = {
  get token() { return localStorage.getItem("df_token"); },
  get user() { try { return JSON.parse(localStorage.getItem("df_user")); } catch { return null; } },
  save(token, user) { localStorage.setItem("df_token", token); localStorage.setItem("df_user", JSON.stringify(user)); },
  clear() { localStorage.removeItem("df_token"); localStorage.removeItem("df_user"); },
};

// Sesi berakhir -> kembali ke login dengan pesan
function endSession() { Session.clear(); location.href = "index.html?expired=1"; }

// Wrapper fetch: kirim token JWT, simpan token yang diperpanjang, tangani sesi habis
async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(API_BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(Session.token && { Authorization: "Bearer " + Session.token }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const fresh = res.headers.get("X-Token");              // sesi geser 30 menit
  if (fresh && Session.user) localStorage.setItem("df_token", fresh);
  const json = await res.json().catch(() => ({ success: false, message: "Respons server tidak valid" }));
  if (res.status === 401 && !path.startsWith("/auth/login")) endSession();
  if (!json.success) { const e = new Error(json.message || "Terjadi kesalahan"); e.data = json; throw e; }
  return json.data;
}

// ---------- Format & komponen kecil ----------
const rupiah = (n) => "Rp" + Number(n || 0).toLocaleString("id-ID");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const icon = (name, extra = "") => `<span class="ms" aria-hidden="true" ${extra}>${name}</span>`;   // ikon Material Symbols
const STATUS_LABEL = { DRAFT: "Draft", LUNAS: "Lunas", PIUTANG: "Piutang", BATAL: "Batal" };
const badge = (status) => `<span class="badge b-${esc(status)}">${esc(STATUS_LABEL[status] || status)}</span>`;
const riskBadge = (label) => `<span class="badge r-${esc(label)}">${esc(label)}</span>`;
const activeBadge = (on) => `<span class="badge ${on ? "b-aktif" : "b-nonaktif"}">${on ? "Aktif" : "Nonaktif"}</span>`;
const ROLE_LABEL = { ADMIN: "Admin", SALES: "Sales", KASIR: "Kasir", GUDANG: "Petugas Gudang" };
const today = () => new Date().toLocaleDateString("sv-SE"); // tanggal lokal (WIB) format YYYY-MM-DD
const fmtDate = (s) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "-");          // 2026-11-12 -> 12/11/2026
const longDate = (d = new Date()) => d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const initials = (name) => name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
const $ = (sel) => document.querySelector(sel);

function showAlert(el, msg, type = "err") {
  el.innerHTML = `${icon(type === "ok" ? "check_circle" : type === "warn" ? "warning" : "error")}<div>${esc(msg)}</div>`;
  el.className = `alert show ${type}`;
  if (type === "ok") setTimeout(() => el.classList.remove("show"), 3500);
}

// Dialog konfirmasi bergaya DistriFlow (pengganti confirm() bawaan browser)
function confirmDialog({ title, message, ok = "Ya, lanjutkan", danger = true }) {
  return new Promise((resolve) => {
    const m = document.createElement("div");
    m.className = "modal show";
    m.innerHTML = `<div class="modal-box">
      <div class="ico ${danger ? "red" : ""}">${icon(danger ? "warning" : "help")}</div>
      <h3>${esc(title)}</h3><p>${esc(message)}</p>
      <div class="modal-actions"><button class="btn" data-a="0">Batal</button><button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-a="1">${esc(ok)}</button></div></div>`;
    m.onclick = (e) => { const a = e.target.closest("[data-a]"); if (a || e.target === m) { m.remove(); resolve(a ? a.dataset.a === "1" : false); } };
    document.body.appendChild(m);
  });
}

// Menu sidebar sesuai peran (User Manual 1.3 – Struktur menu pada sidebar) + ikon sesuai Figma
const MENU = [
  { href: "dashboard.html", label: "Dashboard", icon: "space_dashboard", roles: ["ADMIN", "SALES", "KASIR", "GUDANG"] },
  { href: "sales-order.html", label: "Sales Order Baru", icon: "add_shopping_cart", roles: ["ADMIN", "SALES"] },
  { href: "orders.html", label: "Daftar Sales Order", icon: "receipt_long", roles: ["ADMIN", "SALES", "KASIR"] },
  { href: "payments.html", label: "Pembayaran", icon: "payments", roles: ["KASIR"] },
  { href: "receivables.html", label: "Piutang", icon: "account_balance_wallet", roles: ["KASIR"] },
  { href: "products.html", label: "Barang", icon: "inventory_2", roles: ["ADMIN", "GUDANG"] },
  { href: "stock-in.html", label: "Barang Masuk", icon: "move_to_inbox", roles: ["GUDANG"] },
  { href: "customers.html", label: "Pelanggan", icon: "group", roles: ["ADMIN", "KASIR"] },
  { href: "reports.html", label: "Laporan", icon: "bar_chart", roles: ["ADMIN"] },
  { href: "users.html", label: "Pengguna", icon: "manage_accounts", roles: ["ADMIN"] },
];
// Halaman turunan yang menyalakan menu induknya
const PARENT = { "order-detail.html": "orders.html", "payment.html": "payments.html" };

// Hubungkan setiap <label> dengan kolom isian di wadah yang sama (klik label -> fokus ke kolom; terbaca screen reader)
let labelSeq = 0;
function linkLabels(root = document) {
  root.querySelectorAll("label:not([for])").forEach((lb) => {
    if (lb.querySelector("input,select,textarea")) return;            // label yang membungkus input sudah terhubung
    const box = lb.closest(".field") || lb.parentElement;
    const el = box && box.querySelector("input:not([type=radio]):not([type=checkbox]),select,textarea");
    if (!el) return;
    if (!el.id) el.id = `f-${el.name || "input"}-${++labelSeq}`;
    lb.htmlFor = el.id;
  });
}

// Batas tidak aktif 30 menit: jika tidak ada aktivitas, sesi diakhiri
const IDLE_MS = 30 * 60 * 1000;
function watchIdle() {
  let timer;
  const reset = () => { clearTimeout(timer); timer = setTimeout(endSession, IDLE_MS); };
  ["click", "keydown", "mousemove"].forEach((ev) => document.addEventListener(ev, reset));
  reset();
}

// Pasang layout dan cek hak akses halaman. Panggil SEBELUM memasang event pada elemen halaman.
// opt.crumb: teks breadcrumb kecil di kiri judul header
function initLayout(title, allowedRoles, opt = {}) {
  const user = Session.user;
  if (!Session.token || !user) { location.href = "index.html"; return null; }
  if (allowedRoles && !allowedRoles.includes(user.role)) { location.href = "dashboard.html"; return null; }
  const file = location.pathname.split("/").pop() || "dashboard.html";
  const page = PARENT[file] || file;
  const content = document.body.innerHTML;
  document.body.innerHTML = `
  <div class="layout">
    <aside class="sidebar">
      <div class="brand"><div class="logo">DF</div><div class="lbl"><b>DistriFlow</b><small>Distribusi &amp; POS Bandung</small></div></div>
      <nav class="nav">${MENU.filter((m) => m.roles.includes(user.role))
        .map((m) => `<a href="${m.href}" class="${m.href === page ? "active" : ""}" title="${m.label}">${icon(m.icon)}<span class="lbl">${m.label}</span></a>`).join("")}</nav>
      <div class="logout"><a id="logoutBtn" title="Keluar">${icon("logout")}<span class="lbl">Keluar</span></a></div>
    </aside>
    <div class="main">
      <header class="topbar">
        <div class="left">${opt.crumb ? `<div class="crumb">${opt.crumb}</div>` : ""}<h1>${esc(title)}</h1></div>
        <div class="user-chip"><div class="avatar">${esc(initials(user.name))}</div>
          <div><div class="name">${esc(user.name)}<span class="role-badge">${esc(ROLE_LABEL[user.role])}</span></div>
          <a class="pw" href="password.html">Ganti Password</a></div></div>
      </header>
      <section class="content">${content}</section>
    </div>
  </div>`;
  $("#logoutBtn").onclick = () => { Session.clear(); location.href = "index.html"; };
  watchIdle();
  linkLabels();
  new MutationObserver(() => linkLabels()).observe(document.body, { childList: true, subtree: true }); // konten yang dirender belakangan
  return user;
}
