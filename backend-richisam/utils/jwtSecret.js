// Kunci penandatanganan JWT hanya boleh berasal dari environment (.env atau pengaturan Vercel).
// Tidak ada nilai cadangan di kode, agar token tidak bisa dipalsukan dengan kunci yang terlihat di repo.
const KUNCI_KHUSUS_PENGUJIAN = 'kunci-khusus-pengujian-jest';

function getJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'test') return KUNCI_KHUSUS_PENGUJIAN;
  throw new Error('JWT_SECRET belum diatur di environment');
}

module.exports = { getJwtSecret };
