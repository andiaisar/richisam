const { z } = require('zod');
const bcrypt = require('bcrypt');
const UserService = require('../services/userService');

const userSchema = z.object({
  nama: z.string().min(1, 'Nama wajib diisi'),
  username: z.string().min(3, 'Username minimal 3 karakter'),
  password: z.string().min(6, 'Password minimal 6 karakter'),
  role: z.enum(['OWNER', 'ADMIN_PUSAT', 'STAF_CABANG', 'ADMIN_GUDANG']),
  outlet_id: z.preprocess(val => (val === '' || val === null || val === undefined ? null : Number(val)), z.number().nullable().optional()),
}).refine(data => {
  if (data.role === 'STAF_CABANG' && !data.outlet_id) return false;
  return true;
}, {
  message: 'Staf cabang wajib memilih penempatan cabang / outlet',
  path: ['outlet_id']
});

const updateUserSchema = z.object({
  nama: z.string().min(1, 'Nama wajib diisi'),
  role: z.enum(['OWNER', 'ADMIN_PUSAT', 'STAF_CABANG', 'ADMIN_GUDANG']),
  outlet_id: z.preprocess(val => (val === '' || val === null || val === undefined ? null : Number(val)), z.number().nullable().optional()),
}).refine(data => {
  if (data.role === 'STAF_CABANG' && !data.outlet_id) return false;
  return true;
}, {
  message: 'Staf cabang wajib memilih penempatan cabang / outlet',
  path: ['outlet_id']
});

// Hanya Admin Pusat yang boleh membuat atau mengelola akun berperan Admin Pusat. Aturan ini mencegah
// Owner mengangkat dirinya atau akun lain menjadi Admin Pusat (atau me-reset password Admin Pusat)
// untuk menyetujui transfer dan laporan defect yang menjadi wewenang khusus Admin Pusat.
const PESAN_KHUSUS_ADMIN_PUSAT = 'Hanya Admin Pusat yang dapat membuat atau mengelola akun Admin Pusat';
const melanggarWewenangAdminPusat = (actor, ...roles) =>
  actor?.role !== 'ADMIN_PUSAT' && roles.includes('ADMIN_PUSAT');

// ID pada URL harus bilangan bulat positif; selain itu ditolak (400) alih-alih error database (500)
const parseUserId = (raw) => (/^\d+$/.test(String(raw)) && Number(raw) > 0 ? Number(raw) : null);

exports.getUsers = async (req, res) => {
  try {
    const { page, limit, role, outlet_id, search } = req.query;
    const result = await UserService.getUsers(page, limit, role, outlet_id, search);
    res.json({ success: true, message: 'Daftar pengguna', data: result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mengambil data pengguna' });
  }
};

exports.createUser = async (req, res) => {
  try {
    const parsed = userSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues?.[0]?.message || 'Validasi gagal';
      return res.status(400).json({ success: false, message: msg, data: parsed.error.format() });
    }

    if (!parsed.data.password) {
      return res.status(400).json({ success: false, message: 'Password wajib diisi untuk pengguna baru' });
    }
    if (melanggarWewenangAdminPusat(req.user, parsed.data.role)) {
      return res.status(403).json({ success: false, message: PESAN_KHUSUS_ADMIN_PUSAT });
    }

    const exists = await UserService.getUserByUsername(parsed.data.username);
    if (exists) {
      return res.status(409).json({ success: false, message: 'Username sudah digunakan' });
    }

    const password_hash = await bcrypt.hash(parsed.data.password, 10);
    const user = await UserService.createUser({ ...parsed.data, password_hash });

    res.status(201).json({ success: true, message: 'Pengguna berhasil dibuat', data: user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal membuat pengguna' });
  }
};

exports.updateUser = async (req, res) => {
  try {
    const id = parseUserId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'ID pengguna tidak valid' });
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues?.[0]?.message || 'Validasi gagal';
      return res.status(400).json({ success: false, message: msg, data: parsed.error.format() });
    }

    const targetUser = await UserService.getUserById(id);
    if (!targetUser) return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan' });

    if (req.user.id === id && parsed.data.role !== targetUser.role) {
      return res.status(403).json({ success: false, message: 'Anda tidak dapat mengubah peran akun sendiri' });
    }
    if (melanggarWewenangAdminPusat(req.user, targetUser.role, parsed.data.role)) {
      return res.status(403).json({ success: false, message: PESAN_KHUSUS_ADMIN_PUSAT });
    }

    const user = await UserService.updateUser(id, parsed.data);
    res.json({ success: true, message: 'Pengguna berhasil diperbarui', data: user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal memperbarui pengguna' });
  }
};

exports.updateStatus = async (req, res) => {
  try {
    const id = parseUserId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'ID pengguna tidak valid' });
    const { is_active } = req.body;
    
    if (typeof is_active !== 'boolean') {
      return res.status(400).json({ success: false, message: 'is_active harus berupa boolean' });
    }

    // Admin tidak boleh menonaktifkan dirinya sendiri
    if (!is_active && req.user.id === id) {
      return res.status(403).json({ success: false, message: 'Anda tidak dapat menonaktifkan akun sendiri' });
    }

    const targetUser = await UserService.getUserById(id);
    if (!targetUser) return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan' });
    if (melanggarWewenangAdminPusat(req.user, targetUser.role)) {
      return res.status(403).json({ success: false, message: PESAN_KHUSUS_ADMIN_PUSAT });
    }

    const user = await UserService.updateStatus(id, is_active);
    res.json({ success: true, message: 'Status pengguna berhasil diperbarui', data: user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal mengubah status pengguna' });
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const id = parseUserId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'ID pengguna tidak valid' });
    const schema = z.object({ password: z.string().min(6, 'Password minimal 6 karakter') });
    const parsed = schema.safeParse(req.body);
    
    if (!parsed.success) {
      const msg = parsed.error.issues?.[0]?.message || 'Validasi gagal';
      return res.status(400).json({ success: false, message: msg, data: parsed.error.format() });
    }

    const targetUser = await UserService.getUserById(id);
    if (!targetUser) return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan' });
    if (melanggarWewenangAdminPusat(req.user, targetUser.role)) {
      return res.status(403).json({ success: false, message: PESAN_KHUSUS_ADMIN_PUSAT });
    }

    const password_hash = await bcrypt.hash(parsed.data.password, 10);
    await UserService.resetPassword(id, password_hash);

    res.json({ success: true, message: 'Password pengguna berhasil di-reset' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal me-reset password' });
  }
};

exports.deleteUser = async (req, res) => {
  try {
    const id = parseUserId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'ID pengguna tidak valid' });

    // Admin tidak boleh menghapus akunnya sendiri
    if (req.user.id === id) {
      return res.status(403).json({ success: false, message: 'Anda tidak dapat menghapus akun Anda sendiri' });
    }

    const targetUser = await UserService.getUserById(id);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan' });
    }
    if (melanggarWewenangAdminPusat(req.user, targetUser.role)) {
      return res.status(403).json({ success: false, message: PESAN_KHUSUS_ADMIN_PUSAT });
    }

    // User yang sudah memiliki riwayat transaksi tidak dihapus fisik agar jejak transaksinya tetap utuh
    if (await UserService.hasTransactionHistory(id)) {
      await UserService.updateStatus(id, false);
      return res.json({
        success: true,
        message: `Pengguna ${targetUser.nama} memiliki riwayat transaksi dalam sistem sehingga tidak dapat dihapus fisik. Akun telah dinonaktifkan.`
      });
    }

    try {
      await UserService.deleteUser(id);
      return res.json({ success: true, message: `Pengguna ${targetUser.nama} berhasil dihapus` });
    } catch (dbErr) {
      // Jika ada foreign key constraint (misal ada riwayat mutasi/transaksi), otomatis nonaktifkan
      if (dbErr.code === '23503') {
        await UserService.updateStatus(id, false);
        return res.json({ 
          success: true, 
          message: `Pengguna ${targetUser.nama} memiliki riwayat transaksi dalam sistem sehingga tidak dapat dihapus fisik. Akun telah dinonaktifkan.` 
        });
      }
      throw dbErr;
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Gagal menghapus pengguna' });
  }
};

