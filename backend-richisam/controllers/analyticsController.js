const { calendarDate } = require('../utils/shiftClock');
const AnalyticsService = require('../services/analyticsService');

const getTargetOutletId = (req, queryOutletId) => {
  if (req.user.role === 'STAF_CABANG') {
    return req.user.outlet_id;
  }
  if (req.user.role === 'ADMIN_GUDANG') {
    return queryOutletId || req.user.outlet_id || 1;
  }
  return queryOutletId || null;
};

const getABCAnalysis = async (req, res) => {
  try {
    const { start_date, end_date, outlet_id } = req.query;
    const targetOutletId = getTargetOutletId(req, outlet_id);
    
    // Default to last 30 days if no date provided
    let sDate = start_date;
    let eDate = end_date;
    if (!sDate || !eDate) {
      const today = new Date();
      eDate = calendarDate(today);
      sDate = calendarDate(today, -29);
    }

    const result = await AnalyticsService.getABCAnalysis(targetOutletId, sDate, eDate);
    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Gagal mengambil analisis ABC' });
  }
};

const getDemandForecast = async (req, res) => {
  try {
    const { outlet_id, product_id, history_days, as_of } = req.query;
    const targetOutletId = getTargetOutletId(req, outlet_id);
    if (!targetOutletId || !product_id) {
      return res.status(400).json({ error: 'outlet_id dan product_id wajib diisi' });
    }
    
    const days = Number(history_days ?? 7);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return res.status(400).json({ error: 'Riwayat harus antara 1 dan 365 hari' });
    }
    if (as_of !== undefined && as_of !== 'latest') {
      const date = new Date(as_of + 'T00:00:00Z');
      if (typeof as_of !== 'string' || !Number.isFinite(date.getTime()) ||
          date.toISOString().slice(0, 10) !== as_of || as_of < '2000-01-01' || as_of > calendarDate()) {
        return res.status(400).json({ error: 'Tanggal acuan harus valid dan tidak boleh melebihi hari ini' });
      }
    }
    const result = await AnalyticsService.getDemandForecast(targetOutletId, product_id, days, as_of);
    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Gagal melakukan peramalan kebutuhan (Forecasting)' });
  }
};

const getMonthlyComparison = async (req, res) => {
  const { outlet_id } = req.query;
  if (outlet_id !== undefined && (typeof outlet_id !== 'string' ||
      !/^[1-9]\d*$/.test(outlet_id) || Number(outlet_id) > 2147483647)) {
    return res.status(400).json({ error: 'ID cabang tidak valid' });
  }
  try {
    const data = await AnalyticsService.getMonthlyComparison(outlet_id ? Number(outlet_id) : null);
    res.json({ success: true, data });
  } catch (error) {
    console.error('getMonthlyComparison error:', error);
    res.status(500).json({ error: 'Gagal mengambil perbandingan antarbulan' });
  }
};

const getVisualCharts = async (req, res) => {
  try {
    const outlet_id = getTargetOutletId(req, req.query.outlet_id);
    const { bulan, tahun, satuan } = req.query;
    if (satuan != null && (typeof satuan !== 'string' || !satuan.trim() || satuan.length > 20)) {
      return res.status(400).json({ success: false, error: 'Satuan grafik tidak valid' });
    }
    const result = await AnalyticsService.getVisualCharts(outlet_id, bulan, tahun, satuan?.trim().toLowerCase());
    res.json({ success: true, data: result });
  } catch (error) {
    console.error('getVisualCharts error:', error);
    res.status(500).json({ success: false, error: 'Gagal mengambil data grafik visual' });
  }
};

module.exports = {
  getABCAnalysis,
  getDemandForecast,
  getMonthlyComparison,
  getVisualCharts
};
