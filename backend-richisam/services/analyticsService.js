const { calendarDate } = require('../utils/shiftClock');
const pool = require('../config/db');
const { classifiedMovements } = require('./movementSql');

// Gabungan mengukur konsumsi akhir. Untuk CK saja, ukur kebutuhan distribusi.
const demand = scoped => scoped
  ? "(CASE WHEN m.tipe = 'PUSAT' THEN m.distribusi ELSE m.pemakaian END)"
  : 'm.pemakaian';

// Konversi fisik hanya untuk satuan metrik sejenis. Konversi kemasan bisa berbeda per produk.
const unitKey = `CASE LOWER(TRIM(p.satuan))
  WHEN 'g' THEN 'kg' WHEN 'gr' THEN 'kg' WHEN 'gram' THEN 'kg'
  WHEN 'ml' THEN 'liter' WHEN 'l' THEN 'liter'
  ELSE LOWER(TRIM(p.satuan)) END`;
const quantity = expression => `(CASE WHEN LOWER(TRIM(p.satuan)) IN ('g', 'gram', 'gr', 'ml')
  THEN (${expression})::numeric / 1000 ELSE (${expression}) END)`;

class AnalyticsService {
  // Hanya bulan yang memiliki mutasi. Nilai nol tetap berbeda dari bulan tanpa catatan.
  static async getMonthlyComparison(outletId = null) {
    const scope = outletId ? 'm.outlet_id = $1' : "m.unit_aktif AND m.tipe = 'CABANG'";
    const result = await pool.query(`
      SELECT to_char(m.tanggal, 'YYYY-MM') AS periode,
             COUNT(DISTINCT m.tanggal)::int AS hari,
             SUM(${demand(outletId)} * COALESCE(m.harga_snapshot, p.harga, 0)) AS nilai
      FROM ${classifiedMovements} m
      JOIN products p ON p.id = m.product_id
      WHERE ${scope}
      GROUP BY 1 ORDER BY 1 DESC
    `, outletId ? [outletId] : []);
    return result.rows.map(row => ({ ...row, nilai: Number(row.nilai) }));
  }

  /**
   * Menghitung Klasifikasi ABC (Hukum Pareto 80/20)
   * Kelas A: ~80% nilai persediaan
   * Kelas B: ~15% nilai persediaan
   * Kelas C: ~5% nilai persediaan
   */
  static async getABCAnalysis(outlet_id, start_date, end_date) {
    const params = [start_date, end_date];
    let outletFilter = "AND m.unit_aktif AND m.tipe = 'CABANG'";
    if (outlet_id) {
      params.push(parseInt(outlet_id));
      outletFilter = `AND m.outlet_id = $${params.length}`;
    }
    const query = `
      SELECT p.id, p.kode, p.nama, p.harga, p.satuan,
             SUM(${demand(outlet_id)}) as total_keluar,
             (SUM(${demand(outlet_id)} * COALESCE(m.harga_snapshot, p.harga, 0))) as total_nilai
      FROM products p
      JOIN ${classifiedMovements} m ON p.id = m.product_id
      WHERE m.tanggal >= $1 AND m.tanggal <= $2
        ${outletFilter}
      GROUP BY p.id, p.kode, p.nama, p.harga, p.satuan
      HAVING SUM(${demand(outlet_id)}) > 0
      ORDER BY total_nilai DESC
    `;
    const res = await pool.query(query, params);
    
    const items = res.rows;
    const grandTotal = items.reduce((sum, item) => sum + parseFloat(item.total_nilai), 0);
    
    let cumulative = 0;
    const result = items.map((item, index) => {
      const nilai = parseFloat(item.total_nilai);
      const percentage = grandTotal > 0 ? (nilai / grandTotal) * 100 : 0;
      cumulative += percentage;
      
      let klasifikasi = 'C';
      if (cumulative <= 80) {
        klasifikasi = 'A';
      } else if (cumulative <= 95) {
        klasifikasi = 'B';
      } else {
        // Edge case for the very first item if it exceeds 80%
        if (index === 0) klasifikasi = 'A';
      }
      
      return {
        ...item,
        total_keluar: parseInt(item.total_keluar),
        total_nilai: nilai,
        persentase: percentage,
        kumulatif: cumulative,
        kelas: klasifikasi
      };
    });
    
    return { 
      summary: {
        total_items: items.length,
        total_nilai: grandTotal,
        kelas_A_count: result.filter(r => r.kelas === 'A').length,
        kelas_B_count: result.filter(r => r.kelas === 'B').length,
        kelas_C_count: result.filter(r => r.kelas === 'C').length,
      },
      data: result 
    };
  }

  /**
   * Menghitung Peramalan (Forecasting) dengan metode Weighted Moving Average (WMA)
   */
  static async getDemandForecast(outlet_id, product_id, history_days = 7, asOf) {
    const safeDays = Math.max(1, parseInt(history_days) || 7);
    const today = calendarDate();
    let reference = asOf || today;
    if (asOf === 'latest') {
      const latest = await pool.query(
        `SELECT MAX(tanggal) AS tanggal FROM stock_mutations
         WHERE outlet_id = $1 AND product_id = $2 AND tanggal <= $3::date`,
        [outlet_id, product_id, today]
      );
      reference = latest.rows[0]?.tanggal || null;
    }
    const query = `
      SELECT m.tanggal, SUM(${demand(true)}) AS total_keluar
      FROM ${classifiedMovements} m
      WHERE m.outlet_id = $1 AND m.product_id = $2
        AND m.tanggal BETWEEN $4::date - ($3::int - 1) AND $4::date
      GROUP BY m.tanggal ORDER BY m.tanggal ASC
    `;
    const res = await pool.query(query, [outlet_id, product_id, safeDays, reference]);
    const history = res.rows.map(row => ({
      tanggal: row.tanggal instanceof Date ? calendarDate(row.tanggal) : row.tanggal,
      actual_keluar: parseInt(row.total_keluar)
    }));
    
    // Kalkulasi WMA (Weighted Moving Average)
    let wma_next_day = 0;
    let sma_next_day = 0;
    let totalBobot = 0;
    let totalKeluar = 0;
    
    if (history.length > 0) {
      let weight = 1;
      history.forEach((h) => {
        wma_next_day += h.actual_keluar * weight;
        totalBobot += weight;
        totalKeluar += h.actual_keluar;
        weight++;
      });
      wma_next_day = wma_next_day / totalBobot;
      sma_next_day = totalKeluar / history.length;
    }
    
    const anchor = reference && new Date(reference + 'T00:00:00Z');
    return {
      reference_date: reference,
      history_start: anchor && calendarDate(anchor, 1 - safeDays),
      history_end: reference,
      history_used: history.length,
      wma_1_hari: Math.ceil(wma_next_day),
      wma_7_hari: Math.ceil(wma_next_day * 7),
      sma_1_hari: Math.ceil(sma_next_day),
      chartData: history.slice(-7).map(h => ({ tanggal: h.tanggal, actual: h.actual_keluar })),
      next_forecast_date: anchor && calendarDate(anchor, 1)
    };
  }

  /**
   * Mengambil Data Grafik Visual Analytics (Line, Bar, Donut, Stacked)
   */
  static async getVisualCharts(outlet_id = null, bulan = null, tahun = null, unit = null) {
    const parsedOutletId = outlet_id ? parseInt(outlet_id, 10) : null;
    const hasOutlet = Number.isInteger(parsedOutletId) && parsedOutletId > 0;
    const hasExplicitPeriod =
      bulan !== null && bulan !== undefined && bulan !== '' &&
      tahun !== null && tahun !== undefined && tahun !== '';
    const periodCondition = hasExplicitPeriod
      ? `AND EXTRACT(MONTH FROM m.tanggal) = ${parseInt(bulan, 10)} AND EXTRACT(YEAR FROM m.tanggal) = ${parseInt(tahun, 10)}`
      : '';
    const outletCondition = `${hasOutlet ? `AND m.outlet_id = ${parsedOutletId}` : "AND m.unit_aktif AND m.tipe = 'CABANG'"} ${periodCondition}`;
    const outletStockCondition = hasOutlet ? `AND s.outlet_id = ${parsedOutletId}` : '';

    const measure = expression => unit ? quantity(expression)
      : `(${expression} * COALESCE(m.harga_snapshot, p.harga, 0))`;
    const unitFilter = unit ? `AND ${unitKey} = $1` : '';
    const params = unit ? [unit] : [];

    // Urutkan berdasarkan rupiah saat satuan beragam atau kuantitas dalam satu satuan.

    const fastMovingQuery = `
      SELECT p.id, p.nama, ${unitKey} AS satuan,
             SUM(${quantity(demand(hasOutlet))}) as total_keluar,
             (SUM(${demand(hasOutlet)} * COALESCE(m.harga_snapshot, p.harga, 0))) as total_nilai
      FROM ${classifiedMovements} m
      JOIN products p ON m.product_id = p.id
      WHERE 1=1 ${outletCondition} ${unitFilter}
      GROUP BY p.id, p.nama, p.satuan, p.harga
      HAVING SUM(${demand(hasOutlet)}) > 0
      ORDER BY ${unit ? 'total_keluar' : 'total_nilai'} DESC, p.id
      LIMIT 5
    `;
    const fastMovingRes = await pool.query(fastMovingQuery, params);

    // 2. Daily Usage Trend for Top 3 Key Items (gunakan nama unik per product_id agar tidak saling menimpa)
    const top3Rows = fastMovingRes.rows.slice(0, 3);
    const top3Ids = top3Rows.map(r => r.id);
    const idToLabelMap = new Map();
    const usedLabels = new Set();
    for (const r of top3Rows) {
      let label = String(r.nama || '').trim();
      if (usedLabels.has(label)) {
        label = `${label} (#${r.id})`;
      }
      usedLabels.add(label);
      idToLabelMap.set(r.id, label);
    }
    const top3Labels = Array.from(idToLabelMap.values());

    let dailyTrends = [];
    if (top3Ids.length > 0) {
      const trendQuery = `
        SELECT m.tanggal, p.id as product_id, p.nama, SUM(${measure(demand(hasOutlet))}) as qty
        FROM ${classifiedMovements} m
        JOIN products p ON m.product_id = p.id
        WHERE p.id = ANY($1) ${outletCondition}
        GROUP BY m.tanggal, p.id, p.nama
        ORDER BY m.tanggal ASC
      `;
      const trendRes = await pool.query(trendQuery, [top3Ids]);
      
      const dateMap = new Map();
      for (const row of trendRes.rows) {
        const dStr = row.tanggal instanceof Date
          ? calendarDate(row.tanggal)
          : String(row.tanggal).split('T')[0];
        const dateObj = new Date(dStr + 'T00:00:00');
        const label = dateObj.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
        
        if (!dateMap.has(dStr)) {
          const initialEntry = { tanggal: label, rawDate: dStr };
          for (const sName of top3Labels) {
            initialEntry[sName] = 0;
          }
          dateMap.set(dStr, initialEntry);
        }
        const entry = dateMap.get(dStr);
        const itemLabel = idToLabelMap.get(row.product_id) || String(row.nama || '').trim();
        entry[itemLabel] = (entry[itemLabel] || 0) + (Number(row.qty) || 0);
      }
      dailyTrends = Array.from(dateMap.values());
    }

    // Agregasi dua tahap agar stok dengan satuan berbeda tidak pernah dijumlahkan.
    const categoryQuery = `
      SELECT COALESCE(p.kategori, 'Bahan Umum') AS kategori,
             ${unitKey} AS satuan,
             COUNT(DISTINCT p.id) AS total_item,
             COALESCE(SUM(${quantity('s.qty_current')}), 0) AS total_stok,
             COALESCE(SUM(s.qty_current * COALESCE(p.harga, 0)), 0) AS total_nilai
      FROM products p
      LEFT JOIN stocks s ON p.id = s.product_id ${outletStockCondition}
        AND s.outlet_id IN (SELECT id FROM outlets WHERE is_active)
      WHERE p.is_active = true
      GROUP BY 1, 2 ORDER BY 1, 2
    `;
    const catRes = await pool.query(categoryQuery);
    const units = new Set();
    const categories = new Map();
    for (const row of catRes.rows) {
      units.add(row.satuan);
      if (unit && row.satuan !== unit) continue;
      const cat = categories.get(row.kategori) || {
        name: row.kategori, total_item: 0, total_stok: unit ? 0 : null, total_nilai: 0,
      };
      cat.total_item += Number(row.total_item);
      cat.total_nilai += Number(row.total_nilai);
      if (unit) cat.total_stok += Number(row.total_stok);
      categories.set(row.kategori, cat);
    }
    const colors = ['#F9610D', '#FFCE00', '#10B981', '#EC4899', '#14B8A6', '#6366F1', '#F59E0B', '#8B5CF6'];
    const categoryDistribution = Array.from(categories.values(), (cat, idx) => ({
      ...cat, color: colors[idx % colors.length]
    }));

    // 4. In vs Out Logistics Ratio per Outlet (respects outlet_id & period filter if provided)
    const branchWhere = hasOutlet ? `WHERE o.is_active = true AND o.id = ${parsedOutletId}` : `WHERE o.is_active = true`;
    const inOutQuery = `
      SELECT o.nama AS branch_name,
             COALESCE(flow.total_masuk, 0) AS total_masuk,
             COALESCE(flow.total_keluar, 0) AS total_keluar
      FROM outlets o
      LEFT JOIN (
        SELECT m.outlet_id, SUM(${measure('m.masuk')}) AS total_masuk,
               SUM(${measure('m.keluar')}) AS total_keluar
        FROM stock_mutations m JOIN products p ON p.id = m.product_id
        WHERE 1=1 ${periodCondition} ${unitFilter}
          ${hasOutlet ? `AND m.outlet_id = ${parsedOutletId}` : ''}
        GROUP BY m.outlet_id
      ) flow ON flow.outlet_id = o.id
      ${branchWhere}
      ORDER BY o.tipe DESC, o.id ASC
    `;
    const inOutRes = await pool.query(inOutQuery, params);
    const branchComparison = inOutRes.rows.map(r => ({
      cabang: r.branch_name.replace('Richisam', '').trim() || r.branch_name,
      masuk: Number(r.total_masuk) || 0,
      keluar: Number(r.total_keluar) || 0
    }));

    return {
      units: [...units].filter(Boolean).sort(),
      trend_units: Object.fromEntries(top3Rows.map(row => [idToLabelMap.get(row.id), row.satuan])),
      top_products: fastMovingRes.rows.map(r => ({
        id: r.id,
        nama: r.nama,
        satuan: r.satuan,
        qty: Number(r.total_keluar) || 0,
        nilai: parseFloat(r.total_nilai) || 0
      })),
      daily_usage_trend: dailyTrends,
      category_distribution: categoryDistribution,
      branch_comparison: branchComparison
    };
  }
}

module.exports = AnalyticsService;
