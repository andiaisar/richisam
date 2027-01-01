-- Data latihan untuk salinan lokal RichiStock. Jalankan sekali dengan psql -v ON_ERROR_STOP=1.
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'richisam_simulasi' OR inet_server_addr() IS NOT NULL THEN
    RAISE EXCEPTION 'Skrip ini hanya untuk richisam_simulasi melalui soket lokal';
  END IF;
  IF EXISTS (SELECT 1 FROM stock_mutations) OR EXISTS (SELECT 1 FROM opening_balances) THEN
    RAISE EXCEPTION 'Database sudah memiliki riwayat. Simulasi tidak ditambahkan ulang.';
  END IF;
  IF (SELECT count(*) FROM outlets WHERE is_active AND tipe='PUSAT') <> 1 OR
     (SELECT count(*) FROM outlets WHERE is_active AND tipe='CABANG') <> 3 THEN
    RAISE EXCEPTION 'Contoh ini memerlukan satu pusat dan tiga cabang aktif';
  END IF;
END $$;

-- Perkiraan pemakaian per hari di satu cabang dalam satuan master produk.
CREATE TEMP TABLE profil ON COMMIT DROP AS
SELECT p.id AS product_id, p.harga, b.harian
FROM products p JOIN (VALUES
 ('PRD-001', 12), ('PRD-002', 96), ('PRD-003', 18), ('PRD-004', 9),
 ('PRD-005', 13), ('PRD-006', 3), ('PRD-007', 2), ('PRD-008', 27),
 ('PRD-009', 66), ('PRD-010', 114)
) b(kode, harian) ON p.kode=b.kode WHERE p.is_active;

-- Setiap cabang mengisi ulang persediaan untuk menutup pemakaian hari sebelumnya.
-- Jumlah yang diterima cabang juga dicatat sebagai barang keluar di CK.
CREATE TEMP TABLE harian ON COMMIT DROP AS
WITH cabang AS (
  SELECT id AS outlet_id, row_number() OVER (ORDER BY id) AS urut
  FROM outlets WHERE tipe='CABANG' AND is_active
), volume AS (
  SELECT c.outlet_id, p.product_id, t::date AS tanggal,
    round(p.harian * (0.68 + c.urut * 0.16) *
      CASE extract(isodow FROM t) WHEN 6 THEN 1.28 WHEN 7 THEN 1.22 WHEN 5 THEN 1.12 ELSE 0.96 END *
      CASE WHEN t >= '2026-12-24' THEN 1.21 WHEN t >= '2026-12-01' THEN 1.06 ELSE 1 END *
      (1 + 0.11 * sin(1.34 * extract(doy FROM t) + c.urut) +
           0.09 * cos(0.79 * extract(doy FROM t) + p.product_id)))::int AS keluar
  FROM cabang c CROSS JOIN profil p
  CROSS JOIN generate_series(timestamp '2026-10-30',timestamp '2026-12-31',interval '1 day') t
), distribusi AS (
  SELECT *, lag(keluar) OVER (PARTITION BY outlet_id,product_id ORDER BY tanggal) AS masuk
  FROM volume
), gudang AS (
  SELECT product_id, tanggal, sum(masuk)::int AS keluar
  FROM distribusi GROUP BY product_id,tanggal
)
SELECT outlet_id,product_id,tanggal,keluar,masuk FROM distribusi
UNION ALL
SELECT o.id,g.product_id,g.tanggal,g.keluar,
       lag(g.keluar) OVER (PARTITION BY product_id ORDER BY tanggal)
FROM gudang g CROSS JOIN outlets o WHERE o.is_active AND o.tipe='PUSAT';

INSERT INTO opening_balances(product_id,outlet_id,tanggal,qty)
SELECT h.product_id,h.outlet_id,h.tanggal,
       h.puncak + greatest(1,round(p.harian * 0.22)::int) - h.masuk
FROM (SELECT *, max(keluar) OVER (PARTITION BY outlet_id,product_id) AS puncak FROM harian) h
JOIN profil p USING(product_id)
WHERE h.tanggal='2026-11-01';

WITH pembagian AS (
  SELECT h.*, o.tipe, p.harga,
    CASE WHEN o.tipe='PUSAT' THEN
      sum(round(h.masuk*0.74)) FILTER (WHERE o.tipe='CABANG') OVER (PARTITION BY h.product_id,h.tanggal)
    ELSE round(h.keluar*0.39) END::int AS pagi
  FROM harian h JOIN profil p USING(product_id) JOIN outlets o ON h.outlet_id=o.id
  WHERE h.tanggal >= '2026-11-01'
), lanjutan AS (
  SELECT *, CASE WHEN tipe='PUSAT' THEN keluar-pagi ELSE round(keluar*0.46)::int END AS sore
  FROM pembagian
), per_shift AS (
  SELECT h.product_id,h.outlet_id,h.tanggal,h.harga,s.*,
         ob.qty AS awal
  FROM lanjutan h JOIN opening_balances ob USING (product_id,outlet_id)
  CROSS JOIN LATERAL (VALUES
    (1,'PAGI', CASE WHEN h.tipe='PUSAT' THEN h.masuk ELSE round(h.masuk*0.74)::int END, h.pagi),
    (2,'SORE', CASE WHEN h.tipe='PUSAT' THEN 0 ELSE h.masuk-round(h.masuk*0.74)::int END, h.sore),
    (3,'MIDNIGHT', 0, h.keluar-h.pagi-h.sore)
  ) s(urut,nama,masuk,keluar)
), saldo AS (
  SELECT *, awal + sum(masuk-keluar) OVER
    (PARTITION BY outlet_id,product_id ORDER BY tanggal,urut) AS akhir
  FROM per_shift
)
INSERT INTO stock_mutations(product_id,outlet_id,tanggal,shift,saw,masuk,keluar,sak,
                            sumber_masuk,harga_snapshot,keterangan)
SELECT product_id,outlet_id,tanggal,nama::shift_enum,akhir+keluar-masuk,masuk,keluar,akhir,
       'IMPORT',harga,'[SIMULASI] Latihan seminar, November–Desember 2026'
FROM saldo ORDER BY tanggal,urut,outlet_id,product_id;

UPDATE stocks s SET qty_current=m.sak,updated_at=now()
FROM stock_mutations m WHERE (s.outlet_id,s.product_id)=(m.outlet_id,m.product_id)
  AND m.tanggal='2026-12-31' AND m.shift='MIDNIGHT';

UPDATE par_stocks ps SET min_qty=greatest(1,round(p.harian *
  CASE WHEN o.tipe='PUSAT' THEN 2.5 ELSE 0.38 END)::int),updated_at=now()
FROM profil p CROSS JOIN outlets o
WHERE ps.outlet_id=o.id AND ps.product_id=p.product_id AND o.is_active;

DO $$
BEGIN
  IF (SELECT count(*) FROM stock_mutations) <> 61*4*10*3 OR
     (SELECT count(*) FROM opening_balances) <> 40 OR
     EXISTS (SELECT 1 FROM stock_mutations WHERE least(saw,masuk,keluar,sak)<0 OR sak<>saw+masuk-keluar) OR
     EXISTS (SELECT 1 FROM stock_mutations m JOIN outlets o ON o.id=m.outlet_id
       GROUP BY tanggal,shift,product_id HAVING sum(CASE WHEN tipe='PUSAT' THEN keluar ELSE -masuk END) <> 0) OR
     (SELECT count(*) FROM stock_mutations m JOIN stocks s USING(outlet_id,product_id)
      WHERE m.tanggal='2026-12-31' AND m.shift='MIDNIGHT' AND s.qty_current=m.sak) <> 40 THEN
    RAISE EXCEPTION 'Data simulasi tidak seimbang, penyimpanan dibatalkan';
  END IF;
END $$;
COMMIT;
