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
