// Finalisasi stok opname dengan penyesuaian: selisih dicatat sebagai mutasi shift berjalan
// (kekurangan = Keluar, kelebihan = Masuk) sehingga SAK = hasil hitung fisik dan tidak
// tertimpa kembali ketika mutasi berikutnya disimpan.
jest.mock('../config/db', () => {
  const mClient = { query: jest.fn(), release: jest.fn() };
  return { connect: jest.fn(() => mClient), query: jest.fn() };
});
jest.mock('../services/notificationService', () => ({
  notifyPusat: jest.fn(), notifyOutlet: jest.fn(), checkParStock: jest.fn(),
}));
jest.mock('../utils/shiftClock', () => ({
  currentShift: () => ({ tanggal: '2026-12-07', shift: 'PAGI' }),
  APP_TIMEZONE: 'Asia/Makassar',
}));

const pool = require('../config/db');
const OpnameService = require('../services/opnameService');
const NotificationService = require('../services/notificationService');

const OUTLET = 2;
const PRODUK = 7;

/**
 * Basis data tiruan berdasarkan isi perintah SQL.
 * kondisi.mutasiShiftIni : baris mutasi shift berjalan (atau null bila belum ada)
 * kondisi.sakSebelumnya  : SAK shift sebelumnya (atau null)
 * kondisi.shiftDikunci   : apakah shift berjalan sudah ditutup
 */
const siapkanDb = (client, { item, mutasiShiftIni = null, sakSebelumnya = null, shiftDikunci = false }) => {
  let barisTerakhir = mutasiShiftIni ? { ...mutasiShiftIni } : null;
  client.query.mockImplementation(async (sql, params) => {
    if (sql.includes('FROM stock_opnames WHERE id')) return { rows: [{ id: 5, outlet_id: OUTLET, status: 'DRAFT' }] };
    if (sql.includes('FROM stock_opname_items WHERE opname_id')) return { rows: [item] };
    if (sql.includes('FROM asset_opname_items')) return { rows: [] };
    if (sql.includes('FROM shift_closings')) return { rows: shiftDikunci ? [{ 1: 1 }] : [] };
    if (sql.includes('SELECT id, saw, masuk, keluar, sak FROM stock_mutations')) return { rows: mutasiShiftIni ? [mutasiShiftIni] : [] };
    if (sql.trim().startsWith('SELECT sak FROM stock_mutations')) {
      return { rows: sakSebelumnya === null ? [] : [{ sak: sakSebelumnya }] };
    }
    if (sql.includes('UPDATE stock_mutations SET masuk')) {
      barisTerakhir = { ...barisTerakhir, masuk: params[0], keluar: params[1], sak: params[2] };
      return { rows: [] };
    }
    if (sql.includes('INSERT INTO stock_mutations')) {
      barisTerakhir = { id: 99, saw: params[4], masuk: params[5], keluar: params[6], sak: params[7] };
      return { rows: [] };
    }
    if (sql.includes('ORDER BY tanggal ASC')) {
      // _resyncFollowingShifts: hanya ada shift berjalan
      return { rows: barisTerakhir ? [{ ...barisTerakhir, tgl: '2026-12-07', shift: 'PAGI', sumber_masuk: 'MANUAL' }] : [] };
    }
    return { rows: [] };
  });
};

const cariPanggilan = (client, potongan) =>
  client.query.mock.calls.filter(c => typeof c[0] === 'string' && c[0].includes(potongan));

describe('Finalisasi stok opname dengan penyesuaian', () => {
  let client;
  beforeEach(() => {
    client = pool.connect();
    client.query.mockReset();
    jest.clearAllMocks();
  });

  test('kekurangan fisik dicatat sebagai Keluar pada mutasi shift berjalan dan SAK = fisik', async () => {
    siapkanDb(client, {
      item: { product_id: PRODUK, qty_sistem: 10, qty_fisik: 8, selisih: -2, alasan: 'Tumpah saat penyimpanan' },
      mutasiShiftIni: { id: 70, saw: 10, masuk: 0, keluar: 0, sak: 10 },
    });

    await OpnameService.finalizeOpname(5, true, 1);

    const [update] = cariPanggilan(client, 'UPDATE stock_mutations SET masuk');
    expect(update[1]).toEqual([0, 2, 8, 70]); // masuk tetap, keluar +2, SAK = 8
    const [saldo] = cariPanggilan(client, 'INSERT INTO stocks');
    expect(saldo[1]).toEqual([OUTLET, PRODUK, 8]);
    expect(cariPanggilan(client, 'UPDATE stocks SET qty_current')).toHaveLength(0);
    expect(cariPanggilan(client, "UPDATE stock_opnames SET status")).toHaveLength(1);
    expect(NotificationService.checkParStock).toHaveBeenCalledWith(OUTLET, PRODUK);
  });

  test('kelebihan fisik tanpa mutasi shift berjalan dibuatkan baris baru (Masuk = kelebihan)', async () => {
    siapkanDb(client, {
      item: { product_id: PRODUK, qty_sistem: 10, qty_fisik: 13, selisih: 3, alasan: 'Salah catat masuk' },
      sakSebelumnya: 10,
    });

    await OpnameService.finalizeOpname(5, true, 1);

    const [insert] = cariPanggilan(client, 'INSERT INTO stock_mutations');
    // [product, outlet, tanggal, shift, saw, masuk, keluar, sak, user]
    expect(insert[1]).toEqual([PRODUK, OUTLET, '2026-12-07', 'PAGI', 10, 3, 0, 13, 1]);
    const [saldo] = cariPanggilan(client, 'INSERT INTO stocks');
    expect(saldo[1]).toEqual([OUTLET, PRODUK, 13]);
  });

  test('shift berjalan yang sudah dikunci membatalkan finalisasi', async () => {
    siapkanDb(client, {
      item: { product_id: PRODUK, qty_sistem: 10, qty_fisik: 8, selisih: -2, alasan: 'Tumpah' },
      mutasiShiftIni: { id: 70, saw: 10, masuk: 0, keluar: 0, sak: 10 },
      shiftDikunci: true,
    });

    await expect(OpnameService.finalizeOpname(5, true, 1)).rejects.toThrow(/sudah ditutup & dikunci/);
    expect(cariPanggilan(client, 'ROLLBACK')).toHaveLength(1);
    expect(cariPanggilan(client, 'UPDATE stock_mutations')).toHaveLength(0);
  });

  test('finalisasi tanpa penyesuaian tidak mengubah mutasi maupun saldo', async () => {
    siapkanDb(client, {
      item: { product_id: PRODUK, qty_sistem: 10, qty_fisik: 8, selisih: -2, alasan: 'Tumpah' },
      mutasiShiftIni: { id: 70, saw: 10, masuk: 0, keluar: 0, sak: 10 },
    });

    await OpnameService.finalizeOpname(5, false, 1);

    expect(cariPanggilan(client, 'stock_mutations')).toHaveLength(0);
    expect(cariPanggilan(client, 'INSERT INTO stocks')).toHaveLength(0);
    expect(cariPanggilan(client, "UPDATE stock_opnames SET status")).toHaveLength(1);
  });
});
