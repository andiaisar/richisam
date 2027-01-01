// Satu mutasi per produk/lokasi/shift dapat mencampur transaksi manual dan
// otomatis. Pisahkan jumlah yang disetujui, bukan seluruh baris sumber_masuk.
// Jam 00–05 WITA masih termasuk MIDNIGHT hari sebelumnya.
const classifiedMovements = `(
  WITH events AS (
    SELECT from_outlet_id AS outlet_id, product_id, qty, false AS defect,
           COALESCE(approved_at, created_at) AS recorded
    FROM branch_transfers WHERE status = 'APPROVED'
    UNION ALL
    SELECT outlet_id, product_id, qty, true, updated_at
    FROM defect_reports WHERE status = 'DISETUJUI'
  ), local_events AS (
    SELECT *, recorded AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'Asia/Makassar' AS waktu
    FROM events
  ), amounts AS (
    SELECT outlet_id, product_id, (waktu - interval '6 hours')::date AS tanggal,
      CASE WHEN waktu::time >= '06:00' AND waktu::time < '14:00' THEN 'PAGI'
           WHEN waktu::time >= '14:00' AND waktu::time < '22:00' THEN 'SORE'
           ELSE 'MIDNIGHT' END AS shift,
      sum(qty) FILTER (WHERE defect) AS rusak,
      sum(qty) FILTER (WHERE NOT defect) AS transfer
    FROM local_events GROUP BY 1,2,3,4
  ), base AS (
    SELECT sm.*, o.tipe, o.is_active AS unit_aktif,
           greatest(sm.keluar - coalesce(a.rusak, 0), 0) AS bersih,
           coalesce(a.transfer, 0) AS transfer
    FROM stock_mutations sm
    JOIN outlets o ON o.id = sm.outlet_id
    LEFT JOIN amounts a ON a.outlet_id = sm.outlet_id AND a.product_id = sm.product_id
      AND a.tanggal = sm.tanggal AND a.shift = sm.shift::text
  )
  SELECT base.*,
    CASE WHEN tipe = 'PUSAT' THEN 0 ELSE greatest(bersih - transfer, 0) END AS pemakaian,
    CASE WHEN tipe = 'PUSAT' THEN bersih ELSE least(transfer, bersih) END AS distribusi
  FROM base
)`;

module.exports = { classifiedMovements };
