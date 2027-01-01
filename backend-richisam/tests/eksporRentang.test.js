jest.mock('../config/db', () => ({ query: jest.fn() }));
const ExcelJS = require('exceljs');
const pool = require('../config/db');
const { exportMutationsExcel } = require('../controllers/reportController');

const run = async (query, user = { role: 'OWNER' }) => {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn(), send: jest.fn(), setHeader: jest.fn() };
  await exportMutationsExcel({ query, user }, res);
  return res;
};
afterEach(() => pool.query.mockReset());

test.each([
  ['2026-11-30', '2026-12-01', '5'],
  ['2026-12-31', '2026-12-31', undefined],
  ['2028-02-29', '2028-03-01', '1'],
])('file Excel memuat saldo numerik untuk %s hingga %s', async (start_date, end_date, outlet_id) => {
  pool.query.mockResolvedValueOnce({ rows: [{
    outlet_name: 'Hamzy', product_name: 'Ayam', product_code: 'PRD-001', satuan: 'ekor',
    saw_awal: 3, total_masuk: '26', total_keluar: '20', sak_akhir: 9,
  }] });
  const res = await run({ start_date, end_date, outlet_id });
  expect(pool.query.mock.calls[0][1]).toEqual([start_date, end_date, outlet_id ? Number(outlet_id) : null]);
  expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const workbook = await new ExcelJS.Workbook().xlsx.load(res.send.mock.calls[0][0]);
  const sheet = workbook.getWorksheet('Laporan Mutasi');
  expect(sheet.rowCount).toBe(2);
  expect(sheet.getRow(2).values.slice(1)).toEqual([1, 'Hamzy', 'Ayam', 3, 26, 20, 9, 'ekor', 'PRD-001']);
  expect(sheet.getCell('B1').note).toContain(start_date);
  expect(sheet.getCell('B1').note).toContain(end_date);
});

test.each([
  ['2026-12-01', '2026-11-30', '1'],
  ['2026-02-29', '2026-03-01', '1'],
  ['2026-11-01', undefined, '1'],
  ['2026-11-01', '2026-12-01', '0'],
  ['2026-11-01', '2026-12-01', '5xyz'],
])('permintaan tanggal atau cabang tidak valid ditolak (%s, %s, %s)', async (start_date, end_date, outlet_id) => {
  const res = await run({ start_date, end_date, outlet_id });
  expect(res.status).toHaveBeenCalledWith(400);
  expect(pool.query).not.toHaveBeenCalled();
});

test('staf tetap dibatasi cabangnya dan tidak mengunduh file kosong', async () => {
  pool.query.mockResolvedValueOnce({ rows: [] });
  const res = await run({ start_date: '2026-01-01', end_date: '2026-01-03', outlet_id: '5' },
    { role: 'STAF_CABANG', outlet_id: 7 });
  expect(pool.query.mock.calls[0][1][2]).toBe(7);
  expect(res.status).toHaveBeenCalledWith(422);
  expect(res.send).not.toHaveBeenCalled();
});
