const { calendarDate } = require('../utils/shiftClock');
const pool = require('../config/db');
const AuditService = require('../services/auditService');
const NotificationService = require('../services/notificationService');
const { isValidDateString, isIntAtLeast, isPositiveId } = require('../utils/validators');

exports.getBatches = async (req, res) => {
  try {
    const { outlet_id, status, search } = req.query;
    
    // Staf cabang can only see their own outlet
    let outletFilter = outlet_id;
    if (req.user.role === 'STAF_CABANG') {
      outletFilter = req.user.outlet_id;
    }

    let query = `
      SELECT 
        b.id,
        b.product_id,
        p.kode as product_kode,
        p.nama as product_name,
        p.satuan as product_satuan,
        p.kategori as product_kategori,
        b.outlet_id,
        o.nama as outlet_name,
        b.batch_no,
        b.qty,
        TO_CHAR(b.tanggal_masuk, 'YYYY-MM-DD') as tanggal_masuk,
        TO_CHAR(b.expired_date, 'YYYY-MM-DD') as expired_date,
        (b.expired_date - CURRENT_DATE) as days_remaining,
        CASE 
          WHEN (b.expired_date - CURRENT_DATE) < -10 THEN 'ARCHIVED'
          WHEN (b.expired_date - CURRENT_DATE) < 0 THEN 'EXPIRED'
          WHEN (b.expired_date - CURRENT_DATE) <= 3 THEN 'CRITICAL'
          WHEN (b.expired_date - CURRENT_DATE) <= 7 THEN 'WARNING'
          ELSE 'SAFE'
        END as status,
        b.catatan,
        b.created_at,
        u.nama as creator_name
      FROM product_batches b
      JOIN products p ON b.product_id = p.id
      JOIN outlets o ON b.outlet_id = o.id
      LEFT JOIN users u ON b.created_by = u.id
      WHERE 1=1
    `;
    const params = [];

    if (outletFilter) {
      params.push(outletFilter);
      query += ` AND b.outlet_id = $${params.length}`;
    }

    if (search) {
      params.push(`%${search.toLowerCase()}%`);
      query += ` AND (LOWER(p.nama) LIKE $${params.length} OR LOWER(b.batch_no) LIKE $${params.length} OR LOWER(p.kode) LIKE $${params.length})`;
    }

    // Default status is 'ACTIVE' (sembunyikan batch kadaluarsa > 10 hari)
    const effectiveStatus = status || 'ACTIVE';

    if (effectiveStatus !== 'ALL') {
      if (effectiveStatus === 'ACTIVE') {
        query += ` AND (b.expired_date - CURRENT_DATE) >= -10`;
      } else if (effectiveStatus === 'EXPIRED') {
        query += ` AND (b.expired_date - CURRENT_DATE) < 0 AND (b.expired_date - CURRENT_DATE) >= -10`;
      } else if (effectiveStatus === 'CRITICAL') {
        query += ` AND (b.expired_date - CURRENT_DATE) >= 0 AND (b.expired_date - CURRENT_DATE) <= 3`;
      } else if (effectiveStatus === 'WARNING') {
        query += ` AND (b.expired_date - CURRENT_DATE) > 3 AND (b.expired_date - CURRENT_DATE) <= 7`;
      } else if (effectiveStatus === 'SAFE') {
        query += ` AND (b.expired_date - CURRENT_DATE) > 7`;
      } else if (effectiveStatus === 'ARCHIVED') {
        query += ` AND (b.expired_date - CURRENT_DATE) < -10`;
      }
    }

    query += ` ORDER BY b.expired_date ASC, b.id ASC`;

    const result = await pool.query(query, params);
    res.json({ success: true, data: result.rows });
  } catch (e) {
    console.error('getBatches error:', e);
    res.status(500).json({ success: false, message: e.message });
  }
};

exports.createBatch = async (req, res) => {
  try {
    const { product_id, outlet_id, batch_no, qty, tanggal_masuk, expired_date, catatan } = req.body;
    
    if (!product_id || !batch_no || !qty || !expired_date) {
      return res.status(400).json({ success: false, message: 'Harap lengkapi Produk, Nomor Batch, Jumlah, dan Tanggal Kadaluarsa' });
    }

    let finalOutletId = outlet_id;
    if (req.user.role === 'STAF_CABANG') {
      finalOutletId = req.user.outlet_id;
    } else if (!finalOutletId) {
      return res.status(400).json({ success: false, message: 'Pilih Outlet/Cabang penyimpanan' });
    }

    if (!isPositiveId(product_id)) {
      return res.status(400).json({ success: false, message: 'Produk tidak valid' });
    }
    if (!isIntAtLeast(qty, 1)) {
      return res.status(400).json({ success: false, message: 'Jumlah batch harus bilangan bulat lebih dari 0' });
    }
    const tglMasuk = tanggal_masuk || calendarDate();
    if (!isValidDateString(tglMasuk) || !isValidDateString(expired_date)) {
      return res.status(400).json({ success: false, message: 'Tanggal masuk / tanggal kadaluarsa tidak valid (format YYYY-MM-DD)' });
    }
    if (expired_date < tglMasuk) {
      return res.status(400).json({ success: false, message: 'Tanggal kadaluarsa tidak boleh lebih awal dari tanggal masuk' });
    }

    const result = await pool.query(
      `INSERT INTO product_batches (product_id, outlet_id, batch_no, qty, tanggal_masuk, expired_date, catatan, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [product_id, finalOutletId, batch_no.trim(), parseInt(qty), tglMasuk, expired_date, catatan || '', req.user.id]
    );

    AuditService.logAction({
      userId: req.user?.id,
      userName: req.user?.nama || req.user?.username,
      role: req.user?.role,
      outletId: finalOutletId,
      module: 'KADALUARSA',
      action: 'CREATE',
      description: `Mencatat Batch FEFO ${batch_no.trim()} (${qty} unit), tanggal kadaluarsa: ${expired_date}.`,
      details: { nomor_batch: batch_no.trim(), product_id, jumlah: parseInt(qty), tanggal_masuk: tglMasuk, tanggal_kadaluarsa: expired_date }
    });

    NotificationService.checkExpiringBatches().catch(() => {});

    res.status(201).json({ success: true, message: 'Pencatatan batch kadaluarsa berhasil disimpan', data: result.rows[0] });
  } catch (e) {
    console.error('createBatch error:', e);
    res.status(500).json({ success: false, message: e.message });
  }
};

exports.deleteBatch = async (req, res) => {
  try {
    const { id } = req.params;
    const check = await pool.query('SELECT outlet_id, batch_no FROM product_batches WHERE id = $1', [id]);
    if (check.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Batch tidak ditemukan' });
    }
    if (req.user.role === 'STAF_CABANG' && Number(check.rows[0].outlet_id) !== Number(req.user.outlet_id)) {
      return res.status(403).json({ success: false, message: 'Akses ditolak: Anda hanya dapat menghapus batch milik cabang Anda sendiri' });
    }
    await pool.query('DELETE FROM product_batches WHERE id = $1', [id]);
    if (check.rows[0].batch_no) {
      await pool.query(
        `DELETE FROM notifications WHERE tipe = 'KADALUARSA' AND is_read = false AND pesan LIKE $1`,
        [`%${check.rows[0].batch_no}%`]
      );
    }
    AuditService.logAction({
      userId: req.user?.id,
      userName: req.user?.nama || req.user?.username,
      role: req.user?.role,
      outletId: check.rows[0].outlet_id,
      module: 'KADALUARSA',
      action: 'DELETE',
      description: `Menarik / menyelesaikan Batch Kadaluarsa ID #${id} (${check.rows[0].batch_no || ''}).`,
      details: { batch_id: id, batch_no: check.rows[0].batch_no }
    });
    res.json({ success: true, message: 'Batch berhasil dihapus / selesai digunakan' });
  } catch (e) {
    console.error('deleteBatch error:', e);
    res.status(500).json({ success: false, message: e.message });
  }
};

exports.getBatchSummary = async (req, res) => {
  try {
    let outletFilter = req.query.outlet_id;
    if (req.user.role === 'STAF_CABANG') {
      outletFilter = req.user.outlet_id;
    }

    let baseQuery = `FROM product_batches b WHERE 1=1`;
    const params = [];
    if (outletFilter) {
      params.push(outletFilter);
      baseQuery += ` AND b.outlet_id = $1`;
    }

    const summaryQuery = `
      SELECT
        COUNT(*) as total_batches,
        COALESCE(SUM(CASE WHEN (b.expired_date - CURRENT_DATE) >= -10 THEN 1 ELSE 0 END), 0) as total_active_batches,
        COALESCE(SUM(CASE WHEN (b.expired_date - CURRENT_DATE) < 0 AND (b.expired_date - CURRENT_DATE) >= -10 THEN 1 ELSE 0 END), 0) as total_expired,
        COALESCE(SUM(CASE WHEN (b.expired_date - CURRENT_DATE) >= 0 AND (b.expired_date - CURRENT_DATE) <= 3 THEN 1 ELSE 0 END), 0) as total_critical,
        COALESCE(SUM(CASE WHEN (b.expired_date - CURRENT_DATE) > 3 AND (b.expired_date - CURRENT_DATE) <= 7 THEN 1 ELSE 0 END), 0) as total_warning,
        COALESCE(SUM(CASE WHEN (b.expired_date - CURRENT_DATE) > 7 THEN 1 ELSE 0 END), 0) as total_safe,
        COALESCE(SUM(CASE WHEN (b.expired_date - CURRENT_DATE) < -10 THEN 1 ELSE 0 END), 0) as total_archived,
        COALESCE(SUM(CASE WHEN (b.expired_date - CURRENT_DATE) <= 3 AND (b.expired_date - CURRENT_DATE) >= -10 THEN b.qty ELSE 0 END), 0) as at_risk_qty
      ${baseQuery}
    `;

    const resSummary = await pool.query(summaryQuery, params);
    
    // Also fetch the top 5 most urgent expiring batches for quick alert (hanya batch aktif)
    let urgentQuery = `
      SELECT 
        b.id,
        p.nama as product_name,
        p.satuan as product_satuan,
        o.nama as outlet_name,
        b.batch_no,
        b.qty,
        TO_CHAR(b.expired_date, 'YYYY-MM-DD') as expired_date,
        (b.expired_date - CURRENT_DATE) as days_remaining
      FROM product_batches b
      JOIN products p ON b.product_id = p.id
      JOIN outlets o ON b.outlet_id = o.id
      WHERE (b.expired_date - CURRENT_DATE) <= 7 AND (b.expired_date - CURRENT_DATE) >= -10
    `;
    if (outletFilter) {
      urgentQuery += ` AND b.outlet_id = $1`;
    }
    urgentQuery += ` ORDER BY b.expired_date ASC LIMIT 5`;

    const resUrgent = await pool.query(urgentQuery, params);

    res.json({
      success: true,
      data: {
        metrics: resSummary.rows[0],
        urgent_batches: resUrgent.rows
      }
    });
  } catch (e) {
    console.error('getBatchSummary error:', e);
    res.status(500).json({ success: false, message: e.message });
  }
};
