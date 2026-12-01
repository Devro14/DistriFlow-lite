# DistriFlow Lite

Aplikasi web sales order, pembayaran, dan piutang untuk perusahaan distributor.
Tugas Komputasi Awan & Terdistribusi – Kelompok Palembang IF-48-09, Telkom University.

- **Front-end**: HTML5, CSS3, JavaScript (tanpa framework), memanggil API memakai `fetch` lewat protokol **HTTP**
- **Back-end**: Node.js + Express (REST API, format JSON)
- **Data**: di-hardcode dalam JSON di memori (`backend/src/data.js`), **tanpa database**, sesuai ketentuan mata kuliah
- **Autentikasi**: token JWT (bisa diverifikasi oleh back-end mana pun di belakang load balancer)

## Struktur folder

```
distriflow-lite/
├── backend/
│   ├── package.json
│   └── src/
│       ├── server.js                  # entry point & daftar route
│       ├── data.js                    # data JSON hardcoded (tanpa database)
│       ├── middleware/auth.js         # cek token, sesi 30 menit, peran
│       ├── routes/
│       │   ├── auth.js                # login (kunci 5 menit setelah 5x salah), ganti password
│       │   ├── crud.js                # pembuat CRUD generik (nonaktifkan / aktifkan)
│       │   ├── masters.js             # pengguna, barang, pelanggan + validasi User Manual
│       │   ├── orders.js              # sales order, pembayaran, invoice
│       │   └── finance.js             # riwayat pembayaran, piutang, barang masuk, dashboard, laporan
│       ├── services/orderService.js   # aturan bisnis order & pembayaran
│       ├── services/smartService.js   # fitur cerdas: restock & skor risiko pelanggan
│       └── utils/security.js          # hash password & JWT (modul crypto bawaan)
├── frontend/
│   ├── index.html (login), password.html, dashboard.html,
│   │   sales-order.html, orders.html, order-detail.html, payment.html, payments.html,
│   │   receivables.html, products.html, stock-in.html, customers.html, users.html,
│   │   reports.html, invoice.html (A4 / 80 mm), receipt.html (bukti pelunasan)
│   ├── css/style.css              # token desain dari Figma (warna, font, kartu, tabel, badge)
│   ├── fonts/                     # Manrope, Hanken Grotesk, Material Symbols (lisensi OFL/Apache)
│   └── js/config.js, app.js, crud-page.js
├── scripts/
│   ├── server_info.sh                 # script bash pemantau server (soal no. 3)
│   └── setup_ec2.sh                   # instalasi otomatis di EC2 Ubuntu
├── deploy/nginx-distriflow.conf       # Nginx: file statis + reverse proxy /api
└── docs/screenshots/                  # tangkapan layar hasil uji
```

## Menjalankan di laptop (development)

```bash
# 1) Back-end
cd backend
npm install
npm start                          # API di http://localhost:3000

# 2) Front-end (terminal lain)
cd frontend
python -m http.server 8080         # buka http://localhost:8080
```

Atau buka folder `frontend` dengan **Live Server** di VS Code (port 5500).

### Akun uji

| Peran | Username | Password |
|---|---|---|
| Admin | admin | admin123 |
| Sales | sales1 | sales123 |
| Kasir | kasir1 | kasir123 |
| Petugas Gudang | gudang1 | gudang123 |

## Menjalankan di AWS EC2 (Ubuntu)

```bash
git clone https://github.com/<akun>/distriflow-lite.git
cd distriflow-lite
sudo bash scripts/setup_ec2.sh     # pasang Node.js + Nginx, jalankan service
bash scripts/server_info.sh        # cek kondisi server
```

### Mode pemasangan (sinkron dengan arsitektur soal no. 3 dan no. 5)

| Mode | Perintah | Dipakai untuk |
|---|---|---|
| Satu server (bawaan) | `sudo bash scripts/setup_ec2.sh` | Soal no. 3: satu EC2 berisi Nginx + back-end |
| Tier back-end | `sudo ROLE=backend JWT_SECRET=rahasia-sama bash scripts/setup_ec2.sh` | Soal no. 5: instance di Auto Scaling Group back-end (target ALB internal, port 3000, health check `/api/health`) |
| Tier front-end | `sudo ROLE=frontend BACKEND_URL=http://<DNS-ALB-internal> bash scripts/setup_ec2.sh` | Soal no. 5: instance di Auto Scaling Group front-end (target ALB publik, port 80) |

Semua instance back-end **wajib** memakai `JWT_SECRET` yang sama supaya token login berlaku di server mana pun.
`GET /api/health` mengembalikan nama server yang melayani, sehingga pembagian beban oleh load balancer bisa dibuktikan.
Catatan: data JSON hidup di memori tiap instance (tanpa database sesuai ketentuan), sehingga data antar-instance tidak tersinkron;
gunakan sticky session di ALB internal untuk mengurangi efeknya.

> Kalau menjalankan script muncul error seperti `$'\r': command not found` atau `set: -: invalid option`,
> file .sh tersimpan dengan format baris Windows. Perbaiki di EC2 dengan: `sed -i 's/\r$//' scripts/*.sh`
> (repo ini sudah memakai `.gitattributes` untuk mencegahnya).

Pastikan Security Group EC2 membuka port **22** (SSH, hanya dari IP sendiri) dan **80** (HTTP).

## Tampilan mengikuti Figma DistriFlow

| Layar Figma | Halaman |
|---|---|
| UI-01 Login | index.html |
| UI-02 Dashboard Admin | dashboard.html (peran lain: halaman sambutan) |
| UI-03 Ganti Password | password.html |
| UI-04 / UI-05 Daftar & Form Pengguna | users.html |
| UI-06 Sales Order Baru | sales-order.html |
| UI-07 / UI-08 Daftar & Detail Sales Order | orders.html, order-detail.html |
| UI-09 Pembayaran | payment.html (menu Pembayaran: payments.html) |
| UI-10 Cetak Invoice & Struk | invoice.html?format=a4 / 80 |
| UI-11 / UI-12 Daftar & Form Barang | products.html |
| UI-13 Barang Masuk | stock-in.html |
| UI-14 / UI-15 Daftar & Form Pelanggan | customers.html |
| UI-16 / UI-17 Daftar Piutang & Form Pelunasan | receivables.html |
| UI-18 Laporan Penjualan | reports.html |

Font dan ikon disimpan lokal di `frontend/fonts`, jadi tampilan tetap sama walau tanpa internet.
Elemen dekoratif Figma yang bukan fitur di User Manual (notifikasi, armada pengiriman, pintasan keyboard, barcode) tidak dibuat.
Aturan bisnis selalu mengikuti User Manual (misalnya order tersimpan tidak bisa diubah).

## Menu per peran (sesuai User Manual)

| Menu | Admin | Sales | Kasir | Petugas Gudang |
|---|---|---|---|---|
| Dashboard | Kartu ringkasan | Sambutan | Sambutan | Sambutan |
| Sales Order Baru | Ya | Ya | - | - |
| Daftar Sales Order | Ya | Milik sendiri | Ya | - |
| Pembayaran | - | - | Ya | - |
| Piutang | - | - | Ya | - |
| Barang | Kelola | - | - | Lihat |
| Barang Masuk | - | - | - | Ya |
| Pelanggan | Kelola | - | Lihat | - |
| Laporan | Ya | - | - | - |
| Pengguna | Ya | - | - | - |

## Endpoint API utama

| Method & path | Fungsi | Peran |
|---|---|---|
| POST /api/auth/login | Login, mendapat token (kunci 5 menit setelah 5x salah) | Semua |
| PUT /api/auth/password | Ganti password | Semua |
| GET/POST/PUT/DELETE /api/users, POST /api/users/:id/activate | CRUD pengguna | Admin |
| GET/POST/PUT/DELETE /api/products, POST /:id/activate | CRUD barang + info restock | Tulis: Admin. Baca: Admin/Gudang/Sales |
| GET/POST/PUT/DELETE /api/customers, POST /:id/activate | CRUD pelanggan + skor risiko | Tulis: Admin. Baca: Admin/Sales/Kasir |
| GET /api/products/by-code/:code?customer_id= | Harga sesuai level pelanggan | Admin/Sales |
| GET/POST /api/orders | Daftar (filter tanggal/status) & buat order Draft | Admin/Sales (Kasir lihat) |
| POST /api/orders/:id/cancel | Batalkan order (alasan wajib) | Admin |
| POST /api/orders/:id/payments | Pembayaran tunai/kredit | Kasir |
| GET /api/orders/:id/invoice | Data invoice | Admin/Kasir |
| GET /api/payments, GET /api/payments/:id | Riwayat & bukti pembayaran | Admin/Kasir |
| GET /api/receivables, POST /api/receivables/:id/pay | Piutang & pelunasan | Kasir |
| GET/POST /api/stock-in | Barang masuk (peringatan dokumen ganda) | Gudang (Admin lihat) |
| GET /api/dashboard | Omzet, order hari ini, piutang jatuh tempo, stok menipis, perlu restock | Admin |
| GET /api/reports?type=day\|product\|customer\|sales&from=&to= | Laporan penjualan | Admin |
| GET /api/health | Health check (untuk load balancer) | Publik |

## Status fitur

- [x] Login, logout, ganti password, kunci akun 5 menit, sesi berakhir setelah 30 menit tidak aktif
- [x] Menu dan hak akses sesuai peran; dashboard Admin dan halaman sambutan peran lain
- [x] CRUD Pengguna, Pelanggan, Barang dengan validasi User Manual (nonaktifkan / aktifkan)
- [x] Sales order: harga sesuai level, kode sama digabung, harga dihitung ulang saat ganti pelanggan, order tersimpan tidak bisa diedit
- [x] Pembayaran tunai/kredit (kredit tanpa uang muka, transfer tanpa kembalian, cek limit & stok tanpa perubahan setengah-setengah)
- [x] Invoice A4 / struk 80 mm, piutang + pelunasan + bukti pembayaran, pembatalan order dengan alasan
- [x] Barang masuk, laporan penjualan (per hari/barang/pelanggan/sales, ekspor PDF lewat dialog cetak)
- [x] Fitur cerdas: rekomendasi restock & label risiko pelanggan (Aman/Waspada/Berisiko)

> Data tersimpan di memori: setiap server di-restart, data kembali ke kondisi awal.
> Data contoh memakai tanggal relatif terhadap hari ini, sehingga dashboard, piutang, dan fitur cerdas selalu punya isi.
