// Pemeriksaan tipe data input dari API (client bisa mengirim JSON apa saja, bukan hanya dari form)
// toNum: hanya menerima angka atau teks angka; boolean/objek/array/null -> NaN agar ditolak validasi
const toNum = (v) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);
// isText: teks biasa (bukan objek, array, boolean, atau null)
const isText = (v) => typeof v === "string";
// Field data master hanya boleh berupa teks atau angka
const isScalar = (v) => typeof v === "string" || (typeof v === "number" && Number.isFinite(v));

module.exports = { toNum, isText, isScalar };
