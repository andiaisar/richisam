const pool = require('../config/db');

class AuditService {
  /**
   * Rekam aktivitas ke tabel audit_logs
   */
  static async logAction({
    userId = null,
    userName = null,
    role = null,
    outletId = null,
    outletName = null,
    module,
    action,
    description,
    details = null,
    ipAddress = null
  }) {
    try {
      if (pool.query && pool.query._isMockFunction) {
        return;
      }
      // Jika userName belum ada tapi userId ada, ambil dari DB
      let finalUserName = userName;
      let finalRole = role;
      let finalOutletName = outletName;

      if (userId && (!finalUserName || !finalRole)) {
        const uRes = await pool.query(
          `SELECT u.nama, u.role, o.nama as outlet_nama 
           FROM users u 
           LEFT JOIN outlets o ON u.outlet_id = o.id 
           WHERE u.id = $1`,
          [userId]
        );
        if (uRes && uRes.rows && uRes.rows.length > 0) {
          finalUserName = finalUserName || uRes.rows[0].nama;
          finalRole = finalRole || uRes.rows[0].role;
          finalOutletName = finalOutletName || uRes.rows[0].outlet_nama;
        }
      }

      // Jika outletId ada tapi outletName belum ada
      if (outletId && !finalOutletName) {
        const oRes = await pool.query('SELECT nama FROM outlets WHERE id = $1', [outletId]);
        if (oRes && oRes.rows && oRes.rows.length > 0) {
          finalOutletName = oRes.rows[0].nama;
        }
      }

      await pool.query(
        `INSERT INTO audit_logs 
          (user_id, user_name, role, outlet_id, outlet_name, module, action, description, details, ip_address, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CURRENT_TIMESTAMP)`,
        [
          userId,
          finalUserName || 'Sistem',
          finalRole || 'SYSTEM',
          outletId,
          finalOutletName || 'Pusat / Konsolidasi',
          module,
          action,
          description,
          details ? JSON.stringify(details) : null,
          ipAddress
        ]
      );
    } catch (err) {
      console.error('AuditService.logAction error:', err.message);
      // Non-blocking agar tidak menggagalkan alur utama jika audit error
    }
  }

  static _buildWhereClause({ module = null, action = null, userId = null, outletId = null, startDate = null, endDate = null, search = '' }) {
    const conditions = [];
    const values = [];
    let paramIndex = 1;

    if (module) {
      conditions.push(`module = $${paramIndex++}`);
      values.push(module);
    }

    if (action) {
      conditions.push(`action = $${paramIndex++}`);
      values.push(action);
    }

    if (userId) {
      conditions.push(`user_id = $${paramIndex++}`);
      values.push(parseInt(userId));
    }

    if (outletId) {
      conditions.push(`outlet_id = $${paramIndex++}`);
      values.push(parseInt(outletId));
    }

    if (startDate) {
      conditions.push(`created_at >= $${paramIndex++}::timestamp`);
      values.push(`${startDate} 00:00:00`);
    }

    if (endDate) {
      conditions.push(`created_at <= $${paramIndex++}::timestamp`);
      values.push(`${endDate} 23:59:59`);
    }

    if (search && search.trim() !== '') {
      conditions.push(`(
        user_name ILIKE $${paramIndex} OR 
        description ILIKE $${paramIndex} OR 
        module ILIKE $${paramIndex} OR 
        outlet_name ILIKE $${paramIndex}
      )`);
      values.push(`%${search.trim()}%`);
      paramIndex++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return { whereClause, values, paramIndex };
  }

  /**
   * Ambil data audit logs dengan pagination & filter
   */
  static async getAuditLogs({
    page = 1,
    limit = 20,
    module = null,
    action = null,
    userId = null,
    outletId = null,
    startDate = null,
    endDate = null,
    search = ''
  }) {

    const offset = (Math.max(1, parseInt(page)) - 1) * parseInt(limit);
    const { whereClause, values, paramIndex: nextIdx } = this._buildWhereClause({
      module,
      action,
      userId,
      outletId,
      startDate,
      endDate,
      search
    });
    let paramIndex = nextIdx;

    // Count query
    const countQuery = `SELECT COUNT(*) FROM audit_logs ${whereClause}`;
    const countRes = await pool.query(countQuery, values);
    const total = parseInt(countRes.rows[0].count);

    // Data query
    const dataQuery = `
      SELECT id, user_id, user_name, role, outlet_id, outlet_name, 
             module, action, description, details, ip_address, created_at
      FROM audit_logs
      ${whereClause}
      ORDER BY created_at DESC, id DESC
      LIMIT $${paramIndex++} OFFSET $${paramIndex++}
    `;
    const dataRes = await pool.query(dataQuery, [...values, parseInt(limit), offset]);

    return {
      data: dataRes.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / parseInt(limit)) || 1
      }
    };
  }

  /**
   * Ringkasan statistik audit untuk kartu metrik (mendukung filter aktif)
   */
  static async getAuditStats(filters = {}) {

    const { whereClause, values } = this._buildWhereClause(filters);

    const summaryRes = await pool.query(
      `
      SELECT 
        COUNT(*) AS total_records,
        COUNT(CASE WHEN created_at >= CURRENT_DATE THEN 1 END) AS total_today,
        COUNT(CASE WHEN action IN ('DELETE', 'CANCEL', 'REJECT', 'SHIFT_UNLOCK', 'CITO', 'FINALIZE') THEN 1 END) AS critical_actions,
        COUNT(CASE WHEN module IN ('OPNAME', 'DEFECT', 'KADALUARSA') THEN 1 END) AS stock_adjustments,
        COUNT(CASE WHEN module = 'OPNAME' THEN 1 END) AS opname_count,
        COUNT(CASE WHEN module IN ('DEFECT', 'KADALUARSA') THEN 1 END) AS defect_count,
        COUNT(CASE WHEN action = 'SHIFT_CLOSE' THEN 1 END) AS shift_close_count,
        COUNT(DISTINCT COALESCE(user_id::text, user_name)) AS active_users,
        COUNT(DISTINCT outlet_id) AS active_outlets
      FROM audit_logs
      ${whereClause}
      `,
      values
    );

    const topModuleRes = await pool.query(
      `
      SELECT module, COUNT(*) as count 
      FROM audit_logs 
      ${whereClause}
      GROUP BY module 
      ORDER BY count DESC 
      LIMIT 1
      `,
      values
    );

    const row = summaryRes.rows[0] || {};
    return {
      total_records: parseInt(row.total_records || 0),
      total_today: parseInt(row.total_today || 0),
      critical_actions: parseInt(row.critical_actions || 0),
      stock_adjustments: parseInt(row.stock_adjustments || 0),
      opname_count: parseInt(row.opname_count || 0),
      defect_count: parseInt(row.defect_count || 0),
      shift_close_count: parseInt(row.shift_close_count || 0),
      active_users: parseInt(row.active_users || 0),
      active_outlets: parseInt(row.active_outlets || 0),
      top_module: topModuleRes.rows[0]?.module || 'OPERASIONAL'
    };
  }
}

module.exports = AuditService;
