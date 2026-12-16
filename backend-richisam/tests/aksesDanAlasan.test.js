// Batas akses per lokasi tugas dan kewajiban alasan pada tindakan pengawasan.
jest.mock('../config/db', () => {
  const mClient = { query: jest.fn(), release: jest.fn() };
  return { connect: jest.fn(() => mClient), query: jest.fn() };
});
jest.mock('../services/notificationService', () => ({
  notifyPusat: jest.fn(), notifyOutlet: jest.fn(), checkParStock: jest.fn(),
}));
jest.mock('../services/auditService', () => ({ logAction: jest.fn() }));

const pool = require('../config/db');
const { enforceOutletScope, boundOutletId } = require('../middlewares/authMiddleware');
const transferController = require('../controllers/transferController');
const TransferService = require('../services/transferService');
const shiftController = require('../controllers/shiftController');
const mutationController = require('../controllers/mutationController');
const ShiftService = require('../services/shiftService');
const DefectService = require('../services/defectService');
const MutationService = require('../services/mutationService');

const mockRes = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

const stafCK = { id: 3, role: 'ADMIN_GUDANG', outlet_id: 1 };
const adminPusat = { id: 1, role: 'ADMIN_PUSAT', outlet_id: null, nama: 'Admin' };

describe('Lokasi tugas Staf CK', () => {
  afterEach(() => jest.restoreAllMocks());

  test('lokasi tugas: Staf Outlet = cabangnya, Staf CK = Gudang Pusat, Admin/Owner = bebas', () => {
    expect(boundOutletId({ role: 'STAF_CABANG', outlet_id: 3 })).toBe(3);
    expect(boundOutletId({ role: 'ADMIN_GUDANG', outlet_id: 1 })).toBe(1);
    expect(boundOutletId({ role: 'ADMIN_GUDANG', outlet_id: null })).toBe(1);
    expect(boundOutletId({ role: 'ADMIN_PUSAT', outlet_id: null })).toBeNull();
    expect(boundOutletId({ role: 'OWNER', outlet_id: null })).toBeNull();
  });

  test('pencatatan oleh Staf CK selalu diarahkan ke Gudang Pusat', () => {
    const req = { user: stafCK, method: 'POST', baseUrl: '/api/mutations', originalUrl: '/api/mutations', body: { outlet_id: 3 }, query: {} };
    const next = jest.fn();
    enforceOutletScope(req, mockRes(), next);
    expect(req.body.outlet_id).toBe(1);
    expect(next).toHaveBeenCalled();
  });

  test('Staf CK tetap dapat memantau data cabang (GET) dan melayani tiket semua cabang', () => {
    const getReq = { user: stafCK, method: 'GET', baseUrl: '/api/defects', originalUrl: '/api/defects?outlet_id=3', body: {}, query: { outlet_id: '3' } };
    enforceOutletScope(getReq, mockRes(), jest.fn());
    expect(getReq.query.outlet_id).toBe('3');

    const ticketReq = { user: stafCK, method: 'POST', baseUrl: '/api/requests', originalUrl: '/api/requests/emergency', body: { outlet_id: 3 }, query: {} };
    enforceOutletScope(ticketReq, mockRes(), jest.fn());
    expect(ticketReq.body.outlet_id).toBe(3);
  });

  test.each([
    ['Admin Gudang memakai lokasi tugas', { ...stafCK, outlet_id: 2 }, '3', 2],
    ['Admin Gudang lama memakai lokasi CK', { ...stafCK, outlet_id: null }, undefined, 1],
    ['Admin Pusat memakai cabang pilihan', adminPusat, '3', '3'],
  ])('%s untuk form, riwayat, dan ringkasan mutasi', async (_label, user, outletId, expectedOutletId) => {
    const getForm = jest.spyOn(MutationService, 'getMutationForm').mockResolvedValue([]);
    const getHistory = jest.spyOn(MutationService, 'getMutations').mockResolvedValue([]);
    const getSummary = jest.spyOn(MutationService, 'getDailySummary').mockResolvedValue([]);
    const tanggal = '2026-12-16';
    const req = { user, query: { outlet_id: outletId, tanggal, shift: 'PAGI' } };

    await mutationController.getMutationForm(req, mockRes());
    await mutationController.getMutations(req, mockRes());
    await mutationController.getDailySummary(req, mockRes());

    expect(getForm).toHaveBeenCalledWith(Number(expectedOutletId), tanggal, 'PAGI');
    expect(getHistory).toHaveBeenCalledWith(undefined, undefined, expectedOutletId, tanggal, 'PAGI', undefined);
    expect(getSummary).toHaveBeenCalledWith(Number(expectedOutletId), tanggal);
  });

  test('koreksi mutasi cabang lain ditolak', async () => {
    const client = pool.connect();
    client.query.mockReset();
    client.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 50, outlet_id: 3, product_id: 7, shift: 'PAGI', tanggal_str: '2026-12-01' }] });
    await expect(MutationService.updateMutation(50, 1, 5, 4, 2)).rejects.toThrow(/tidak dapat mengubah mutasi cabang lain/);
  });
});

describe('Alasan wajib pada tindakan Admin Pusat', () => {
  test('penolakan transfer tanpa alasan ditolak (400)', async () => {
    const spy = jest.spyOn(TransferService, 'rejectTransfer').mockResolvedValue({});
    const res = mockRes();
    await transferController.rejectTransfer({ params: { kode_transfer: 'TRF-1' }, user: adminPusat, body: { rejection_reason: '   ' } }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  test('penolakan transfer dengan alasan diteruskan apa adanya', async () => {
    const spy = jest.spyOn(TransferService, 'rejectTransfer').mockResolvedValue({ kode_transfer: 'TRF-1' });
    const res = mockRes();
    await transferController.rejectTransfer({ params: { kode_transfer: 'TRF-1' }, user: adminPusat, body: { rejection_reason: 'Stok asal dibutuhkan' } }, res);
    expect(spy).toHaveBeenCalledWith('TRF-1', adminPusat, 'Stok asal dibutuhkan');
    spy.mockRestore();
  });

  test('buka kunci shift tanpa alasan ditolak (400)', async () => {
    const spy = jest.spyOn(ShiftService, 'unlockShift').mockResolvedValue({});
    const res = mockRes();
    await shiftController.unlockShift({ params: { id: '9' }, user: adminPusat, body: { reason: '' }, headers: {} }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  test('peninjauan defect mencatat Admin Pusat pada approved_by', async () => {
    const client = pool.connect();
    client.query.mockReset();
    client.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 8, product_id: 7, outlet_id: 2, qty: 1, status: 'BARU' }] })
      .mockResolvedValue({ rows: [{ id: 8, status: 'DITOLAK', nama: 'Gula' }] });
    await DefectService.processDefect(8, 'DITOLAK', adminPusat);
    const update = client.query.mock.calls.find(c => typeof c[0] === 'string' && c[0].includes('UPDATE defect_reports'));
    expect(update[0]).toMatch(/approved_by = \$3/);
    expect(update[1]).toEqual(['DITOLAK', 8, adminPusat.id]);
  });
});

describe('Wewenang khusus Admin Pusat pada kelola pengguna', () => {
  const UserService = require('../services/userService');
  const userController = require('../controllers/userController');
  const owner = { id: 2, role: 'OWNER', outlet_id: null };

  afterEach(() => jest.restoreAllMocks());

  test('Owner tidak dapat membuat akun Admin Pusat', async () => {
    jest.spyOn(UserService, 'getUserByUsername').mockResolvedValue(null);
    const create = jest.spyOn(UserService, 'createUser').mockResolvedValue({ id: 99 });
    const res = mockRes();
    await userController.createUser({ user: owner, body: { nama: 'Admin Baru', username: 'adminbaru', password: 'rahasia123', role: 'ADMIN_PUSAT' } }, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(create).not.toHaveBeenCalled();
  });

  test('Owner tidak dapat mengubah peran akunnya sendiri', async () => {
    jest.spyOn(UserService, 'getUserById').mockResolvedValue({ id: 2, role: 'OWNER' });
    const update = jest.spyOn(UserService, 'updateUser').mockResolvedValue({});
    const res = mockRes();
    await userController.updateUser({ user: owner, params: { id: '2' }, body: { nama: 'Owner', role: 'ADMIN_PUSAT' } }, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(update).not.toHaveBeenCalled();
  });

  test('Owner tidak dapat me-reset password akun Admin Pusat', async () => {
    jest.spyOn(UserService, 'getUserById').mockResolvedValue({ id: 1, role: 'ADMIN_PUSAT' });
    const reset = jest.spyOn(UserService, 'resetPassword').mockResolvedValue({});
    const res = mockRes();
    await userController.resetPassword({ user: owner, params: { id: '1' }, body: { password: 'rahasia123' } }, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(reset).not.toHaveBeenCalled();
  });

  test('Admin Pusat tetap dapat membuat akun Admin Pusat', async () => {
    jest.spyOn(UserService, 'getUserByUsername').mockResolvedValue(null);
    const create = jest.spyOn(UserService, 'createUser').mockResolvedValue({ id: 99 });
    const res = mockRes();
    await userController.createUser({ user: adminPusat, body: { nama: 'Admin Baru', username: 'adminbaru', password: 'rahasia123', role: 'ADMIN_PUSAT' } }, res);
    expect(create).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(201);
  });
});
