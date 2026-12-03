export interface BugFixOption {
  id: string;
  code: string;
  simulatedOutput: string;
  failureReason?: string;
}

export interface BugLogicBlock {
  id: string;
  lineNumber: number;
  originalCode: string;
  traceNote: string;
  options: BugFixOption[];
}

export interface BugHunterLevelConfig {
  level: number;
  title: string;
  conceptTag: string;
  story: string;
  testInputBadge: string;
  expectedOutput: string;
  defaultBuggyOutput: string;
  buggyBlockId: string;
  correctFixId: string;
  blocks: BugLogicBlock[];
}

export const BUG_HUNTER_LEVELS: BugHunterLevelConfig[] = [
  {
    level: 1,
    title: 'Kembalian Uang Pas Ditolak',
    conceptTag: 'Operator Perbandingan (> vs >=)',
    story:
      'Rina membeli Bakso seharga Rp10.000 dengan uang pas Rp10.000. Anehnya, mesin kasir kantin menolak pembayaran dan menampilkan pesan "Uang Kurang".',
    testInputBadge: 'harga = 10000 | uang = 10000',
    expectedOutput: 'Transaksi Sukses (Kembalian Rp0)',
    defaultBuggyOutput: 'Ditolak: Uang Kurang',
    buggyBlockId: 'b2',
    correctFixId: 'b2_fix_gte',
    blocks: [
      {
        id: 'b1',
        lineNumber: 1,
        originalCode: 'BACA harga = 10000, uang = 10000',
        traceNote: 'Input terbaca: harga 10000, uang 10000',
        options: [
          {
            id: 'b1_alt_1',
            code: 'BACA harga = 0, uang = 10000',
            simulatedOutput: 'Harga Bakso berubah jadi gratis (Rp0)',
            failureReason: 'Mengubah harga menu membuat kasir rugi ketika pembeli lain datang.',
          },
          {
            id: 'b1_alt_2',
            code: 'BACA harga = 10000, uang = 20000',
            simulatedOutput: 'Uang pembeli dipaksa jadi Rp20.000',
            failureReason: 'Input uang tidak boleh dikarang; masalahnya ada pada syarat pengecekan.',
          },
        ],
      },
      {
        id: 'b2',
        lineNumber: 2,
        originalCode: 'JIKA uang > harga MAKA lanjut_bayar',
        traceNote: 'Cek syarat bayar pada nilai uang = 10000',
        options: [
          {
            id: 'b2_fix_gte',
            code: 'JIKA uang >= harga MAKA lanjut_bayar',
            simulatedOutput: 'Transaksi Sukses (Kembalian Rp0)',
          },
          {
            id: 'b2_wrong_lt',
            code: 'JIKA uang < harga MAKA lanjut_bayar',
            simulatedOutput: 'Pembeli uang kurang malah diloloskan',
            failureReason: 'Operator < justru meloloskan pembeli yang uangnya kurang dari harga.',
          },
          {
            id: 'b2_wrong_eq',
            code: 'JIKA uang == harga MAKA lanjut_bayar',
            simulatedOutput: 'Uang Rp20.000 malah ditolak kasir',
            failureReason: 'Operator == hanya menerima uang pas dan menolak uang pecahan lebih besar.',
          },
        ],
      },
      {
        id: 'b3',
        lineNumber: 3,
        originalCode: 'SELAIN ITU tampilkan "Uang Kurang"',
        traceNote: 'Jalur penolakan jika syarat baris 2 bernilai SALAH',
        options: [
          {
            id: 'b3_alt_1',
            code: 'SELAIN ITU lanjut_bayar',
            simulatedOutput: 'Semua pembeli kurang uang tetap lolos bayar',
            failureReason: 'Menghapus penolakan membuat pembeli tanpa uang tetap bisa jajan.',
          },
          {
            id: 'b3_alt_2',
            code: 'SELAIN ITU tampilkan "Transaksi Sukses"',
            simulatedOutput: 'Pesan sukses palsu tanpa hitung kembalian',
            failureReason: 'Hanya mengganti teks pesan tidak memperbaiki logika perbandingan di baris 2.',
          },
        ],
      },
      {
        id: 'b4',
        lineNumber: 4,
        originalCode: 'HITUNG kembalian = uang - harga',
        traceNote: 'Hitung selisih uang dan cetak struk sukses',
        options: [
          {
            id: 'b4_alt_1',
            code: 'HITUNG kembalian = uang + harga',
            simulatedOutput: 'Ditolak di baris 2 sebelum sempat hitung kembalian',
            failureReason: 'Program sudah berhenti di baris 2 karena syarat > menolak uang pas.',
          },
          {
            id: 'b4_alt_2',
            code: 'HITUNG kembalian = harga - uang',
            simulatedOutput: 'Ditolak di baris 2 sebelum sempat hitung kembalian',
            failureReason: 'Rumus kembalian semula sudah benar; cek kembali syarat JIKA di baris 2.',
          },
        ],
      },
    ],
  },
  {
    level: 2,
    title: 'Diskon Jumat Berkah Salah Hitung',
    conceptTag: 'Operator Aritmetika (+ vs -)',
    story:
      'Setiap Jumat, belanja minimal Rp15.000 mendapat potongan Rp3.000. Doni belanja Rp16.000, tetapi tagihan akhirnya malah naik menjadi Rp19.000.',
    testInputBadge: 'belanja = 16000 | diskon = 3000',
    expectedOutput: 'Total Tagihan = Rp13.000',
    defaultBuggyOutput: 'Total Tagihan = Rp19.000',
    buggyBlockId: 'b3',
    correctFixId: 'b3_fix_sub',
    blocks: [
      {
        id: 'b1',
        lineNumber: 1,
        originalCode: 'BACA belanja = 16000, diskon = 3000',
        traceNote: 'Data transaksi masuk ke kasir',
        options: [
          {
            id: 'b1_w1',
            code: 'BACA belanja = 16000, diskon = 0',
            simulatedOutput: 'Total Tagihan = Rp16.000 (Tanpa Diskon)',
            failureReason: 'Mengubah diskon menjadi 0 menghilangkan promo Jumat Berkah.',
          },
          {
            id: 'b1_w2',
            code: 'BACA belanja = 13000, diskon = 3000',
            simulatedOutput: 'Syarat minimal Rp15.000 jadi gagal terpenuhi',
            failureReason: 'Nilai belanja asli Doni adalah Rp16.000 dan tidak boleh diubah manual.',
          },
        ],
      },
      {
        id: 'b2',
        lineNumber: 2,
        originalCode: 'JIKA belanja >= 15000 MAKA beri_diskon',
        traceNote: '16000 >= 15000 bernilai BENAR, masuk blok diskon',
        options: [
          {
            id: 'b2_w1',
            code: 'JIKA belanja > 20000 MAKA beri_diskon',
            simulatedOutput: 'Total Tagihan = Rp16.000 (Diskon Batal)',
            failureReason: 'Batas promo memang Rp15.000; yang keliru adalah rumus hitung tagihannya.',
          },
          {
            id: 'b2_w2',
            code: 'JIKA belanja <= 15000 MAKA beri_diskon',
            simulatedOutput: 'Total Tagihan = Rp16.000 (Tidak Dapat Diskon)',
            failureReason: 'Syarat >= 15000 pada baris 2 sudah benar.',
          },
        ],
      },
      {
        id: 'b3',
        lineNumber: 3,
        originalCode: 'SET tagihan = belanja + diskon',
        traceNote: 'Menghitung nominal tagihan setelah diskon',
        options: [
          {
            id: 'b3_fix_sub',
            code: 'SET tagihan = belanja - diskon',
            simulatedOutput: 'Total Tagihan = Rp13.000',
          },
          {
            id: 'b3_w1',
            code: 'SET tagihan = diskon - belanja',
            simulatedOutput: 'Total Tagihan = -Rp13.000 (Minus)',
            failureReason: 'Urutan pengurangan terbalik sehingga menghasilkan angka negatif.',
          },
          {
            id: 'b3_w2',
            code: 'SET tagihan = belanja * diskon',
            simulatedOutput: 'Total Tagihan = Rp48.000.000',
            failureReason: 'Perkalian membuat tagihan membengkak jutaan rupiah.',
          },
        ],
      },
      {
        id: 'b4',
        lineNumber: 4,
        originalCode: 'TAMPILKAN struk(tagihan)',
        traceNote: 'Mencetak angka tagihan ke layar kasir',
        options: [
          {
            id: 'b4_w1',
            code: 'TAMPILKAN struk(belanja)',
            simulatedOutput: 'Total Tagihan = Rp16.000 (Diskon Tidak Terpakai)',
            failureReason: 'Menampilkan belanja awal mengabaikan variabel tagihan yang sudah dihitung.',
          },
          {
            id: 'b4_w2',
            code: 'TAMPILKAN struk(diskon)',
            simulatedOutput: 'Total Tagihan = Rp3.000',
            failureReason: 'Yang tercetak hanya nilai potongannya, bukan sisa yang harus dibayar.',
          },
        ],
      },
    ],
  },
  {
    level: 3,
    title: 'Stok Es Jeruk Minus',
    conceptTag: 'Gerbang Logika (ATAU vs DAN)',
    story:
      'Stok Es Jeruk di kantin sudah habis (0 gelas). Namun saat Budi menempelkan kartu bersaldo Rp5.000 (harga Rp4.000), pesanan tetap diproses hingga stok menjadi -1.',
    testInputBadge: 'stok = 0 | saldo = 5000 | harga = 4000',
    expectedOutput: 'Pesanan Ditolak (Stok Habis)',
    defaultBuggyOutput: 'Pesanan Diproses (Stok menjadi -1)',
    buggyBlockId: 'b2',
    correctFixId: 'b2_fix_and',
    blocks: [
      {
        id: 'b1',
        lineNumber: 1,
        originalCode: 'BACA stok = 0, saldo = 5000, harga = 4000',
        traceNote: 'Membaca data stok kantin dan saldo kartu siswa',
        options: [
          {
            id: 'b1_w1',
            code: 'BACA stok = 10, saldo = 5000, harga = 4000',
            simulatedOutput: 'Stok palsu ditulis manual padahal gelas kosong',
            failureReason: 'Menulis angka stok palsu di kode membuat pembeli membayar minuman yang tidak ada.',
          },
          {
            id: 'b1_w2',
            code: 'BACA stok = 0, saldo = 0, harga = 4000',
            simulatedOutput: 'Saldo kartu Budi terhapus jadi Rp0',
            failureReason: 'Jangan menghapus saldo siswa; perbaiki syarat penggabungan logikanya.',
          },
        ],
      },
      {
        id: 'b2',
        lineNumber: 2,
        originalCode: 'JIKA stok > 0 ATAU saldo >= harga MAKA proses_pesanan',
        traceNote: 'Evaluasi dua syarat sekaligus: ketersediaan stok dan kecukupan saldo',
        options: [
          {
            id: 'b2_w1',
            code: 'JIKA stok >= 0 ATAU saldo >= harga MAKA proses_pesanan',
            simulatedOutput: 'Pesanan tetap lolos saat stok = 0',
            failureReason: 'Baik stok >= 0 maupun operator ATAU masih meloloskan pesanan ketika stok kosong.',
          },
          {
            id: 'b2_w2',
            code: 'JIKA stok > 0 DAN saldo < harga MAKA proses_pesanan',
            simulatedOutput: 'Pembeli yang saldonya cukup malah ditolak saat stok ada',
            failureReason: 'Syarat kedua berubah menjadi saldo < harga sehingga logika pembayaran terbalik.',
          },
          {
            id: 'b2_fix_and',
            code: 'JIKA stok > 0 DAN saldo >= harga MAKA proses_pesanan',
            simulatedOutput: 'Pesanan Ditolak (Stok Habis)',
          },
        ],
      },
      {
        id: 'b3',
        lineNumber: 3,
        originalCode: 'SELAIN ITU tolak_pesanan("Stok Habis / Saldo Kurang")',
        traceNote: 'Menolak transaksi apabila syarat baris 2 tidak terpenuhi',
        options: [
          {
            id: 'b3_w1',
            code: 'SELAIN ITU proses_pesanan',
            simulatedOutput: 'Semua transaksi gagal tetap diproses paksa',
            failureReason: 'Baris 3 sudah benar; masalahnya baris 2 bernilai BENAR akibat operator ATAU.',
          },
          {
            id: 'b3_w2',
            code: 'HAPUS blok SELAIN ITU',
            simulatedOutput: 'Pesanan tetap lolos di baris 2 (Stok menjadi -1)',
            failureReason: 'Selama baris 2 memakai ATAU, saldo cukup saja sudah membuat kondisi dianggap BENAR.',
          },
        ],
      },
      {
        id: 'b4',
        lineNumber: 4,
        originalCode: 'KURANGI stok = stok - 1, saldo = saldo - harga',
        traceNote: 'Pemotongan stok dan saldo setelah pesanan disetujui',
        options: [
          {
            id: 'b4_w1',
            code: 'KURANGI stok = stok + 1, saldo = saldo - harga',
            simulatedOutput: 'Pesanan kosong tetap mendebit saldo Budi Rp4.000',
            failureReason: 'Saldo Budi tetap terpotong padahal Es Jeruk di kantin sudah habis.',
          },
          {
            id: 'b4_w2',
            code: 'KURANGI stok = 0, saldo = saldo - harga',
            simulatedOutput: 'Saldo Budi tetap terpotong tanpa mendapat minuman',
            failureReason: 'Transaksi seharusnya dicegah di baris 2 sebelum memotong saldo.',
          },
        ],
      },
    ],
  },
  {
    level: 4,
    title: 'Antrean Nomor Ganda',
    conceptTag: 'Inisialisasi & Penyimpanan State',
    story:
      'Mesin tiket antrean Mie Ayam baru saja dipakai 1 pembeli (`nomor_terakhir = 1`). Saat pembeli kedua menekan tombol, tiket yang keluar tetap `Nomor 1`, bukan `Nomor 2`.',
    testInputBadge: 'nomor_terakhir = 1 (Pembeli ke-2 klik tombol)',
    expectedOutput: 'Cetak Tiket Nomor 2',
    defaultBuggyOutput: 'Cetak Tiket Nomor 1 (Berulang terus)',
    buggyBlockId: 'b2',
    correctFixId: 'b2_fix_prev',
    blocks: [
      {
        id: 'b1',
        lineNumber: 1,
        originalCode: 'SAAT tombol_ambil_tiket DITEKAN:',
        traceNote: 'Event handler dipanggil setiap ada siswa baru menekan tombol',
        options: [
          {
            id: 'b1_w1',
            code: 'SAAT mesin_dimatikan DITEKAN:',
            simulatedOutput: 'Tombol tiket tidak merespons pembeli sama sekali',
            failureReason: 'Pemicu tombol sudah tepat; cek variabel yang di-reset di dalamnya.',
          },
          {
            id: 'b1_w2',
            code: 'ULANGI SELAMANYA tanpa tunggu tombol:',
            simulatedOutput: 'Mesin mencetak ribuan kertas tiket sendiri tanpa henti',
            failureReason: 'Loop tanpa henti akan menghabiskan kertas struk kantin.',
          },
        ],
      },
      {
        id: 'b2',
        lineNumber: 2,
        originalCode: 'SET nomor_antrean = 0',
        traceNote: 'Menyiapkan nilai awal sebelum ditambah 1',
        options: [
          {
            id: 'b2_w1',
            code: 'SET nomor_antrean = 1',
            simulatedOutput: 'Selalu mencetak Tiket Nomor 2 untuk pembeli ke-3, ke-4, dst.',
            failureReason: 'Mengisi angka tetap 1 hanya berhasil untuk pembeli ke-2, lalu macet di Nomor 2 selamanya.',
          },
          {
            id: 'b2_fix_prev',
            code: 'AMBIL nomor_antrean = nomor_terakhir',
            simulatedOutput: 'Cetak Tiket Nomor 2',
          },
          {
            id: 'b2_w2',
            code: 'SET nomor_terakhir = 0',
            simulatedOutput: 'Memori antrean ikut ter-reset menjadi 0',
            failureReason: 'Me-reset nomor_terakhir membuat mesin kehilangan jejak antrean sebelumnya.',
          },
        ],
      },
      {
        id: 'b3',
        lineNumber: 3,
        originalCode: 'SET nomor_antrean = nomor_antrean + 1',
        traceNote: 'Menambah nomor antrean sebanyak 1 untuk pembeli baru',
        options: [
          {
            id: 'b3_w1',
            code: 'SET nomor_antrean = nomor_antrean + 2',
            simulatedOutput: 'Pembeli ke-1 dan ke-2 sama-sama dapat Nomor 2 terus',
            failureReason: 'Karena baris 2 me-reset ke 0, menambah 2 tetap menghasilkan angka statis 2.',
          },
          {
            id: 'b3_w2',
            code: 'SET nomor_antrean = nomor_antrean * 2',
            simulatedOutput: '0 dikali 2 menghasilkan Tiket Nomor 0',
            failureReason: 'Penambahan + 1 sudah benar; sumber masalah ada pada reset ke 0 di baris 2.',
          },
        ],
      },
      {
        id: 'b4',
        lineNumber: 4,
        originalCode: 'CETAK(nomor_antrean) & SIMPAN nomor_terakhir = nomor_antrean',
        traceNote: 'Mencetak tiket dan menyimpan angka terbaru ke memori',
        options: [
          {
            id: 'b4_w1',
            code: 'CETAK(nomor_terakhir) tanpa simpan',
            simulatedOutput: 'Nomor tidak pernah bertambah untuk pembeli berikutnya',
            failureReason: 'Penyimpanan di baris 4 sudah benar, hanya saja nilainya tidak pernah dibaca di baris 2.',
          },
          {
            id: 'b4_w2',
            code: 'CETAK(nomor_antrean) & SIMPAN nomor_terakhir = 0',
            simulatedOutput: 'Cetak Tiket Nomor 1 terus-menerus',
            failureReason: 'Menyimpan angka 0 justru merusak catatan nomor terakhir.',
          },
        ],
      },
    ],
  },
  {
    level: 5,
    title: 'Jebakan Urutan Voucher',
    conceptTag: 'Rentang Percabangan Bertingkat (IF - ELSE IF)',
    story:
      'Aturan kantin: belanja >= Rp20.000 dapat "Gratis Roti", sedangkan belanja Rp10.000 s.d. Rp19.999 dapat "Gratis Kerupuk". Siti belanja Rp22.000, tetapi struknya hanya mendapat "Gratis Kerupuk"!',
    testInputBadge: 'belanja = 22000',
    expectedOutput: 'Bonus = "Gratis Roti"',
    defaultBuggyOutput: 'Bonus = "Gratis Kerupuk"',
    buggyBlockId: 'b2',
    correctFixId: 'b2_fix_range',
    blocks: [
      {
        id: 'b1',
        lineNumber: 1,
        originalCode: 'BACA belanja = 22000',
        traceNote: 'Total belanja Siti masuk sebesar Rp22.000',
        options: [
          {
            id: 'b1_w1',
            code: 'BACA belanja = 9000',
            simulatedOutput: 'Bonus = "Belum Dapat Bonus"',
            failureReason: 'Nominal belanja Siti memang Rp22.000, jangan dikurangi.',
          },
          {
            id: 'b1_w2',
            code: 'BACA belanja = 15000',
            simulatedOutput: 'Bonus = "Gratis Kerupuk"',
            failureReason: 'Mengubah input tidak memperbaiki jebakan urutan percabangan.',
          },
        ],
      },
      {
        id: 'b2',
        lineNumber: 2,
        originalCode: 'JIKA belanja >= 10000 MAKA bonus = "Gratis Kerupuk"',
        traceNote: '22000 >= 10000 langsung cocok di cabang pertama sehingga baris 3 dilewati!',
        options: [
          {
            id: 'b2_fix_range',
            code: 'JIKA belanja >= 10000 DAN belanja < 20000 MAKA bonus = "Gratis Kerupuk"',
            simulatedOutput: 'Bonus = "Gratis Roti"',
          },
          {
            id: 'b2_w1',
            code: 'JIKA belanja > 10000 MAKA bonus = "Gratis Kerupuk"',
            simulatedOutput: 'Bonus = "Gratis Kerupuk" (22000 masih > 10000)',
            failureReason: 'Angka 22.000 tetap lebih besar dari 10.000 sehingga masih tertangkap di baris 2.',
          },
          {
            id: 'b2_w2',
            code: 'JIKA belanja <= 10000 MAKA bonus = "Gratis Kerupuk"',
            simulatedOutput: 'Pembeli Rp5.000 ikut dapat Gratis Kerupuk, sedangkan Rp15.000 tidak dapat apa-apa',
            failureReason: 'Rentang <= 10000 memberikan kerupuk ke pembeli di bawah minimal belanja.',
          },
        ],
      },
      {
        id: 'b3',
        lineNumber: 3,
        originalCode: 'SELAIN ITU JIKA belanja >= 20000 MAKA bonus = "Gratis Roti"',
        traceNote: 'Hanya diperiksa apabila kondisi baris 2 bernilai SALAH',
        options: [
          {
            id: 'b3_w1',
            code: 'SELAIN ITU JIKA belanja > 25000 MAKA bonus = "Gratis Roti"',
            simulatedOutput: 'Tetap dilewati karena baris 2 sudah telanjur bernilai BENAR',
            failureReason: 'Selama baris 2 menangkap semua angka >= 10000, cabang SELAIN ITU di baris 3 tidak pernah disentuh.',
          },
          {
            id: 'b3_w2',
            code: 'SELAIN ITU JIKA belanja == 20000 MAKA bonus = "Gratis Roti"',
            simulatedOutput: 'Tetap tertangkap di baris 2 ("Gratis Kerupuk")',
            failureReason: 'Perbaiki batas rentang di baris 2 agar belanja >= 20000 diteruskan ke baris 3.',
          },
        ],
      },
      {
        id: 'b4',
        lineNumber: 4,
        originalCode: 'SELAIN ITU bonus = "Belum Dapat Bonus"',
        traceNote: 'Nilai cadangan untuk belanja di bawah Rp10.000',
        options: [
          {
            id: 'b4_w1',
            code: 'SELAIN ITU bonus = "Gratis Roti"',
            simulatedOutput: 'Belanja Rp22.000 tetap dapat Kerupuk, sedangkan belanja Rp2.000 malah dapat Roti',
            failureReason: 'Cabang terakhir hanya dijalankan untuk belanja kecil yang gagal di baris 2 dan 3.',
          },
          {
            id: 'b4_w2',
            code: 'HAPUS baris SELAIN ITU',
            simulatedOutput: 'Bonus = "Gratis Kerupuk"',
            failureReason: 'Menghapus baris 4 tidak menghentikan baris 2 menangkap nilai 22.000.',
          },
        ],
      },
    ],
  },
];
