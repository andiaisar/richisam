// Regresi untuk dua perbaikan:
// 1. harga_snapshot benar-benar menjadi snapshot (tidak ditimpa harga master terbaru).
// 2. Jenis laporan defect (RETUR / BUANG / RUSAK) tersimpan di kolom action.
const fs = require('fs');
const path = require('path');

jest.mock('../config/db', () => {
  const mClient = { query: jest.fn(), release: jest.fn() };
  return { connect: jest.fn(() => mClient), query: jest.fn() };
});
jest.mock('../services/auditService', () => ({ logAction: jest.fn() }));
jest.mock('../services/notificationService', () => ({
  notifyPusat: jest.fn(), notifyOutlet: jest.fn(), checkParStock: jest.fn(),
}));

const pool = require('../config/db');
const OpnameService = require('../services/opnameService');
const DefectService = require('../services/defectService');
const ReportService = require('../services/reportService');
const MutationService = require('../services/mutationService');
const defectController = require('../controllers/defectController');

const mockRes = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('harga_snapshot sebagai snapshot harga', () => {
  let client;
  beforeEach(() => {
    jest.clearAllMocks();
    client = pool.connect();
    pool.query.mockResolvedValue({ rows: [] });
  });

  test('sinkronisasi opname hanya menyentuh dokumen DRAFT', async () => {
    await OpnameService.syncOpnameSnapshots();
    await OpnameService.syncOpnameSnapshots(7);
    const updates = pool.query.mock.calls.map((c) => c[0]).filter((q) => q.includes('UPDATE stock_opname_items'));
    expect(updates.length).toBe(4);
    for (const q of updates) expect(q).toMatch(/status = 'DRAFT'/);
  });

  test('finalisasi opname mengunci harga_snapshot sebelum status menjadi FINAL', async () => {
    client.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ outlet_id: 1, status: 'DRAFT' }] }) // opname
      .mockResolvedValueOnce({ rows: [{ product_id: 1, qty_fisik: 10, selisih: 0, alasan: null }] }) // items
      .mockResolvedValueOnce({ rows: [] }) // asset items
      .mockResolvedValue({});
    await OpnameService.finalizeOpname(3, false, 1);
    const sqls = client.query.mock.calls.map((c) => c[0]);
    const lockIdx = sqls.findIndex((q) => q.includes('UPDATE stock_opname_items') && q.includes('harga_snapshot = p.harga'));
    const finalIdx = sqls.findIndex((q) => q.includes('UPDATE stock_opnames SET status'));
    expect(lockIdx).toBeGreaterThan(-1);
    expect(lockIdx).toBeLessThan(finalIdx);
  });

  test('rekap bulanan hanya melengkapi harga_snapshot yang kosong, tidak menimpa', async () => {
    jest.spyOn(MutationService, 'healAccidentalMassZeroMutations').mockResolvedValue();
    jest.spyOn(OpnameService, 'syncOpnameSnapshots').mockResolvedValue();
    await ReportService.getMonthlyRecap(1, 11, 2026).catch(() => {});
    const q = pool.query.mock.calls.map((c) => c[0]).find((s) => s.includes('UPDATE stock_mutations'));
    expect(q).toMatch(/harga_snapshot IS NULL/);
    expect(q).not.toMatch(/IS DISTINCT FROM/);
  });

  test('setiap INSERT stock_mutations di service merekam harga_snapshot', () => {
    const dir = path.join(__dirname, '..', 'services');
    for (const f of fs.readdirSync(dir)) {
      const src = fs.readFileSync(path.join(dir, f), 'utf8');
      const inserts = src.match(/INSERT INTO stock_mutations[\s\S]*?`/g) || [];
      for (const q of inserts) expect({ file: f, ok: q.includes('harga_snapshot') }).toEqual({ file: f, ok: true });
    }
  });
});

describe('Jenis laporan defect', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    pool.query.mockResolvedValue({ rows: [{ id: 1 }] });
  });

  test('reportDefect menyimpan jenis ke kolom action', async () => {
    await DefectService.reportDefect(2, 5, 3, 'Kemasan sobek', '', 9, 'RUSAK');
    const [sql, params] = pool.query.mock.calls[0];
    expect(sql).toMatch(/INSERT INTO defect_reports \([^)]*action\)/);
    expect(params[6]).toBe('RUSAK');
  });

  test('daftar defect mengembalikan jenis sebagai tipe', async () => {
    pool.query.mockResolvedValueOnce({ rows: [{ count: '0' }] }).mockResolvedValueOnce({ rows: [] });
    await DefectService.getDefects(1, 10);
    expect(pool.query.mock.calls.every((c) => /d\.action AS tipe/.test(c[0]))).toBe(true);
  });

  test('controller meneruskan jenis yang dipilih ke service', async () => {
    const spy = jest.spyOn(DefectService, 'reportDefect').mockResolvedValue({ id: 1 });
    const res = mockRes();
    await defectController.reportDefect(
      { body: { product_id: '5', qty: '2', tipe: 'BUANG', deskripsi: 'Basi' }, user: { id: 9, role: 'STAF_CABANG', outlet_id: 2 } },
      res
    );
    expect(spy).toHaveBeenCalledWith(2, 5, 2, 'Basi', '', 9, 'BUANG');
    expect(res.status).toHaveBeenCalledWith(201);
  });

  test('controller menolak jenis di luar RETUR / BUANG / RUSAK', async () => {
    const spy = jest.spyOn(DefectService, 'reportDefect');
    const res = mockRes();
    await defectController.reportDefect(
      { body: { product_id: '5', qty: '2', tipe: 'HILANG' }, user: { id: 9, role: 'STAF_CABANG', outlet_id: 2 } },
      res
    );
    expect(res.status).toHaveBeenCalledWith(400);
    expect(spy).not.toHaveBeenCalled();
  });
});
