# Hasil pemeriksaan RichiStock • 1 Januari 2027

## Perbaikan yang sudah diterapkan

Di tabel pantauan cabang, label **Sedang Dipantau** memakai teks putih pada latar oranye tua. Saat lebar kolom terbatas, label turun utuh di bawah nama cabang. Warna angka masuk, keluar, dan status stok tetap berbeda saat baris dipilih.

![Baris Central Kitchen saat dipilih di tema terang](status-dipantau.png)

## Status setelah perbaikan

Pemisahan pemakaian dan distribusi, sinkronisasi filter laporan, serta tanggal acuan WMA telah diperbaiki dan diuji. Klasifikasi ABC masih mengikuti 30 hari terakhir dari tanggal hari ini. Lihat [panduan simulasi](persiapan-seminar.md) untuk hasil terbaru.

### Hasil pengujian poin 4–8

4. Kartu stok menipis menunjukkan nama lokasi terpilih atau jumlah cabang dan CK aktif.
5. Grafik membandingkan nilai dalam rupiah. Filter jumlah fisik hanya menampilkan satu satuan dalam satu waktu. Gram dikonversi ke kg dan mililiter ke liter. Harga mutasi menggunakan harga saat transaksi jika tersedia. Komposisi stok mengikuti stok dan harga saat ini.
6. Excel bulanan berisi satu lembar per hari, satu rekap dan satu stok opname. Pengujian Februari 2026, Februari 2028, November 2026 dan Desember 2026 menghasilkan 30, 31, 32 dan 33 lembar.
7. Daftar tanpa parameter paginasi memuat semua unit. Unit ke-15 dapat dipilih pada Dashboard dan Laporan di database uji. Laporan tetap menandai unit nonaktif.
8. Tekan Tab hingga nama cabang di tabel Dashboard terpilih, lalu Enter atau Spasi untuk memantau cabang itu. Tekan kembali untuk menampilkan seluruh unit.

Tabel berikut menyimpan temuan awal sebagai pembanding.

## Temuan awal sebelum perbaikan

| Prioritas | Temuan | Saran dan cara memeriksa hasil |
| --- | --- | --- |
| 1 | **Makna nilai pemakaian gabungan.** Pada Desember 2026, Rp482.049.850 terdiri dari pengiriman CK ke cabang senilai Rp239.861.650 dan pemakaian tiga cabang Rp242.188.200. Pengiriman CK sama nilainya dengan barang masuk tiga cabang. | Tampilkan pengiriman internal secara terpisah dari pemakaian akhir. Selama kedua arus masih digabung, gunakan filter cabang saat mendemonstrasikan konsumsi. Untuk data simulasi ini, jumlah pemakaian ketiga cabang harus Rp242.188.200. |
| 2 | **Periode dan cabang berubah saat membuka laporan.** Dashboard memakai periode transaksi terakhir, sedangkan Laporan membuka bulan kalender dan semua unit untuk Owner. Dalam uji ini dashboard menampilkan Desember 2026 dan laporan membuka Januari 2027. | Teruskan periode dan unit dari dashboard ke laporan. Uji dengan memilih satu cabang dan November 2026, lalu buka rekap. Untuk sementara pilih kembali periode dan unit secara manual. |
| 3 | **Prediksi bisa kosong pada hari seminar.** Riwayat simulasi berakhir 31 Desember 2026. Prediksi WMA menghitung 14 hari kalender terakhir dan klasifikasi ABC memakai 30 hari terakhir. | Tanpa transaksi tambahan, WMA kehilangan seluruh riwayat pada 14 Januari 2027 dan ABC pada 30 Januari 2027. Tambahkan pilihan tanggal acuan khusus simulasi atau siapkan simulasi baru mendekati seminar. Tetap tandai data latihan dengan jelas. |
| 4 | **Keterangan stok menipis.** Saat memilih CK, tampilan menunjukkan 10 peringatan dengan keterangan “Pada 0 outlet cabang aktif”. Dalam tampilan gabungan ada 14 peringatan, termasuk 10 dari CK. | Sebutkan lokasi terpilih, misalnya “Di Central Kitchen (CK)”. Pada tampilan gabungan tulis “Di 3 cabang dan 1 CK”. |
| 5 | **Satuan grafik.** Grafik tren membandingkan potong, lembar, dan pcs. Diagram komposisi menggabungkan beberapa satuan fisik dalam satu angka. | Cantumkan satuan tiap produk. Gunakan mode Rp pada komposisi untuk perbandingan nilai, atau kelompokkan stok menurut satuan. |

## Temuan lanjutan sebelum perbaikan

- **Ekspor Excel.** Tombol “Unduh 31 Sheet” tetap sama untuk setiap bulan. Kode ekspor membuat satu lembar per hari ditambah rekap dan opname. Gunakan label “Unduh Excel bulanan”.
- **Pilihan cabang.** Dashboard meminta halaman pertama daftar unit yang dibatasi 10 entri, lalu menyaring unit nonaktif. Laporan masih menampilkan unit nonaktif tanpa penanda. Pastikan semua unit aktif dapat dipilih dan bedakan unit arsip untuk laporan historis.
- **Akses dengan keyboard.** Sediakan tombol pemilihan cabang di dalam baris tabel sehingga pengguna bisa memilihnya dengan Tab dan Enter. Saat ini pengguna keyboard bisa memakai filter di atas dashboard.
- **Kualitas kode.** ESLint menemukan 101 error dan 14 peringatan di frontend. Di antaranya ada 54 variabel tidak digunakan, 32 pemanggilan pembaruan state dalam efek, dan 14 peringatan dependensi React Hooks. Dahulukan efek yang mengatur pemuatan dan pembaruan data. Dashboard.jsx sendiri lulus ESLint.

## Cakupan pengujian awal

- Build frontend berhasil. Seluruh 126 tes backend pada 17 kelompok uji lulus.
- Chrome membuka 46 kombinasi halaman dan peran di lingkungan uji terpisah. Owner membuka 16 halaman, Admin Pusat 14, Admin Gudang 8, dan Staf Outlet 8. Tidak teramati error JavaScript atau respons HTTP gagal pada navigasi tersebut.
- Pemeriksaan dashboard simulasi mencakup tema terang dan gelap di desktop serta tema terang pada lebar 390 piksel. Rasio kontras label terukur 5,88 banding 1. Grafik menampilkan 30 hari untuk November dan 31 hari untuk Desember. Halaman prediksi Owner menampilkan hasil.
- Pemeriksaan navigasi tidak mencakup setiap tindakan simpan, hapus, dan persetujuan. Pengujian berlangsung secara lokal. Keamanan produksi serta koneksi Supabase belum diuji.
