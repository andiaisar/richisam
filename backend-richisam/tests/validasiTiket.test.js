// Validasi server pada alur tiket permintaan: urutan status, batas jumlah kirim/terima,
// catatan selisih, dan larangan bahan ganda dalam satu tiket.
jest.mock('../config/db', () => {
  const mClient = { query: jest.fn(), release: jest.fn() };
  return { connect: jest.fn(() => mClient), query: jest.fn() };
});
jest.mock('../services/notificationService', () => ({
  notifyPusat: jest.fn(), notifyOutlet: jest.fn(), checkParStock: jest.fn(),
}));

const pool = require('../config/db');
const RequestService = require('../services/requestService');
const requestController = require('../controllers/requestController');

const stafCK = { id: 3, role: 'ADMIN_GUDANG', outlet_id: 1 };
const stafOutlet = { id: 5, role: 'STAF_CABANG', outlet_id: 2 };

const mockRes = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

const stokDiubah = (client) =>
  client.query.mock.calls.some(c => typeof c[0] === 'string' && (c[0].includes('UPDATE stocks') || c[0].includes('INSERT INTO stock_mutations')));

describe('Validasi server tiket permintaan', () => {
  let client;
  beforeEach(() => {
    client = pool.connect();
    client.query.mockReset();
    jest.clearAllMocks();
  });

  test('tiket DIAJUKAN tidak boleh langsung DIKIRIM tanpa DIPROSES', async () => {
    client.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 30, kode_tiket: 'REQ-30', outlet_id: 2, status: 'DIAJUKAN' }] });

    await expect(RequestService.updateStatus(30, 'DIKIRIM', undefined, stafCK, [{ id: 1, qty_dikirim: 2 }]))
      .rejects.toThrow(/diproses \(DIPROSES\) terlebih dahulu/);
    expect(stokDiubah(client)).toBe(false);
  });

  test('jumlah kirim tidak boleh melebihi jumlah yang diminta cabang', async () => {
    client.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 31, kode_tiket: 'REQ-31', outlet_id: 2, status: 'DIPROSES' }] })
      .mockResolvedValueOnce({ rows: [{ id: 1, product_id: 7, qty_diminta: 5, nama: 'Gula Pasir' }] });

    await expect(RequestService.updateStatus(31, 'DIKIRIM', undefined, stafCK, [{ id: 1, product_id: 7, qty_dikirim: 8 }]))
      .rejects.toThrow(/melebihi jumlah yang diminta/);
    expect(stokDiubah(client)).toBe(false);
  });

  test('jumlah diterima tidak boleh melebihi jumlah yang dikirim', async () => {
    client.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 32, kode_tiket: 'REQ-32', outlet_id: 2, status: 'DIKIRIM' }] })
      .mockResolvedValueOnce({ rows: [{ id: 1, product_id: 7, qty_diminta: 5, qty_dikirim: 5 }] });

    await expect(RequestService.updateStatus(32, 'SELESAI', undefined, stafOutlet, [{ id: 1, product_id: 7, qty_diterima: 9 }]))
      .rejects.toThrow(/tidak boleh melebihi jumlah yang dikirim/);
    expect(stokDiubah(client)).toBe(false);
  });

  test('penerimaan kurang dari jumlah dikirim wajib disertai catatan selisih', async () => {
    client.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 33, kode_tiket: 'REQ-33', outlet_id: 2, status: 'DIKIRIM' }] })
      .mockResolvedValueOnce({ rows: [{ id: 1, product_id: 7, qty_diminta: 5, qty_dikirim: 5 }] });

    await expect(RequestService.updateStatus(33, 'SELESAI', undefined, stafOutlet, [{ id: 1, product_id: 7, qty_diterima: 3, catatan: '  ' }]))
      .rejects.toThrow(/Catatan selisih wajib diisi/);
    expect(stokDiubah(client)).toBe(false);
  });

  test('penerimaan kurang dari jumlah dikirim diterima bila catatan diisi, dan stok cabang hanya bertambah sesuai fisik', async () => {
    client.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 34, kode_tiket: 'REQ-34', outlet_id: 2, status: 'DIKIRIM' }] })
      .mockResolvedValueOnce({ rows: [{ id: 1, product_id: 7, qty_diminta: 5, qty_dikirim: 5 }] })
      .mockResolvedValueOnce({}) // UPDATE restock_ticket_items (qty_diterima, catatan)
      .mockResolvedValueOnce({ rows: [{ sak: 10 }] }) // mutasi terakhir cabang
      .mockResolvedValueOnce({}) // INSERT mutasi cabang
      .mockResolvedValueOnce({}) // UPDATE stocks cabang
      .mockResolvedValueOnce({ rows: [{ id: 34, status: 'SELESAI', ada_selisih: true }] }) // UPDATE status tiket
      .mockResolvedValue({ rows: [] });

    const hasil = await RequestService.updateStatus(34, 'SELESAI', undefined, stafOutlet, [{ id: 1, product_id: 7, qty_diterima: 3, catatan: '2 pcs rusak di jalan' }]);
    expect(hasil.status).toBe('SELESAI');
    const updateStok = client.query.mock.calls.find(c => typeof c[0] === 'string' && c[0].includes('UPDATE stocks'));
    expect(updateStok[1]).toEqual([13, 2, 7]);
  });

  test('bahan yang sama tidak boleh muncul dua kali dalam satu tiket', async () => {
    const req = { body: { items: [{ product_id: 7, qty_requested: 2 }, { product_id: 7, qty_requested: 3 }] }, user: stafOutlet };
    const res = mockRes();
    await requestController.createRequest(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json.mock.calls[0][0].message).toMatch(/tidak boleh dipilih lebih dari satu kali/);
  });
});
