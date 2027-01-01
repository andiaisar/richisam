# Persiapan demo RichiStock di laptop

## Data simulasi lokal

Di laptop ini, `bash lokal.sh` mengingat mode terakhir. Saat menjalankan aplikasi, pastikan terminal menampilkan **mode simulasi**. Buka kalender periode di Dashboard. Gunakan panah di samping tahun dan pilih **November 2026** atau **Desember 2026**. Pilihan bulan dan cabang ikut terbawa saat membuka Laporan.

Warna oranye menunjukkan bulan pilihan. Titik hijau menandai bulan yang memiliki mutasi stok untuk unit yang dipilih. Bulan tanpa titik tetap bisa dibuka. Pilih **Kembali ke Periode Aktif** untuk mengikuti bulan mutasi terakhir unit tersebut.

Untuk membandingkan bulan sebagai Owner, buka **Analitik & Prediksi (DSS) → Perbandingan Antarbulan**. Pilih **Seluruh Cabang (Konsolidasi)**, **3 bulan**, dan **Hingga Desember 2026**. Oktober belum memiliki data. Pada simulasi, pemakaian cabang naik dari Rp216.696.650 pada November menjadi Rp242.188.200 pada Desember, atau 11,76%. Angka ini membandingkan total bulanan untuk 30 dan 31 hari. Saat membandingkan bulan yang masih berjalan, periksa jumlah hari yang sudah tercatat.

Pada simulasi Desember 2026, nilai pemakaian cabang Rp242.188.200 dan distribusi CK Rp239.861.650 disajikan terpisah. Arus keluar fisik tetap mencakup pengiriman dan pengurangan akibat defect. Di CK, grafik dan prediksi menunjukkan distribusi. Di outlet, keduanya menunjukkan pemakaian cabang.

Untuk demo WMA, buka **Analitik & Prediksi → Prediksi Kebutuhan** sebagai Owner. Mode simulasi memilih **Mutasi terakhir** per barang dan lokasi. Mode asli memilih **Hari ini**. Gunakan **Pilih tanggal** untuk meninjau riwayat. Contohnya, acuan 31 Desember 2026 memakai data 18–31 Desember dan memprediksi 1 Januari 2027. Perhatikan jumlah hari tercatat dan label analisis historis. Pilihan ini terpisah dari filter bulan dashboard.

Salinan `richisam_simulasi` memuat contoh stok awal, batas minimum, dan 7.320 baris mutasi untuk 10 produk di CK, Hamzy, Skarda, dan BTP. Jumlah keluar CK mencakup pengiriman ke cabang. Gunakan filter satu cabang saat menjelaskan pemakaian cabang tersebut. Sebutkan bahwa data ini simulasi saat menampilkan grafik atau membagikan laporan.

## Demo ekspor mutasi rentang tanggal

1. Sebagai Owner, buka **Rekap Bulanan & Laporan**, pilih **Richisam Chicken Hamzy**, lalu buka **Ekspor Mutasi Rentang Tanggal (.xlsx)**. Opsi gabungan mencakup semua unit aktif termasuk CK. Untuk meninjau riwayat cabang nonaktif, pilih cabang tersebut secara langsung.
2. Pilih **30 November 2026** sampai **1 Desember 2026**. Klik nama bulan untuk berpindah bulan atau tahun. Titik hijau menandai hari dengan mutasi. Kedua tanggal operasional ikut dihitung meskipun periode rekap di atas hanya satu bulan.
3. Klik **Unduh Excel Rentang Tanggal**. Lembar **Laporan Mutasi** berisi satu baris per pasangan cabang dan produk yang memiliki catatan. Untuk data simulasi ini, 60 catatan menjadi 10 baris.
4. Periksa ayam marinasi. Stok awal shift pertama 3 ekor, masuk 26, keluar 20, dan stok akhir shift terakhir 9 ekor. **Total Keluar** mencakup semua barang keluar fisik termasuk pengiriman internal dan barang rusak. Gunakan nilai pemakaian pada rekap bulanan untuk membahas konsumsi cabang.

Untuk berganti mode, hentikan server dengan Ctrl+C lalu jalankan salah satu perintah berikut dan login kembali.

- `bash lokal.sh --asli` membuka data lokal asli.
- `bash lokal.sh --simulasi` membuka kembali data latihan yang tersimpan.

Perubahan pada satu database tidak disalin ke database lainnya. Cadangan sebelum simulasi berada di `~/.local/share/richisam/cadangan/` pada laptop ini.

## Sebelum seminar

- [ ] Dari folder proyek, jalankan `bash lokal.sh`. Biarkan terminal terbuka selama demo. Jika layanan sudah berjalan, langsung buka [RichiStock](http://127.0.0.1:5174/).
- [ ] Periksa [status API](http://127.0.0.1:5001/health). Pastikan respons memuat `"status":"ok"`. Login ulang setiap kali server dimulai ulang.
- [ ] Periksa cabang, produk, dan stok awal. Cocokkan angka pada layar dengan catatan sumber. Menjalankan skrip lokal memakai PostgreSQL di laptop, tanpa sinkronisasi otomatis ke Supabase.
- [ ] Siapkan mutasi pada beberapa tanggal dalam bulan yang sama agar grafik memperlihatkan tren. Gunakan catatan yang dapat dipertanggungjawabkan. Jika memakai simulasi, pisahkan dari data penelitian dan beri keterangan saat presentasi.
- [ ] Untuk prediksi kebutuhan, pilih produk dan cabang yang memiliki riwayat mutasi dalam 14 hari hingga tanggal acuan. Sistem menghitung bobot dari hari yang memiliki catatan. Hari tanpa catatan tidak otomatis bernilai nol.
- [ ] Uji proyektor dan tampilan browser. Siapkan salinan laporan Excel dan tangkapan layar grafik sebagai cadangan. Hindari menampilkan kata sandi atau isi berkas konfigurasi.

## Urutan presentasi

1. **Admin Pusat** — tunjukkan daftar cabang, penempatan staf, produk, stok awal, dan batas minimum stok.
2. **Staf Outlet** — tunjukkan mutasi satu produk dan periksa apakah stok awal ditambah barang masuk dikurangi seluruh barang keluar sama dengan stok akhir. Shift MIDNIGHT setelah tengah malam sampai pukul 05.59 WITA masih mengikuti tanggal sebelumnya.
3. **Admin Gudang dan Staf Outlet** — tunjukkan alur permintaan, pengiriman, dan penerimaan barang. Gunakan riwayat yang sudah ada jika tidak ingin mengubah stok saat demo.
4. **Owner** — pilih periode dan cabang yang sama dengan contoh transaksi. Bandingkan grafik pemakaian dengan rekap bulanan. Valuasi persediaan aktif menunjukkan stok terkini, sedangkan pemakaian mengikuti periode yang dipilih.
5. **Laporan** — buka hasil ekspor Excel satu cabang. Periksa saldo antarshift, total keluar, dan saldo akhir bulan. Tunjukkan log aktivitas untuk menjelaskan siapa yang mencatat transaksi.

## Setelah demo

Hentikan layanan dengan Ctrl+C di terminal yang menjalankan skrip. Data yang sudah tersimpan tetap berada di folder data PostgreSQL lokal. Hindari menjalankan skrip reset atau seed pada database penelitian.
