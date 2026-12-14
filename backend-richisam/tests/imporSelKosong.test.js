// Impor Excel: sel SAK yang kosong berarti shift tersebut belum dicatat, bukan stok habis (0).
// Sebelumnya sel kosong dibaca 0 sehingga satu kolom shift yang belum diisi membuat seluruh
// bahan tercatat habis (Keluar = SAW).
jest.mock('../config/db', () => {
  const mClient = { query: jest.fn(), release: jest.fn() };
  return { connect: jest.fn(() => mClient), query: jest.fn() };
});

const ExcelJS = require('exceljs');
const pool = require('../config/db');
const ImportService = require('../services/importService');

const buatBerkas = async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('TANGGAL 1');
  // Baris 1–3 adalah judul; data mulai baris 4. Kolom B = nama barang.
  // MIDNIGHT: E (Masuk), F (SAK) | PAGI: J, K | SORE: O, P
  const gula = ws.getRow(4);
  gula.getCell(2).value = 'Gula Pasir';
  gula.getCell(5).value = 2;   // Masuk MIDNIGHT
  gula.getCell(6).value = 9;   // SAK MIDNIGHT
  gula.getCell(11).value = 0;  // SAK PAGI diisi 0 secara eksplisit (benar-benar habis)
  // Kolom SORE dibiarkan kosong (belum dicatat)

  const tepung = ws.getRow(5);
  tepung.getCell(2).value = 'Tepung';
  tepung.getCell(6).value = '7'; // angka berbentuk teks tetap dibaca
  // Kolom PAGI & SORE kosong

  return wb.xlsx.writeBuffer();
};

describe('Impor mutasi dari Excel', () => {
  test('sel SAK kosong dilewati, sedangkan 0 yang diisi tetap dicatat', async () => {
    pool.query.mockResolvedValueOnce({ rows: [{ id: 7, nama_lower: 'gula pasir' }, { id: 8, nama_lower: 'tepung' }] });
    const client = pool.connect();
    client.query.mockReset();
    client.query.mockImplementation(async (sql) => {
      if (sql.includes('FROM stocks WHERE outlet_id')) return { rows: [{ product_id: 7, qty_current: 10 }, { product_id: 8, qty_current: 7 }] };
      return { rows: [] };
    });

    const report = await ImportService.parseAndImport(await buatBerkas(), 2, 1, true, 12, 2026);

    // Gula: MIDNIGHT + PAGI (SAK 0 eksplisit) = 2 mutasi; Tepung: hanya MIDNIGHT = 1 mutasi.
    // Tanpa perbaikan, kolom kosong ikut dihitung sebagai 0 (6 mutasi) sehingga bahan tercatat habis.
    expect(report.total_mutations_generated).toBe(3);
    expect(report.negative_k_rows).toHaveLength(0);
  });
});
