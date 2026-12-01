// Alamat back-end (komunikasi lewat protokol HTTP).
// - Development lokal (file:// atau server statis di port mana pun): back-end di http://<host>:3000
// - Di EC2 lewat Nginx (port 80/443, tanpa nomor port di URL): cukup "/api" (satu origin, reverse proxy)
const API_BASE = window.location.protocol === "file:"
  ? "http://localhost:3000/api"
  : window.location.port ? `http://${window.location.hostname}:3000/api` : "/api";
