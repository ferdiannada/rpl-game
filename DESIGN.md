# DESIGN.md: Lab Logika RPL (Bengkel Robotika Taktil)

## Design Read
Reading this as: mobile-first interactive educational game and live classroom leaderboard for SMP students on personal phones and RPL teachers, in a Tactile Robotics Workbench visual language, dial ENERGY 2 / RHYTHM 2 / MOTION 2.

Dial: ENERGY 2 / RHYTHM 2 / MOTION 2

## Identity & Personality
- **Product Name:** Lab Logika RPL
- **Audience:** Siswa SMP (12-15 tahun, layar HP di ruang kelas terang tanpa proyektor) dan Guru pendamping pelatihan RPL.
- **Mood & Character:** Meja kerja bengkel robotika sekolah yang taktil, jujur, hangat, dan mudah dipahami dalam sekali lihat. Terasa seperti papan alat peraga fisik (modul mikrokontroler / buku panduan praktikum), bukan dashboard korporat atau landing page SaaS.
- **Identity Motif:** Tombol kendali fisik berbingkai tegas (`2px` solid dengan tepi tekan bawah `border-b-4` yang turun `2px` saat disentuh `:active`) dipadukan dengan label koordinat papan kerja (`A1` sampai `E5`) seperti alas potong bengkel (*cutting mat*).

## Color Palette (2 Core + 1 Accent + Verified Neutrals)

### Mode Terang (Default: Siang / Ruang Kelas Terang)
- **Canvas Background:** `#F5F2EB` (Kertas Kerja Hangat, mengurangi silau dibanding putih murni di bawah lampu kelas)
- **Workbench Surface:** `#FFFFFF` (Permukaan Papan Utama)
- **Recessed Tray:** `#EAE5DA` (Wadah Slot Antrean Perintah)
- **Structural Border:** `#756E60` (Rasio kontras `4.52:1` terhadap `#F5F2EB` dan `4.70:1` terhadap `#FFFFFF`, melampaui standar non-teks WCAG 3:1)
- **Primary Ink:** `#141B24` (`15.50:1` di atas canvas, `17.33:1` di atas putih)
- **Secondary Ink:** `#46505E` (`7.31:1` di atas canvas)

### Mode Gelap (Toggle: Lab Malam)
- **Canvas Background:** `#11161D` (Sasis Gelap)
- **Workbench Surface:** `#1A222D` (`14.67:1` dengan Primary Ink)
- **Recessed Tray:** `#232D3B` (`8.04:1` dengan Secondary Ink)
- **Structural Border:** `#6E7C8F` (`3.77:1` di atas `#1A222D`)
- **Primary Ink:** `#F3F5F8`
- **Secondary Ink:** `#B4C0D0`

### Core & Accent Colors
- **Core 1 (Technical Telemetry Blue):** `#164E87` pada mode terang (`8.49:1` dengan teks putih) / `#66B2FF` untuk aksen teks/jalur pada mode gelap (`7.15:1` di atas `#1A222D`). Digunakan untuk sasis robot, garis jejak langkah, dan status langkah aktif.
- **Core 2 (Verified Signal Green):** `#146C43` solid dengan teks putih (`6.45:1`), atau `#0F5132` di atas `#E6F7ED` (`8.42:1`) / `#4ADE80` di atas `#1A222D` (`9.20:1`). Digunakan untuk validasi level selesai, kunci terbuka, dan indikator room `OPEN`.
- **Deliberate Accent (Safety Signal Orange):** `#C2410C` dengan teks putih (`5.18:1` lulus teks normal WCAG AA). Digunakan hanya pada satu titik fokus utama per layar: tombol aksi utama (`Mulai Bermain`, `Jalankan Program`, `Buat Room`) serta suar Gerbang Target.
- **Semantic Fault Alert:** `#991B1B` di atas `#FEE2E2` (`6.80:1`) pada mode terang / `#FCA5A5` di atas `#1A222D` (`8.44:1`) pada mode gelap, selalu dipasangkan dengan ikon silang/peringatan dan penjelasan teks spesifik (tidak pernah mengandalkan warna saja).

## Typography
- **Body & Headings:** `'Plus Jakarta Sans', Roboto, 'Segoe UI', system-ui, sans-serif` (dipilih karena keterbacaan tinggi untuk bahasa Indonesia di layar HP kecil dan fallback instan ke font sistem Android tanpa memblokir render saat sinyal seluler lambat).
- **Technical Telemetry & Room Code:** `'IBM Plex Mono', ui-monospace, monospace` (digunakan khusus untuk kode room 5 karakter, koordinat petak `A1-E5`, durasi milidetik, dan kata kunci blok `JIKA/MAKA` agar karakter tidak pernah tertukar).
- **Fluid Scale:** Ukuran teks responsif menggunakan `clamp()` tanpa pemotongan `overflow: hidden` agar aman diperbesar hingga 200%.

## Layout, Spacing & Component Rules (One-Line Reasons)
- **Why this color palette:** Kertas hangat dan tinta arang pekat menjaga keterbacaan tinggi di bawah cahaya kelas terang, sedangkan aksen oranye keselamatan memusatkan perhatian ke satu tombol aksi utama.
- **Why this layout:** Satu fokus utama per layar (form masuk di beranda, papan simulasi + panel kendali jempol di arena bermain, papan peringkat langsung di layar hasil) tanpa seksi template yang tidak dibutuhkan siswa.
- **Why this typography:** Plus Jakarta Sans memberi suara ramah bagi siswa SMP, sementara IBM Plex Mono memisahkan kode room dan logika program dari teks biasa secara fungsional.
- **Why this spacing:** Skala ruang padat dan proporsional untuk layar HP (`12px-20px` di mobile, meluas ke `24px-32px` di layar lebar) sehingga papan 5x5 dan tombol perintah muat tanpa memaksa siswa bolak-balik menggulir jauh.
- **Why tactile beveled controls & radius hierarchy:** Kontainer papan memakai sudut tegas (`12px`), kartu modul `10px`, dan tombol perintah memakai tepi tekan fisik `8px` (`min-height: 48px`, melampaui batas sentuh 44px) agar terasa berbeda jelas dari input teks (`6px`).
- **Why custom SVG articulated models & motion (MOTION 2):** Animasi hanya bergerak saat dipicu aksi siswa (langkah robot per perintah, sorot lampu arah hadap, pantulan tabrakan, gerbang kunci terbuka, aliran paket data uji pada blok bug) untuk menjelaskan sebab-akibat algoritma tanpa animasi berulang tanpa henti.
