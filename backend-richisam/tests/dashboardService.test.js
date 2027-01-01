const ReportService = require('../services/reportService');
const AnalyticsService = require('../services/analyticsService');
const StockService = require('../services/stockService');
const pool = require('../config/db');

jest.mock('../config/db', () => ({
  connect: jest.fn(),
  query: jest.fn(),
}));

describe('Dashboard Data Testing (ReportService & AnalyticsService)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('ReportService.getDashboardStats', () => {
    it('Harus mengembalikan data KPI Dashboard Outlet Alauddin (outlet_id = 2) secara akurat dengan fallback periode aktif', async () => {
      pool.query
        // 1. cabangRes
        .mockResolvedValueOnce({ rows: [{ count: '1' }] })
        // 2. produkRes
        .mockResolvedValueOnce({ rows: [{ count: '69' }] })
        // 3. parRes (stok <= min_qty & p.is_active = true)
        .mockResolvedValueOnce({ rows: [{ count: '14' }] })
        // 4. defectRes
        .mockResolvedValueOnce({ rows: [{ total: '3' }] })
        // 5. assetRes
        .mockResolvedValueOnce({
          rows: [{ total_unit: '39', total_baik: '38', total_rusak: '1', total_jenis_terdata: '15' }],
        })
        // 6. stockValRes
        .mockResolvedValueOnce({
          rows: [{ total_nilai_persediaan: '37277000', total_unit_stok: '22972' }],
        })
        // 7. mutMonthRes
        .mockResolvedValueOnce({
          rows: [{
            total_masuk_bulan_ini: '28',
            total_keluar_bulan_ini: '77',
            nilai_pemakaian_bulan_ini: '2459000',
            active_month: 10,
            active_year: 2026,
          }],
        })
        // 8. reqSummaryRes
        .mockResolvedValueOnce({
          rows: [{
            total_aktif: '1',
            total_diajukan: '1',
            total_diproses: '0',
            total_dikirim: '0',
            total_selesai_bulan_ini: '2',
          }],
        })
        // 9. opnameSummaryRes
        .mockResolvedValueOnce({
          rows: [{
            total_final_bulan_ini: '1',
            total_draft_aktif: '0',
            shift_closed_hari_ini: '2',
          }],
        })
        // 10. branchPerfRes
        .mockResolvedValueOnce({
          rows: [
            {
              id: 2,
              nama: 'Outlet Alauddin',
              tipe: 'CABANG',
              nilai_stok: '37277000',
              stok_kritis: '14',
              masuk_bulan_ini: '28',
              keluar_bulan_ini: '77',
              nilai_keluar_bulan_ini: '2459000',
              defect_bulan_ini: '3',
            },
          ],
        });

      const stats = await ReportService.getDashboardStats(2, null, null);

      // Membuka dashboard hanya membaca data: tidak ada mutasi yang diubah atau dihapus
      const penulisan = pool.query.mock.calls.filter(([sql]) => /\b(UPDATE|DELETE|INSERT)\b/i.test(sql));
      expect(penulisan).toHaveLength(0);
      expect(stats.total_cabang).toBe(1);
      expect(stats.total_produk).toBe(69);
      expect(stats.total_stok_menipis).toBe(14);
      expect(stats.total_defect_bulan_ini).toBe(3);
      expect(stats.total_nilai_persediaan).toBe(37277000);
      expect(stats.total_masuk_bulan_ini).toBe(28);
      expect(stats.total_keluar_bulan_ini).toBe(77);
      expect(stats.nilai_pemakaian_bulan_ini).toBe(2459000);
      expect(stats.active_period).toEqual({ bulan: 10, tahun: 2026 });
      expect(stats.assets).toEqual({
        total_unit: 39,
        total_baik: 38,
        total_rusak: 1,
        total_jenis: 15,
      });
      expect(stats.requests_summary.total_aktif).toBe(1);
      expect(stats.opname_summary.shift_closed_hari_ini).toBe(2);
      expect(stats.branch_performance).toHaveLength(1);
      expect(stats.branch_performance[0].nama).toBe('Outlet Alauddin');
    });

    it('Harus menggunakan filter bulan & tahun eksplisit jika dipilih pengguna di Dashboard', async () => {
      pool.query
        .mockResolvedValueOnce({ rows: [{ count: '2' }] })
        .mockResolvedValueOnce({ rows: [{ count: '69' }] })
        .mockResolvedValueOnce({ rows: [{ count: '15' }] })
        .mockResolvedValueOnce({ rows: [{ total: '0' }] })
        .mockResolvedValueOnce({ rows: [{ total_unit: '78', total_baik: '76', total_rusak: '2', total_jenis_terdata: '15' }] })
        .mockResolvedValueOnce({ rows: [{ total_nilai_persediaan: '95000000', total_unit_stok: '45000' }] })
        .mockResolvedValueOnce({
          rows: [{
            total_masuk_bulan_ini: '120',
            total_keluar_bulan_ini: '340',
            nilai_pemakaian_bulan_ini: '8500000',
            active_month: 10,
            active_year: 2026,
          }],
        })
        .mockResolvedValueOnce({ rows: [{}] })
        .mockResolvedValueOnce({ rows: [{}] })
        .mockResolvedValueOnce({ rows: [] });

      const stats = await ReportService.getDashboardStats(null, 10, 2026);
      expect(stats.active_period).toEqual({ bulan: 10, tahun: 2026 });
      expect(stats.total_masuk_bulan_ini).toBe(120);
      expect(stats.total_keluar_bulan_ini).toBe(340);
    });
  });

  describe('AnalyticsService.getVisualCharts', () => {
    it('memisahkan kg dari liter di setiap grafik dan mempertahankan pecahan kg', async () => {
      pool.query.mockResolvedValueOnce({ rows: [
        { id: 8, nama: 'Gula', satuan: 'kg', total_keluar: '0.45', total_nilai: '9000' },
      ] }).mockResolvedValueOnce({ rows: [
        { tanggal: '2026-11-30', product_id: 8, nama: 'Gula', qty: '0.45' },
      ] }).mockResolvedValueOnce({ rows: [
        { kategori: 'Bahan', satuan: 'liter', total_item: '1', total_stok: '30', total_nilai: '55000' },
        { kategori: 'Bahan', satuan: 'kg', total_item: '2', total_stok: '2.5', total_nilai: '50000' },
      ] }).mockResolvedValueOnce({ rows: [
        { branch_name: 'Hamzy', total_masuk: '1.15', total_keluar: '0.45' },
      ] });
      const charts = await AnalyticsService.getVisualCharts(null, 11, 2026, 'kg');
      expect(pool.query.mock.calls[0][1]).toEqual(['kg']);
      expect(pool.query.mock.calls[3][1]).toEqual(['kg']);
      expect(pool.query.mock.calls[2][0]).toContain("WHEN 'gram' THEN 'kg'");
      expect(pool.query.mock.calls[2][0]).toContain('::numeric / 1000');
      expect(charts.category_distribution).toEqual([expect.objectContaining({ total_stok: 2.5, total_item: 2, total_nilai: 50000 })]);
      expect(charts.top_products[0].qty).toBe(0.45);
      expect(charts.daily_usage_trend[0].Gula).toBe(0.45);
      expect(charts.branch_comparison[0]).toMatchObject({ masuk: 1.15, keluar: 0.45 });
    });

    it('Grafik gabungan memakai nilai rupiah dan tidak menjumlahkan satuan fisik', async () => {
      pool.query
        // 1. fastMovingRes (Top 5 Produk - termasuk 2 produk berawalan "AYAM MARINASI ")
        .mockResolvedValueOnce({
          rows: [
            { id: 1, nama: 'AYAM MARINASI 1 EKOR', satuan: 'ekor', harga: '34123', total_keluar: '30', total_nilai: '1023690' },
            { id: 2, nama: 'AYAM MARINASI POTONG', satuan: 'potong', harga: '5390', total_keluar: '25', total_nilai: '134750' },
            { id: 3, nama: 'BERAS', satuan: 'kg', harga: '25000', total_keluar: '20', total_nilai: '500000' },
          ],
        })
        // 2. trendRes (Tren Harian Top 3)
        .mockResolvedValueOnce({
          rows: [
            { tanggal: '2026-10-29', product_id: 1, nama: 'AYAM MARINASI 1 EKOR', qty: '15' },
            { tanggal: '2026-10-29', product_id: 2, nama: 'AYAM MARINASI POTONG', qty: '10' },
            { tanggal: '2026-10-29', product_id: 3, nama: 'BERAS', qty: '8' },
            { tanggal: '2026-10-30', product_id: 1, nama: 'AYAM MARINASI 1 EKOR', qty: '15' },
            { tanggal: '2026-10-30', product_id: 2, nama: 'AYAM MARINASI POTONG', qty: '15' },
            { tanggal: '2026-10-30', product_id: 3, nama: 'BERAS', qty: '12' },
          ],
        })
        // 3. catRes (Komposisi Kategori)
        .mockResolvedValueOnce({
          rows: [
            { kategori: 'Kemasan & Packaging', satuan: 'pcs', total_item: '14', total_stok: '480', total_stok_raw: '480', total_nilai: '12450000' },
            { kategori: 'Saus & Bumbu', satuan: 'kg', total_item: '10', total_stok: '4.2', total_nilai: '8000000' },
            { kategori: 'Saus & Bumbu', satuan: 'liter', total_item: '4', total_stok: '32', total_nilai: '920000' },
          ],
        })
        // 4. inOutRes (Rasio Logistik Cabang)
        .mockResolvedValueOnce({
          rows: [
            { branch_name: 'Outlet Alauddin', total_masuk: '28', total_keluar: '77' },
          ],
        });

      const charts = await AnalyticsService.getVisualCharts(2, 10, 2026);

      expect(pool.query.mock.calls[0][0]).toContain('ORDER BY total_nilai DESC');
      expect(pool.query.mock.calls[1][0]).toContain('COALESCE(m.harga_snapshot, p.harga, 0)');
      expect(pool.query.mock.calls[3][0]).toContain('COALESCE(m.harga_snapshot, p.harga, 0)');
      expect(charts.units).toEqual(['kg', 'liter', 'pcs']);
      expect(charts.trend_units.BERAS).toBe('kg');

      // Verifikasi hasil distribusi kategori
      expect(charts.category_distribution).toHaveLength(2);
      expect(charts.category_distribution[1]).toMatchObject({
        name: 'Saus & Bumbu',
        total_item: 14,
        total_stok: null,
        total_nilai: 8920000,
      });

      // Verifikasi top_products, daily_usage_trend (tidak tertimpa antara AYAM MARINASI 1 EKOR & POTONG) & branch_comparison
      expect(charts.top_products).toHaveLength(3);
      expect(charts.top_products[0].qty).toBe(30);
      expect(charts.daily_usage_trend).toHaveLength(2);
      expect(charts.daily_usage_trend[0]['AYAM MARINASI 1 EKOR']).toBe(15);
      expect(charts.daily_usage_trend[0]['AYAM MARINASI POTONG']).toBe(10);
      expect(charts.daily_usage_trend[0]['BERAS']).toBe(8);
      expect(charts.branch_comparison).toEqual([
        { cabang: 'Outlet Alauddin', masuk: 28, keluar: 77 },
      ]);
    });
  });

  describe('StockService.getLowStocks (Peringatan Par Stock Dashboard)', () => {
    it('Harus hanya mengambil produk aktif (p.is_active = true) yang stoknya <= min_qty di cabang terkait', async () => {
      pool.query.mockResolvedValueOnce({
        rows: [
          {
            outlet_name: 'Outlet Alauddin',
            product_name: 'SAUCE PILLOW',
            satuan: 'pack',
            qty_current: 5,
            min_qty: 6,
            selisih: 1,
            outlet_id: 2,
            product_id: 25,
          },
        ],
      });

      const lowStocks = await StockService.getLowStocks(2);
      const sql = pool.query.mock.calls[0][0];
      expect(sql).toContain('s.qty_current <= ps.min_qty');
      expect(sql).toContain('p.is_active = true');
      expect(lowStocks).toHaveLength(1);
      expect(lowStocks[0].product_name).toBe('SAUCE PILLOW');
    });
  });
});

describe('Daftar pilihan cabang', () => {
  const OutletService = require('../services/outletService');

  test('filter tanpa paginasi mencakup unit setelah baris ke-10', async () => {
    const rows = Array.from({ length: 15 }, (_, i) => ({ id: i + 1 }));
    pool.query.mockResolvedValueOnce({ rows });
    const result = await OutletService.getOutlets();
    expect(pool.query.mock.lastCall[0]).not.toContain('LIMIT');
    expect(result.data).toHaveLength(15);
    expect(result.meta.total).toBe(15);
  });

  test('permintaan halaman kedua tetap memakai limit dan offset', async () => {
    pool.query.mockResolvedValueOnce({ rows: [{ count: '15' }] }).mockResolvedValueOnce({ rows: [] });
    await OutletService.getOutlets(2);
    expect(pool.query.mock.lastCall[1]).toEqual([10, 10]);
  });
});
