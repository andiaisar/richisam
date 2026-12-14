// Tiket susulan (backorder): sisa permintaan = diminta - diterima, termasuk saat CK hanya mengirim sebagian.
jest.mock('../config/db', () => {
  const mClient = { query: jest.fn(), release: jest.fn() };
  return { connect: jest.fn(() => mClient), query: jest.fn() };
});
jest.mock('../services/notificationService', () => ({
  notifyPusat: jest.fn(), notifyOutlet: jest.fn(), checkParStock: jest.fn(),
}));

const pool = require('../config/db');
const RequestService = require('../services/requestService');
const NotificationService = require('../services/notificationService');

const staf = { id: 4, role: 'STAF_CABANG', outlet_id: 2 };
const parent = (extra = {}) => ({ id: 7, kode_tiket: 'REQ-7', outlet_id: 2, status: 'SELESAI', ada_selisih: false, catatan: null, ...extra });

describe('Tiket susulan (backorder)', () => {
  let client;
  beforeEach(() => {
    jest.clearAllMocks();
    client = pool.connect();
  });

  test('pengiriman sebagian yang diterima lengkap tetap dapat diajukan susulan untuk sisanya', async () => {
    client.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [parent()] }) // tiket utama
      .mockResolvedValueOnce({ rows: [ // diminta 10, dikirim 6, diterima 6 -> sisa 4
        { product_id: 5, product_name: 'GULA', qty_diminta: 10, qty_dikirim: 6, qty_diterima: 6 },
        { product_id: 8, product_name: 'TEPUNG', qty_diminta: 3, qty_dikirim: 3, qty_diterima: 3 },
      ] })
      .mockResolvedValueOnce({ rows: [{ id: 99, kode_tiket: 'REQ-SUSULAN-1', outlet_id: 2 }] }) // tiket baru
      .mockResolvedValue({ rows: [{ nama: 'Outlet Alauddin' }] });

    const t = await RequestService.createBackorderTicket(7, staf);
    expect(t.id).toBe(99);
    const itemInserts = client.query.mock.calls.filter((c) => c[0].includes('INSERT INTO restock_ticket_items'));
    expect(itemInserts).toHaveLength(1);
    expect(itemInserts[0][1].slice(0, 3)).toEqual([99, 5, 4]);
    expect(NotificationService.notifyPusat).toHaveBeenCalled();
    expect(client.query.mock.calls.some((c) => c[0] === 'COMMIT')).toBe(true);
  });

  test('tiket yang sudah punya tiket susulan ditolak', async () => {
    client.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [parent({ catatan: ' [Telah dibuat pengiriman susulan: REQ-SUSULAN-1]' })] })
      .mockResolvedValue({});
    await expect(RequestService.createBackorderTicket(7, staf)).rejects.toThrow('sudah pernah dibuat');
    expect(client.query.mock.calls.some((c) => c[0].includes('INSERT INTO restock_tickets'))).toBe(false);
  });

  test('tiket yang belum SELESAI ditolak', async () => {
    client.query
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [parent({ status: 'DIKIRIM' })] })
      .mockResolvedValue({});
    await expect(RequestService.createBackorderTicket(7, staf)).rejects.toThrow('SELESAI');
  });

  test('tiket tanpa sisa permintaan ditolak', async () => {
    client.query
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [parent()] })
      .mockResolvedValueOnce({ rows: [{ product_id: 5, qty_diminta: 4, qty_dikirim: 4, qty_diterima: 4 }] })
      .mockResolvedValue({});
    await expect(RequestService.createBackorderTicket(7, staf)).rejects.toThrow('Tidak ada barang susulan');
  });
});
