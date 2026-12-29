# MANAJEMEN_STOK_BARANG_RICHISAM

## Menjalankan Richisam secara lokal di Linux

Siapkan Node.js dan PostgreSQL dengan `initdb`, `pg_ctl`, dan `psql` di PATH.
Jika dependensi belum terpasang, jalankan `npm ci` di dalam masing-masing folder
`backend-richisam` dan `frontend-richisam`.

Dari folder utama proyek, jalankan `bash lokal.sh` sebagai pengguna biasa.
Buka [Richisam lokal](http://127.0.0.1:5174) dan masuk dengan akun contoh
`owner` dan kata sandi `password123`. API lokal memakai port 5001.
Jika aplikasi sudah berjalan, `bash lokal.sh` akan menampilkan tautannya.
Jika hanya PostgreSQL Richisam yang aktif, skrip akan memakai database tersebut
dan menjalankan backend serta frontend. Tekan Ctrl+C di terminal pertama untuk
menghentikan layanan yang dimulai oleh skrip itu. PostgreSQL yang sebelumnya
sudah aktif akan tetap berjalan.
Setiap kali aplikasi dimulai ulang, masuk kembali karena kunci sesi dibuat ulang.

Saat pertama dijalankan, skrip membuat database berisi data contoh di
`~/.local/share/richisam/pgdata` (atau di bawah `$XDG_DATA_HOME` jika diatur).
Data tetap tersimpan saat aplikasi dihentikan. Mode ini tidak menyinkronkan
data dengan Supabase dan tidak mengubah `backend-richisam/.env`.
