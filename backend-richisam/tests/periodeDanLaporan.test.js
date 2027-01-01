jest.mock('../config/db', () => ({ query: jest.fn() }));
const pool = require('../config/db');
const { calendarDate, currentShift } = require('../utils/shiftClock');
const Analytics = require('../services/analyticsService');
const Report = require('../services/reportService');
const { getDashboardStats } = require('../controllers/reportController');

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  pool.query.mockReset();
});

test('pergantian tahun WITA mempertahankan tanggal operasional sampai shift pagi', () => {
  const midnight = new Date('2026-12-31T16:00:00Z');
  expect(calendarDate(midnight)).toBe('2027-01-01');
  expect(calendarDate(midnight, -1)).toBe('2026-12-31');
  expect(currentShift(midnight)).toEqual({ tanggal: '2026-12-31', shift: 'MIDNIGHT' });
  expect(currentShift(new Date('2026-12-31T22:00:00Z'))).toEqual({ tanggal: '2027-01-01', shift: 'PAGI' });
});

test('grafik satu hari tidak menambahkan tanggal fiktif atau menggeser tanggal', async () => {
  pool.query
    .mockResolvedValueOnce({ rows: [{ id: 3, nama: 'Gula', total_keluar: 5 }] })
    .mockResolvedValueOnce({ rows: [{ tanggal: '2026-12-31', product_id: 3, qty: 5 }] })
    .mockResolvedValue({ rows: [] });
  const data = await Analytics.getVisualCharts(2, 12, 2026);
  expect(data.daily_usage_trend).toEqual([expect.objectContaining({ rawDate: '2026-12-31', Gula: 5 })]);
});

test('prediksi WMA memakai hari kalender Makassar dan tanggal besok', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-31T17:00:00Z'));
  pool.query.mockResolvedValue({ rows: [
    { tanggal: '2026-12-30', total_keluar: 2 },
    { tanggal: '2026-12-31', total_keluar: 4 }
  ] });
  const result = await Analytics.getDemandForecast(2, 1, 7);
  expect(pool.query.mock.calls[0][1]).toEqual([2, 1, 7, '2027-01-01']);
  expect(result).toMatchObject({ history_used: 2, wma_7_hari: 24, next_forecast_date: '2027-01-02' });
});

test('dashboard staf membatasi ringkasan dan perbandingan pada cabang penugasan', async () => {
  const service = jest.spyOn(Report, 'getDashboardStats').mockResolvedValue({});
  const res = { json: jest.fn() };
  await getDashboardStats({ user: { role: 'STAF_CABANG', outlet_id: 3 }, query: { outlet_id: '2', bulan: '12', tahun: '2026' } }, res);
  expect(service).toHaveBeenCalledWith(3, '12', '2026', true);
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
});

test('periode dashboard tidak valid ditolak sebelum mengambil data', async () => {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  await getDashboardStats({ user: { role: 'OWNER' }, query: { bulan: '13', tahun: '2026' } }, res);
  expect(res.status).toHaveBeenCalledWith(400);
  expect(pool.query).not.toHaveBeenCalled();
});

test('acuan mutasi terakhir tetap memakai 14 hari produk dan unit yang dipilih', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2027-02-18T03:00:00Z'));
  pool.query
    .mockResolvedValueOnce({ rows: [{ tanggal: '2026-12-31' }] })
    .mockResolvedValueOnce({ rows: [
      { tanggal: '2026-12-28', total_keluar: 12 },
      { tanggal: '2026-12-30', total_keluar: 0 },
      { tanggal: '2026-12-31', total_keluar: 20 },
    ] });
  const result = await Analytics.getDemandForecast(6, 2, 14, 'latest');
  expect(pool.query.mock.calls[0][1]).toEqual([6, 2, '2027-02-18']);
  expect(pool.query.mock.calls[1][1]).toEqual([6, 2, 14, '2026-12-31']);
  expect(result).toMatchObject({
    history_start: '2026-12-18', reference_date: '2026-12-31', history_used: 3,
    next_forecast_date: '2027-01-01', wma_1_hari: 12, wma_7_hari: 84,
  });
});

test('prediksi historis tidak bergeser ke tanggal hari ini saat tidak ada riwayat', async () => {
  pool.query.mockResolvedValue({ rows: [] });
  const result = await Analytics.getDemandForecast(6, 2, 14, '2024-02-29');
  expect(result).toMatchObject({ history_used: 0, chartData: [], next_forecast_date: '2024-03-01' });
  const empty = await Analytics.getDemandForecast(6, 2, 14, 'latest');
  expect(empty).toMatchObject({ history_used: 0, reference_date: null, next_forecast_date: null });
});

test.each(['2026-02-30', '2026-13-01', 'tanggal', '2027-01-02'])('API menolak acuan WMA tidak valid atau di masa depan %s', async as_of => {
  jest.useFakeTimers().setSystemTime(new Date('2027-01-01T02:00:00Z'));
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  await require('../controllers/analyticsController').getDemandForecast({
    user: { role: 'OWNER' }, query: { outlet_id: '5', product_id: '1', as_of }
  }, res);
  expect(res.status).toHaveBeenCalledWith(400);
  expect(pool.query).not.toHaveBeenCalled();
});

test('rekap otomatis mengikuti bulan terakhir cabang dan memisahkan nilai distribusi dari penggunaan', async () => {
  pool.query.mockResolvedValueOnce({ rows: [{ periode: '2026-11' }, { periode: '2026-09' }] })
    .mockResolvedValueOnce({}).mockResolvedValueOnce({}).mockResolvedValueOnce({})
    .mockResolvedValueOnce({ rows: [{
      id: 1, harga_master: '100', total_keluar: 10, total_pemakaian: 5, total_distribusi: 4,
      nilai_pemakaian: '500', nilai_distribusi: '400'
    }] })
    .mockResolvedValueOnce({ rows: [] });
  const report = await Report.getMonthlyRecap(5);
  expect(report.periods).toEqual(['2026-11', '2026-09']);
  expect(report.latest_period).toBe('2026-11');
  expect(pool.query.mock.calls[0][1]).toEqual([5]);
  expect(pool.query.mock.calls[4][1]).toEqual(['2026-11-01', '2026-11-30', 5]);
  expect(report.summary).toMatchObject({
    bulan: 11, tahun: 2026, total_unit_keluar: 10,
    total_nilai_pemakaian: 500, total_nilai_distribusi: 400,
  });
});

test('kalender rekap tanpa mutasi memakai bulan WITA tanpa menandainya berisi data', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-31T17:00:00Z'));
  pool.query.mockResolvedValue({ rows: [] });
  const report = await Report.getMonthlyRecap(null);
  expect(report).toMatchObject({ periods: [], latest_period: '2027-01', summary: { bulan: 1, tahun: 2027 } });
});

test('perbandingan bulanan mempertahankan bulan bernilai nol dan tanggal lintas tahun', async () => {
  pool.query.mockResolvedValueOnce({ rows: [
    { periode: '2027-01', hari: 1, nilai: '0' },
    { periode: '2026-12', hari: 31, nilai: '94000000.50' },
  ] });
  const result = await Analytics.getMonthlyComparison(7);
  expect(pool.query.mock.calls[0][1]).toEqual([7]);
  expect(result).toEqual([
    { periode: '2027-01', hari: 1, nilai: 0 },
    { periode: '2026-12', hari: 31, nilai: 94000000.5 },
  ]);
});

test('perbandingan gabungan tanpa data mengembalikan daftar kosong', async () => {
  pool.query.mockResolvedValueOnce({ rows: [] });
  const res = { json: jest.fn() };
  await require('../controllers/analyticsController').getMonthlyComparison({ query: {} }, res);
  expect(pool.query.mock.calls[0][1]).toEqual([]);
  expect(res.json).toHaveBeenCalledWith({ success: true, data: [] });
});

test.each(['0', 'abc', '2.5', ['1', '2'], '2147483648'])('tolak ID cabang tidak valid pada perbandingan (%p)', async outlet_id => {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  await require('../controllers/analyticsController').getMonthlyComparison({ query: { outlet_id } }, res);
  expect(res.status).toHaveBeenCalledWith(400);
  expect(pool.query).not.toHaveBeenCalled();
});
