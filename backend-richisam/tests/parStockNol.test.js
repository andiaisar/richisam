// Peringatan par stock: muncul saat stok mencapai atau berada di bawah batas minimum.
// Batas 0 berarti par stock belum diatur (misalnya produk atau cabang baru), sehingga tidak memicu peringatan.
jest.mock('../config/db', () => {
  const mClient = { query: jest.fn(), release: jest.fn() };
  return { connect: jest.fn(() => mClient), query: jest.fn() };
});

const pool = require('../config/db');
const NotificationService = require('../services/notificationService');

const notifikasiDibuat = (client) =>
  client.query.mock.calls.some(c => typeof c[0] === 'string' && c[0].includes('INSERT INTO notifications'));

describe('Peringatan par stock', () => {
  let client;
  beforeEach(() => {
    client = pool.connect();
    client.query.mockReset();
    jest.clearAllMocks();
  });

  const siapkanStok = (qty_current, min_qty) => {
    client.query
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ qty_current, min_qty, product_name: 'Gula Pasir', outlet_name: 'Cabang BTP' }] })
      .mockResolvedValue({ rows: [{ id: 1 }] });
  };

  test.each([
    ['stok di bawah batas', 3, 5, true],
    ['stok tepat sama dengan batas', 5, 5, true],
    ['stok di atas batas', 6, 5, false],
    ['batas 0 dengan stok 0 (par stock belum diatur)', 0, 0, false],
  ])('%s', async (_label, qty, min, harusMuncul) => {
    siapkanStok(qty, min);
    await NotificationService.checkParStock(3, 7);
    expect(notifikasiDibuat(client)).toBe(harusMuncul);
  });
});
