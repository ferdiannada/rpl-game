# Lab Logika RPL (Web Mini-Game Problem Solving SMP)

Aplikasi web permainan edukasi pemecahan masalah berbasis *room* dan *live leaderboard* untuk kegiatan pelatihan singkat jurusan Rekayasa Perangkat Lunak (RPL) di tingkat SMP.

## Fitur Utama
- **Dua Modul Permainan (masing-masing 5 Level):**
  1. **Arahkan si Robot (`robot_path`):** Papan 5x5 dengan rig robot vektor artikulasi, indikator sorot lampu arah hadap, jejak lintasan (*telemetry trail*), gerbang kunci mekanis, dan batas kapasitas memori perintah.
  2. **Detektif Bug: Kantin Error (`bug_hunter`):** 5 kasus salah logika algoritma kasir dan antrean kantin sekolah dengan animasi penelusuran paket data melalui blok `JIKA / MAKA / SELAIN ITU`.
- **Tutorial & Lobi Mulai Serentak:** Siswa mempelajari contoh animasi dan mencoba papan latihan 3x3 terlebih dahulu tanpa tekanan waktu, lalu Guru menekan **Mulai Permainan Serentak** agar seluruh kelas memulai hitungan mundur bersama-sama.
- **Verifikasi Solusi & Skor Server-Side:** Backend Go Fiber mensimulasikan ulang jawaban level di server, merekonsiliasi waktu terhadap `NOW() - started_at`, dan menyimpan skor parsial otomatis ketika waktu hitung mundur habis.
- **Tahan Refresh & Fluktuasi Sinyal Seluler:** Progres level, susunan perintah, dan pengiriman skor akhir disimpan di `localStorage` dengan sinkronisasi ulang dari server.
- **Panel Kendali Guru (`/admin`):** Autentikasi PIN (`X-Admin-Key`), kode room 5 karakter bebas huruf rancu, generator QR Code SVG lokal, pengatur durasi hitung mundur (`3/5/7/10` menit atau kustom), kontrol `OPEN` / `LOCKED` / `CLOSED`, hapus room, serta moderasi hapus (*kick*) peserta.

---

## Deploy ke Server (Docker Compose, Disarankan)

Seluruh stack (**PostgreSQL 16 + auto-migrasi skema + Backend Go Fiber + Static Build React**) sudah dibungkus dalam [Dockerfile](Dockerfile) dan [docker-compose.yml](docker-compose.yml).

### 1. Clone repository di server
```bash
git clone https://github.com/ferdiannada/rpl-game.git
cd rpl-game
```

### 2. Buat file `.env` produksi
Salin template dan **wajib ubah** `POSTGRES_PASSWORD` serta `ADMIN_KEY`:
```bash
cp .env.example .env
nano .env
```
Contoh variabel penting di `.env`:
```env
APP_PORT=3000
POSTGRES_USER=rpl_user
POSTGRES_PASSWORD=GantiDenganPasswordKuat123!
POSTGRES_DB=rpl_game_db
ADMIN_KEY=GantiPinRahasiaGuru2026
TRUST_PROXY=true
ALLOWED_ORIGINS=https://domain-anda.com
```

### 3. Build & jalankan kontainer
```bash
docker compose up -d --build
```
Saat kontainer menyala:
- PostgreSQL 16 otomatis diinisialisasi beserta volume persisten `rpl_pgdata`.
- Server Go otomatis menjalankan migrasi tabel `rooms`, `participants`, dan seluruh index (lihat referensi skema di [backend/migrations/001_init.sql](backend/migrations/001_init.sql)).
- Healthcheck tersedia di `GET /api/health` (`{"status":"ok","database":"connected"}`).

### 4. Pasang Reverse Proxy HTTPS (Caddy / Nginx)
Disarankan memakai HTTPS agar tautan QR Code dan fitur salin tautan berjalan mulus di HP siswa:
- Contoh konfigurasi Caddy: [deploy/Caddyfile.example](deploy/Caddyfile.example)
- Contoh konfigurasi Nginx: [deploy/nginx.conf.example](deploy/nginx.conf.example)

### Perintah Operasional Server
- **Cek status & log:** `docker compose ps` dan `docker compose logs -f app`
- **Update setelah `git pull`:** `docker compose up -d --build`
- **Backup database PostgreSQL:**
  ```bash
  docker compose exec -T postgres pg_dump -U rpl_user rpl_game_db > backup_rpl_$(date +%Y%m%d_%H%M).sql
  ```

---

## Menjalankan Secara Lokal (Pengembangan)

1. **Nyalakan database PostgreSQL saja:**
   ```bash
   cp .env.example .env
   docker compose up -d postgres
   ```

2. **Build Frontend (Mode Satu Server Produksi):**
   ```bash
   npm --prefix frontend install
   npm --prefix frontend run build
   ```

3. **Jalankan Backend Go Fiber (port `:3000`):**
   ```bash
   cd backend
   go run ./cmd/server
   ```
   Buka `http://localhost:3000` untuk Siswa dan `http://localhost:3000/admin` untuk Panel Guru.

### Pengembangan Terpisah (Hot Reload)
- Terminal 1 (Backend di `:3000`): `cd backend && go run ./cmd/server`
- Terminal 2 (Vite Dev Server di `:5173` dengan proxy `/api`): `cd frontend && npm run dev`
