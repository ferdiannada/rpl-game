# Plan: Web Mini-Game Problem Solving (Pelatihan RPL)

Dokumen rencana pengembangan aplikasi web *mini-game* interaktif berbasis sistem *room* dan *live leaderboard* untuk kegiatan pelatihan singkat jurusan RPL di kelas SMP (Target rilis: **Jumat, 4 Desember 2026**).

---

## Ringkasan Perbaikan Plan (Audit Bug, Celah Keamanan, & Upgrade Animasi)

Hasil audit pada dokumen rencana awal menemukan 8 celah teknis/keamanan dan 1 area peningkatan besar pada model animasi yang telah diperbaiki di revisi ini:

1. **Verifikasi Solusi di Server (Menutup Celah Manipulasi Skor Instan):** Plan awal menerima angka `score` mentah dari klien pada `/finish`. Kini klien wajib mengirimkan rekaman solusi tiap level (`commands` atau pilihan jawaban), dan backend Go mensimulasikan ulang grid 5x5 di server untuk memvalidasi kebenaran solusi, batas perintah (`max_steps`), serta menghitung ulang skor akhir di server.
2. **Validasi Waktu Server vs Klien & Persistensi Penalti Refresh:** Plan awal belum menyimpan `currentLevelAttempts` di `localStorage` (sehingga *refresh* menghapus penalti salah) dan membiarkan bonus kecepatan dihitung murni dari `levelStartTime` klien. Kini jumlah salah dan antrean perintah disimpan per level, serta server memvalidasi total waktu klaim klien terhadap `NOW() - created_at` agar timer tidak bisa dimanipulasi lewat DevTools.
3. **Token Sesi Peserta (`X-Participant-Token`):** Menutup celah IDOR pada `POST /api/participants/:id/finish` agar peserta lain tidak bisa menembak endpoint penyelesaian milik ID peserta lain, serta menghapus eksposur UUID mentah peserta lain di endpoint publik `/leaderboard`.
4. **Cegah Daftar Ulang via Incognito & Duplikasi Nama:** Menambahkan `normalized_name` dan constraint `UNIQUE (room_id, normalized_name)` di PostgreSQL agar siswa yang sudah selesai tidak bisa mengulang dengan nama sama lewat tab *Incognito*.
5. **Endpoint Admin untuk Daftar Seluruh Peserta:** Pada plan awal, Admin hanya melihat `top_10` peserta yang sudah selesai sehingga tidak bisa men-*kick* peserta bernama tidak pantas di peringkat 11 ke bawah atau yang belum menyelesaikan game. Kini tersedia `GET /api/admin/rooms/:code/participants` untuk memantau seluruh peserta (`PLAYING` & `FINISHED`).
6. **Penyesuaian Rate Limiter untuk Wi-Fi Sekolah / Hotspot / CGNAT:** *Rate limiter* ketat per IP pada `/join` berisiko memblokir 30+ siswa satu kelas yang berbagi 1 IP publik (Wi-Fi sekolah, *tethering* guru, atau CGNAT operator seluler). Batas `/join` disesuaikan menjadi 60 req/menit per IP dipadukan dengan batas kapasitas peserta per room (`max 60`) dan *rate limiter* ketat khusus percobaan gagal `X-Admin-Key` (`constant-time compare`).
7. **Aturan Mekanika Robot Deterministik & Anti-Spam Perintah:** Memperjelas bahwa `Belok Kiri` / `Belok Kanan` berputar 90 derajat di tempat, robot wajib berhenti tepat di petak Target pada akhir antrean perintah (mencegah eksploitasi spam tombol `Maju`), dan Level 3 & 5 memiliki batas kapasitas slot memori (`max_steps`).
8. **Antrean Retry Saat Sinyal Putus & Status Room `LOCKED`:** Menyimpan payload penyelesaian yang tertunda (`pendingFinish`) di `localStorage` dengan tombol kirim ulang jika sinyal seluler putus sesaat, serta menambahkan status `LOCKED` (kunci peserta baru tanpa menolak siswa yang sedang menyelesaikan level terakhir) di samping `OPEN` dan `CLOSED`.
9. **Upgrade Model Animasi Interaktif:** Mengganti perpindahan petak instan berbasis ikon statis menjadi **Rig Robot Vektor SVG Artikulasi** dengan rotasi sudut kumulatif mulus, kerucut lampu indikator arah hadap, jejak lintasan (*breadcrumb trail*), sorotan eksekusi baris perintah (*step-by-step debugger*), animasi tumbukan terarah, serta pembukaan gerbang mekanis.

---

## 1. Tujuan & Batasan (Scope)

* **Target Pengguna:** Siswa SMP (mengakses lewat HP pribadi) dan Guru/Admin (memantau lewat HP atau laptop).
* **Kondisi Lapangan:** Tanpa proyektor atau komputer kelas, koneksi seluler fluktuatif (atau berbagi *hotspot*/Wi-Fi satu IP), durasi main 5-10 menit per kelas.
* **Prinsip Desain:** *Mobile-first*, *tap-friendly* (ukuran target sentuh minimal 44x44 px, minim mengetik), ringan, tahan *refresh* maupun putus sinyal sesaat, aksesibel (kontras WCAG AA & tidak bergantung warna semata), dan cepat di-deploy dalam satu binary.

## 2. Tech Stack

* **Frontend:** React + TypeScript + Vite + Tailwind CSS
* **Animasi & Grafik Game:** Custom Articulated SVG + CSS/Web Animations API (*state-driven choreography*, mendukung `prefers-reduced-motion` dan mode kecepatan `1x` / `2x`)
* **Backend:** Golang (Go Fiber) + `pgx/v5` (sekaligus melayani *static build* SPA di mode produksi agar bebas masalah CORS dan mudah di-deploy)
* **Database:** PostgreSQL 16 (migrasi SQL otomatis saat startup server)
* **Sinkronisasi Leaderboard:** HTTP Polling setiap 5 detik dengan penanganan status *loading*, *empty*, dan *offline/error* yang jelas (menghentikan polling otomatis saat tab tidak aktif via `visibilitychange` untuk menghemat kuota dan baterai HP siswa).

## 3. Alur Pengguna (User Flow)

### A. Admin (Guru)

1. Masuk ke halaman `/admin` dan memasukkan **Admin PIN/Key**. Sistem memverifikasi PIN ke `GET /api/admin/verify` sebelum menyimpannya di `sessionStorage` (tidak pernah di-*hardcode* di *bundle* frontend).
2. Klik **Buat Room**: pilih `game_type`, isi `class_name` (contoh: `SMPN 1 - 9A`), tentukan **Durasi Waktu Hitung Mundur Siswa** (`time_limit_sec`, preset `3/5/7/10 Menit` atau input kustom 1-60 menit), dan pilih aturan mulai (**Mulai Serentak oleh Guru** atau **Mulai Mandiri per Siswa**).
5. Saat seluruh siswa sudah masuk dan mencoba papan latihan tutorial di lobi, Admin menekan **Mulai Permainan Serentak** (`POST /api/admin/rooms/:code/start`) agar waktu hitung mundur semua peserta berjalan bersamaan dari detik yang sama.
3. Sistem membuat kode room unik 5 karakter dari alfabet tanpa karakter rancu (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`, tanpa `0/O/1/I/L`), misalnya `RPL4K`.
4. Admin membagikan kode atau QR Code (`https://domain.com/?room=RPL4K`) ke siswa.
5. Admin memantau **Live Leaderboard** (Top 10 + ringkasan jumlah peserta bergabung vs selesai) serta tab **Semua Peserta** dan dapat:
   * Mengubah status room:
     * `OPEN`: Siswa baru bisa masuk dan siswa aktif bisa mengirim skor.
     * `LOCKED`: Pendaftaran siswa baru ditutup, tetapi siswa yang sudah di dalam room masih bisa menyelesaikan dan mengirim skor.
     * `CLOSED`: Waktu habis sepenuhnya; pendaftaran dan pengumpulan skor baru ditutup.
   * Menghapus (*kick*) peserta mana pun (termasuk yang belum selesai atau di luar Top 10) jika ada nama tidak pantas atau salah input nama.
   * Menghapus (*delete*) room yang sudah tidak terpakai secara permanen beserta seluruh data pesertanya (`ON DELETE CASCADE`) dengan konfirmasi keamanan dua langkah.

### B. Siswa

1. Membuka halaman utama `/` (jika lewat QR Code `?room=KODE`, kolom kode otomatis terisi).
2. Mengisi **Kode Room** dan **Nama Panggilan + Nomor Absen** (contoh: `Raka - 14`), lalu klik **Lanjut ke Panduan Singkat**.
2a. Mempelajari **Tutorial & Demo Latihan 3x3 Interaktif** (waktu hitung mundur belum berjalan selama siswa mencoba tombol latihan), lalu menekan **Mengerti! Mulai Permainan** untuk mengaktifkan waktu hitung mundur resmi di server (`started_at`).
3. Menyelesaikan 5 level secara berurutan sebelum waktu hitung mundur habis (jika waktu mencapai `00:00` di tengah permainan, seluruh level yang sudah berhasil diselesaikan dikirim otomatis ke server).
4. Setelah level ke-5 selesai, rekaman solusi dikirim ke server:
   * Jika jaringan lancar dan room `OPEN`/`LOCKED`, siswa langsung melihat **Rincian Skor Akhir**, **Peringkat Pribadi** (meskipun di luar Top 10), dan **Top 10 Kelas**.
   * Jika sinyal seluler putus saat mengirim, solusi tersimpan aman di `localStorage` dan layar menampilkan tombol **Kirim Ulang Skor** (beserta *auto-retry* saat koneksi pulih) tanpa perlu mengulang level.
   * Jika room sudah berstatus `CLOSED` saat siswa mencoba submit, tampilkan pesan **"Waktu Habis"** dan arahkan ke halaman Leaderboard.

## 4. Konsep Game & Model Animasi

Fokus selesaikan **Game 1 (`robot_path`)** hingga benar-benar matang untuk hari Jumat, dengan arsitektur *engine* modular agar **Game 2 (`bug_hunter`)** dapat langsung diaktifkan dari kode yang sama.

### Game 1 (Prioritas): **Arahkan si Robot** (`robot_path`)

* **Aturan Mekanika Deterministik (Identik di Frontend & Backend):**
  * Papan berupa Grid `5x5` berisi titik Start (beserta arah hadap awal `N/E/S/W`), Rintangan (Dinding/Blok), objek opsional Kunci Akses, dan Gerbang Target.
  * Tiga perintah dasar:
    * `Maju` (`F`): Berpindah 1 petak sesuai arah hadap robot saat ini.
    * `Belok Kiri` (`L`): Memutar arah hadap robot 90 derajat berlawanan jarum jam **di tempat** (tanpa berpindah petak).
    * `Belok Kanan` (`R`): Memutar arah hadap robot 90 derajat searah jarum jam **di tempat** (tanpa berpindah petak).
  * **Syarat Menang Level:** Robot mengeksekusi seluruh antrean perintah tanpa menabrak batas grid/rintangan, mengambil seluruh Kunci Akses (jika ada di level tersebut), dan **berhenti tepat di petak Gerbang Target** saat antrean perintah habis (mencegah siswa menang karena asal menekan `Maju` berulang kali).
  * **Interaksi Antrean Perintah (Tap-Friendly):** Siswa dapat mengetuk tombol perintah untuk menambah ke akhir antrean, mengetuk chip langkah tertentu di antrean untuk menghapus langkah tersebut secara spesifik, menekan **Hapus Terakhir**, atau ** Kosongkan Antrean**.

* **Struktur 5 Level (`robot_path`):**
  * **Level 1 (Kalibrasi Kemudi):** Jalur bentuk L (1 belokan), kapasitas memori longgar (`max_steps: 6`), memperkenalkan perbedaan berputar di tempat vs maju.
  * **Level 2 (Lorong Zig-Zag):** Menghindari 4 blok rintangan dengan kombinasi belok kiri dan kanan (`max_steps: 9`).
  * **Level 3 (Efisiensi Memori / Rute Terpendek):** Tersedia dua jalur menuju target (jalur memutar 9 langkah vs jalur efisien 6 langkah) dengan **kapasitas memori dibatasi `max_steps: 6`**, sehingga siswa wajib menemukan rute terpendek.
  * **Level 4 (Otorisasi Kunci Akses):** Gerbang Target terkunci segel mekanis; robot wajib melewati petak **Kunci Akses** lebih dulu sebelum berhenti di Gerbang Target (`max_steps: 10`).
  * **Level 5 (Ujian Labirin Presisi):** Rute multi-belokan dengan Kunci Akses, rintangan mengecoh, dan batas memori ketat tepat sesuai langkah optimal + 1 (`max_steps: 11`).

* **Model Animasi & Umpan Balik Visual (`robot_path`):**
  1. **Rig Robot SVG Artikulasi:**
     * Sasis robot vektor 2.5D tampak atas dilengkapi **kerucut sorot lampu depan (*visor beam*)** yang menjorok tipis ke petak di hadapannya sehingga siswa langsung tahu ke mana arah "Maju", "Kiri", dan "Kanan" bahkan saat robot menghadap ke bawah layar.
     * Roda rantai kiri-kanan beranimasi maju saat berjalan dan berputar silang saat membelok di tempat.
     * Layar wajah/visor menampilkan simbol status non-warna (`▪ ▪` siap, `▸ ▸` mengeksekusi, `× ×` tabrakan/gagal, `^ ^` sampai di target) untuk aksesibilitas.
  2. **Interpolasi Posisi & Sudut Kumulatif Mulus:**
     * Posisi `(x, y)` dianimasikan menggunakan `transform: translate3d(...)` di lapisan *compositor* GPU (60fps di HP kelas entri).
     * Sudut rotasi disimpan secara kumulatif (`headingDeg += 90` atau `-= 90`), bukan di-modulo `0..270`, sehingga perubahan dari `270deg` ke `360deg` tidak pernah berputar balik 270 derajat ke arah yang salah.
  3. **Jejak Lintasan (*Telemetry Trail*) & Sorotan Debugger Sinkron:**
     * Selama simulasi berjalan (`260ms`/langkah pada `1x`, `130ms`/langkah pada `2x`), garis jejak putus-putus dan nomor titik langkah tertinggal di petak yang sudah dilalui.
     * Chip perintah yang sedang dieksekusi menyala sinkron satu per satu. Jika terjadi kegagalan pada langkah ke-`k` (menabrak dinding, keluar papan, berhenti bukan di target, atau gerbang masih terkunci), chip ke-`k` ditandai jelas beserta pesan sebab spesifik (misal: *"Langkah #4: Robot menabrak dinding di koordinat B3"*).
  4. **Animasi Tumbukan & Objek Dunia:**
     * Saat menabrak dinding/rintangan, robot bergerak maju 28% ke arah penghalang lalu memantul kembali (*spring recoil*) disertai efek percikan vektor di tepi petak tumbukan.
     * Saat melewati Kunci Akses (Level 4), kartu akses terangkat dengan transisi skala dan daun pintu mekanis pada Gerbang Target bergeser terbuka.
     * Saat menyelesaikan level, kartu ringkasan menampilkan animasi hitung naik (*score breakdown*) untuk Poin Dasar, Bonus Kecepatan, dan Penalti Salah.
  5. **Aksesibilitas Gerak:** Menghormati `prefers-reduced-motion: reduce` (mengganti pantulan/partikel menjadi transisi posisi tenang tanpa kilatan).

### Game 2 (Opsional): **Detektif Bug: Kantin Error** (`bug_hunter`)

* **Mekanisme:** Menampilkan 5 kasus bug logika sehari-hari di kantin sekolah dalam bentuk susunan blok algoritma bahasa Indonesia (`JIKA ... MAKA ... SELAIN ITU ...`). Siswa mengetuk blok yang mengandung bug dan memilih blok perbaikan yang tepat.
* **Model Animasi Alur Data:** Saat siswa menekan **Uji Kasus**, paket data uji (misal: `Saldo = Rp8.000, Harga Es Teh = Rp5.000`) mengalir turun melewati tiap blok percabangan, memantul pada blok logika yang salah dan memperlihatkan output error aktual vs output yang seharusnya.

## 5. Formula Skor & Tie-Breaker (Dihitung di Server)

Menggabungkan **Akurasi + Kecepatan** untuk meminimalkan skor seri.

Perhitungan per level:
$$\text{Skor Level} = \max\Big(50,\; 100 + \max(0,\; 100 - t_{\text{detik}}) - (10 \times \text{salah})\Big)$$

* **Poin Selesai Level:** `100` poin per level yang terbukti valid solusinya di server.
* **Bonus Kecepatan:** Maksimal `100` poin per level, berkurang `1` poin tiap 1 detik pengerjaan level (minimum `0`).
* **Validasi Anti-Manipulasi Waktu:** Server memeriksa $\sum t_{\text{detik}}$ dari seluruh 5 level terhadap durasi nyata server $\lfloor \text{duration\_ms} / 1000 \rfloor$. Jika total klaim waktu klien lebih cepat daripada waktu nyata server (dikurangi toleransi jaringan `3` detik), waktu tiap level disesuaikan proporsional ke durasi nyata server sebelum menghitung bonus kecepatan.
* **Penalti Salah (`Jalankan` gagal):** `-10` poin per percobaan gagal.
* **Batas Bawah & Atas:** Minimal `50` poin dan maksimal `200` poin per level yang valid selesai. Untuk penamatan penuh 5 level, rentang skor sah adalah `250` sampai `1000`.

**Urutan Peringkat (Leaderboard Deterministik):**
1. `score` tertinggi (`DESC`)
2. `duration_ms` tercepat (`ASC`)
3. `finished_at` paling awal (`ASC`)
4. `id` (`ASC`, pemutus seri terakhir agar urutan selalu 100% konsisten antara `top_10` dan `my_rank`)

## 6. Skema Database (PostgreSQL)

```sql
CREATE TABLE IF NOT EXISTS rooms (
    id SERIAL PRIMARY KEY,
    code VARCHAR(10) UNIQUE NOT NULL,
    game_type VARCHAR(50) NOT NULL CHECK (game_type IN ('robot_path', 'bug_hunter')),
    class_name VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'LOCKED', 'CLOSED')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id INT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    name VARCHAR(30) NOT NULL,
    normalized_name VARCHAR(30) NOT NULL,
    session_token VARCHAR(64) NOT NULL,
    score INT NOT NULL DEFAULT 0 CHECK (score >= 0 AND score <= 1000),
    completed_levels INT NOT NULL DEFAULT 0 CHECK (completed_levels >= 0 AND completed_levels <= 5),
    total_attempts INT NOT NULL DEFAULT 0 CHECK (total_attempts >= 0),
    duration_ms BIGINT NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    solutions_json JSONB,
    finished_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_participants_room_norm_name UNIQUE (room_id, normalized_name)
);

-- Partial index khusus peserta yang sudah selesai agar query leaderboard dan my_rank cepat
CREATE INDEX IF NOT EXISTS idx_participants_room_leaderboard
ON participants (room_id, score DESC, duration_ms ASC, finished_at ASC, id ASC)
WHERE finished_at IS NOT NULL;

-- Index untuk daftar seluruh peserta di panel Admin
CREATE INDEX IF NOT EXISTS idx_participants_room_created
ON participants (room_id, created_at DESC);
```

## 7. Kontrak API (Go Fiber)

### Public / Siswa

| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/rooms/:code` | Cek info dasar room (`class_name`, `game_type`, `status`) saat halaman `/?room=KODE` dibuka sebelum siswa mengisi nama. |
| `POST` | `/api/rooms/:code/join` | Validasi kode, status `OPEN`, batas kapasitas room (`<= 60`), dan keunikan `normalized_name`. Mengembalikan `participant_id`, `participant_token`, `game_type`, `class_name`, `time_limit_sec`, dan waktu server (status awal `TUTORIAL`, waktu belum dihitung). |
| `POST` | `/api/participants/:id/start` | Wajib header `X-Participant-Token`. Mencatat `started_at = COALESCE(started_at, NOW())` secara idempoten setelah siswa selesai membaca tutorial dan mengembalikan `remaining_ms` resmi dari server (tahan manipulasi *refresh*). |
| `POST` | `/api/participants/:id/finish` | Wajib header `X-Participant-Token`. Menerima array solusi level (`commands`/`answer`, `failed_attempts`, `duration_ms`) dan flag opsional `timed_out`. Server menghitung durasi dari `NOW() - started_at`, mendukung penyimpanan level parsial jika waktu hitung mundur habis, serta memvalidasi solusi secara atomik. |
| `GET` | `/api/rooms/:code/leaderboard` | Opsional query `?participant_id=<uuid>` (atau header `X-Participant-Token`). Mengembalikan `room_status`, `class_name`, `game_type`, `top_10` (tanpa mengekspos token/UUID peserta lain), `joined_count`, `finished_count`, serta `my_entry` (`rank`, `score`, `duration_ms`, `finished`) jika identitas peserta disertakan. |

### Admin (Header: `X-Admin-Key`)

| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/admin/verify` | Memvalidasi kecocokan `X-Admin-Key` (menggunakan `subtle.ConstantTimeCompare`) saat Guru login di `/admin`. |
| `GET` | `/api/admin/rooms` | Daftar semua room beserta `joined_count` dan `finished_count`. |
| `POST` | `/api/admin/rooms` | Buat room baru (`game_type`, `class_name`) dan generate `code` unik 5 karakter dengan *retry* jika terjadi kolisi. |
| `GET` | `/api/admin/rooms/:code/participants` | Daftar lengkap seluruh peserta di room tersebut (baik `PLAYING` maupun `FINISHED`) agar Admin bisa memantau progres kelas dan men-*kick* peserta mana pun. |
| `POST` | `/api/admin/rooms/:code/start` | Mulai permainan secara serentak untuk seluruh peserta di lobi (`rooms.game_started_at = NOW()`, opsi `lock_join` untuk langsung mengunci room ke `LOCKED`). |
| `PATCH` | `/api/admin/rooms/:code/status` | Ubah status room (`OPEN`, `LOCKED`, atau `CLOSED`). |
| `PATCH` | `/api/admin/rooms/:code/timer` | Ubah batas waktu hitung mundur room (`time_limit_sec`, 60-3600 detik). |
| `DELETE` | `/api/admin/rooms/:code` | Hapus room yang sudah tidak terpakai beserta seluruh pesertanya (`ON DELETE CASCADE`). |
| `DELETE` | `/api/admin/participants/:id` | Hapus (*kick*) peserta dari room dan leaderboard. |

## 8. Keamanan & Antisipasi Kendala Lapangan

* **Anti-Cheat Server-Side:**
  * Simulator `robot_path` (dan validator `bug_hunter`) berjalan di backend Go; klaim selesai tanpa solusi perintah yang valid ditolak (`422 Unprocessable Entity`).
  * `duration_ms` dan skor akhir dihitung di backend, dilengkapi rekonsiliasi waktu per level terhadap `NOW() - created_at`.
  * Pembaruan penyelesaian bersifat atomik (`UPDATE participants ... WHERE id = $1 AND finished_at IS NULL`) untuk mencegah *race condition* submit ganda.
* **Rate Limiter Ramah Jaringan Sekolah:**
  * Endpoint `/join`: maksimal `60` request/menit per IP + batas `60` peserta per room agar aman untuk Wi-Fi kelas / CGNAT operator seluler namun tetap tahan spam bot.
  * Autentikasi Admin gagal (`401` pada `/api/admin/*`): maksimal `5` percobaan gagal/menit per IP untuk mencegah *brute-force* PIN oleh siswa.
* **Anti-Refresh & Tahan Sinyal Putus:**
  * Simpan `{ roomCode, participantId, participantToken, name, gameType, currentLevel, currentLevelAttempts, commandQueue, completedSubmissions, levelStartedAt, pendingFinish }` di `localStorage`.
  * Jika halaman ter-*refresh* atau browser tertutup tidak sengaja, siswa otomatis kembali ke level, jumlah percobaan, dan susunan perintah terakhirnya.
  * Jika submit akhir gagal karena sinyal hilang, payload tersimpan di `pendingFinish` dan dapat dikirim ulang begitu sinyal kembali.
* **Validasi Nama:** Trim dan rapikan spasi beruntun, panjang 2-30 karakter, hanya huruf/angka/spasi/tanda hubung/titik/apostrof umum, serta unik per room (`normalized_name`).

## 9. Jadwal Pengerjaan (Timeline)

### Tahap 1: Backend, Simulator Server, & Database
* [x] Setup proyek Go Fiber + `pgx/v5`, migrasi otomatis PostgreSQL, dan `docker-compose.yml` untuk database lokal.
* [x] Bangun paket simulator level (`robot_path` & opsional `bug_hunter`) di Go beserta *unit test* validasi solusi dan perhitungan skor.
* [x] Implementasi seluruh endpoint API Public & Admin, middleware autentikasi `X-Admin-Key` (*constant-time*), validasi `X-Participant-Token`, dan *rate limiter*.

### Tahap 2: Frontend, Model Animasi, & Panel Admin
* [x] Setup proyek React + TypeScript + Vite + Tailwind CSS sesuai arahan desain (`DESIGN.md`).
* [x] Bangun komponen **Rig Robot SVG Artikulasi** + engine animasi langkah demi langkah, jejak lintasan, indikator arah hadap, efek tumbukan/gerbang kunci, dan debugger antrean perintah.
* [x] Buat alur halaman Siswa: Join (`/?room=...` dengan cek status room otomatis), Arena Bermain 5 Level (tahan *refresh* & putus sinyal), dan halaman Skor Akhir + Live Leaderboard (polling 5 detik sadar visibilitas tab).
* [x] Buat halaman `/admin`: verifikasi PIN, buat room, generator QR Code lokal (tanpa ketergantungan API eksternal agar tetap jalan walau internet lambat), toggle status `OPEN`/`LOCKED`/`CLOSED`, Live Leaderboard, dan manajemen *Kick* seluruh peserta.

### Tahap 3: Integrasi, Verifikasi End-to-End, & Persiapan Kelas
* [x] Konfigurasi Go Fiber melayani *build* statis frontend (`dist/`) untuk kemudahan deploy satu layanan.
* [x] Jalankan pengujian menyeluruh (unit test backend, build frontend, uji klik seluruh kontrol interaktif, uji tampilan mobile sempit, kontras warna WCAG AA, dan navigasi keyboard).
* [x] Siapkan panduan singkat menjalankan di server/VPS untuk kegiatan hari Jumat, 4 Desember 2026.
