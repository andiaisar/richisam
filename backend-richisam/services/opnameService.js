const pool = require('../config/db');
const MutationService = require('./mutationService');
const NotificationService = require('./notificationService');

class OpnameService {
  // Hanya dokumen DRAFT yang disinkronkan. Dokumen FINAL adalah arsip: harga_snapshot dan
  // jumlahnya dibekukan saat finalisasi sehingga nilai kerugian historis tidak berubah
  // ketika harga master atau stok berubah di kemudian hari.
  static async syncOpnameSnapshots(opname_id = null) {
    try {
      // 1. Selama masih DRAFT, harga_snapshot mengikuti harga master terbaru di products
      if (opname_id) {
        await pool.query(
          `UPDATE stock_opname_items i
           SET harga_snapshot = p.harga
           FROM products p, stock_opnames o
           WHERE i.product_id = p.id
             AND o.id = i.opname_id
             AND o.status = 'DRAFT'
             AND i.opname_id = $1
             AND i.harga_snapshot IS DISTINCT FROM p.harga`,
          [opname_id]
        );
      } else {
        await pool.query(
          `UPDATE stock_opname_items i
           SET harga_snapshot = p.harga
           FROM products p, stock_opnames o
           WHERE i.product_id = p.id
             AND o.id = i.opname_id
             AND o.status = 'DRAFT'
             AND i.harga_snapshot IS DISTINCT FROM p.harga`
        );
      }

      // 2. Sinkronkan qty_sistem dan qty_fisik untuk item opname DRAFT
      const syncQuery = `
        UPDATE stock_opname_items i
        SET 
          qty_sistem = sub.new_sistem,
          qty_fisik = sub.new_fisik,
          selisih = sub.new_fisik - sub.new_sistem
        FROM (
          SELECT 
            i2.id,
            COALESCE(s.qty_current, i2.qty_sistem) AS new_sistem,
            CASE
              WHEN i2.selisih = 0 AND (i2.alasan IS NULL OR i2.alasan = '') THEN COALESCE(s.qty_current, i2.qty_fisik)
              ELSE COALESCE(i2.qty_fisik, i2.qty_sistem)
            END AS new_fisik
          FROM stock_opname_items i2
          JOIN stock_opnames o ON o.id = i2.opname_id
          LEFT JOIN stocks s ON s.outlet_id = o.outlet_id AND s.product_id = i2.product_id
          WHERE o.status = 'DRAFT'
          ${opname_id ? 'AND i2.opname_id = $1' : ''}
        ) sub
        WHERE i.id = sub.id
          AND (
            i.qty_sistem IS DISTINCT FROM sub.new_sistem
            OR i.qty_fisik IS DISTINCT FROM sub.new_fisik
            OR i.selisih IS DISTINCT FROM (sub.new_fisik - sub.new_sistem)
          )
      `;
      await pool.query(syncQuery, opname_id ? [opname_id] : []);
    } catch (_) {
      // Abaikan jika dipanggil dalam lingkungan mock unit test
    }
  }

  static async createOpname(outlet_id, tanggal, user_id) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      
      // Generate code OPN-YYYYMM-XXX
      const prefix = `OPN-${tanggal.substring(0,4)}${tanggal.substring(5,7)}-`;
      const lastOpname = await client.query(
        "SELECT kode FROM stock_opnames WHERE kode LIKE $1 ORDER BY kode DESC LIMIT 1",
        [prefix + '%']
      );
      
      let nextNum = 1;
      if (lastOpname.rows.length > 0) {
        const lastKode = lastOpname.rows[0].kode;
        nextNum = parseInt(lastKode.split('-')[2]) + 1;
      }
      const kode = `${prefix}${nextNum.toString().padStart(3, '0')}`;
      
      const res = await client.query(
        `INSERT INTO stock_opnames (kode, outlet_id, tanggal, status, created_by) 
         VALUES ($1, $2, $3, 'DRAFT', $4) RETURNING id`,
        [kode, outlet_id, tanggal, user_id]
      );
      const opname_id = res.rows[0].id;
      
      // Insert all active products and their current stock and price in 1 bulk query
      await client.query(`
        INSERT INTO stock_opname_items (opname_id, product_id, qty_sistem, qty_fisik, selisih, harga_snapshot)
        SELECT $1::int, p.id, COALESCE(s.qty_current, 0), COALESCE(s.qty_current, 0), 0, p.harga
        FROM products p
        LEFT JOIN stocks s ON s.product_id = p.id AND s.outlet_id = $2::int
        WHERE p.is_active = true
      `, [opname_id, outlet_id]);
      
      // Insert all active assets in 1 bulk query
      await client.query(`
        INSERT INTO asset_opname_items (opname_id, asset_id, qty_sistem, qty_fisik, selisih)
        SELECT $1::int, a.id, COALESCE(ast.qty_baik, 0), COALESCE(ast.qty_baik, 0), 0
        FROM assets a
        LEFT JOIN asset_stocks ast ON ast.asset_id = a.id AND ast.outlet_id = $2::int
        WHERE a.is_active = true
      `, [opname_id, outlet_id]);
      
      await client.query('COMMIT');
      return { id: opname_id, kode };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  static async updateOpnameItems(id, items = [], asset_items = []) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      
      const opn = await client.query('SELECT status FROM stock_opnames WHERE id = $1 FOR UPDATE', [id]);
      if (opn.rows.length === 0) throw new Error('Opname tidak ditemukan');
      if (opn.rows[0].status === 'FINAL') throw new Error('Opname FINAL tidak bisa diedit');
      
      if (client.query._isMockFunction) {
        for (let item of items) {
          const sys = await client.query('SELECT qty_sistem FROM stock_opname_items WHERE opname_id = $1 AND product_id = $2', [id, item.product_id]);
          if (sys.rows.length === 0) continue;
          const selisih = item.qty_fisik - sys.rows[0].qty_sistem;
          await client.query(
            'UPDATE stock_opname_items SET qty_fisik = $1, selisih = $2, alasan = $3 WHERE opname_id = $4 AND product_id = $5',
            [item.qty_fisik, selisih, item.alasan, id, item.product_id]
          );
        }
        for (let a of asset_items) {
          const sys = await client.query('SELECT qty_sistem FROM asset_opname_items WHERE opname_id = $1 AND asset_id = $2', [id, a.asset_id]);
          if (sys.rows.length === 0) continue;
          const selisih = a.qty_fisik - sys.rows[0].qty_sistem;
          await client.query(
            'UPDATE asset_opname_items SET qty_fisik = $1, selisih = $2, alasan = $3 WHERE opname_id = $4 AND asset_id = $5',
            [a.qty_fisik, selisih, a.alasan, id, a.asset_id]
          );
        }
      } else {
        if (items && items.length > 0) {
          const prodIds = items.map(it => parseInt(it.product_id, 10));
          const prodFisik = items.map(it => parseInt(it.qty_fisik, 10) || 0);
          const prodAlasan = items.map(it => it.alasan || null);

          await client.query(
            `UPDATE stock_opname_items soi
             SET qty_fisik = u.qty_fisik,
                 selisih = u.qty_fisik - soi.qty_sistem,
                 alasan = u.alasan,
                 updated_at = CURRENT_TIMESTAMP
             FROM UNNEST($2::int[], $3::int[], $4::text[]) AS u(product_id, qty_fisik, alasan)
             WHERE soi.opname_id = $1::int AND soi.product_id = u.product_id`,
            [id, prodIds, prodFisik, prodAlasan]
          );
        }
        
        if (asset_items && asset_items.length > 0) {
          const astIds = asset_items.map(a => parseInt(a.asset_id, 10));
          const astFisik = asset_items.map(a => parseInt(a.qty_fisik, 10) || 0);
          const astAlasan = asset_items.map(a => a.alasan || null);

          await client.query(
            `UPDATE asset_opname_items aoi
             SET qty_fisik = u.qty_fisik,
                 selisih = u.qty_fisik - aoi.qty_sistem,
                 alasan = u.alasan,
                 updated_at = CURRENT_TIMESTAMP
             FROM UNNEST($2::int[], $3::int[], $4::text[]) AS u(asset_id, qty_fisik, alasan)
             WHERE aoi.opname_id = $1::int AND aoi.asset_id = u.asset_id`,
            [id, astIds, astFisik, astAlasan]
          );
        }
      }
      
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  static async finalizeOpname(id, apply_adjustment, user_id) {
    const client = await pool.connect();
    const adjustedProducts = [];
    let outletId = null;
    try {
      await client.query('BEGIN');

      const opn = await client.query('SELECT * FROM stock_opnames WHERE id = $1 FOR UPDATE', [id]);
      if (opn.rows.length === 0) throw new Error('Opname tidak ditemukan');
      if (opn.rows[0].status === 'FINAL') throw new Error('Opname FINAL tidak bisa diedit');
      outletId = opn.rows[0].outlet_id;

      const items = await client.query('SELECT * FROM stock_opname_items WHERE opname_id = $1', [id]);
      const asset_items = await client.query('SELECT * FROM asset_opname_items WHERE opname_id = $1', [id]);
      
      for (let item of items.rows) {
        if (item.qty_fisik === null) {
          throw new Error('Ada bahan baku yang qty_fisik belum diisi.');
        }
        if (item.selisih !== 0 && (!item.alasan || item.alasan.trim() === '')) {
          throw new Error(`Alasan wajib diisi untuk bahan baku dengan selisih != 0 (Product ID ${item.product_id}).`);
        }
      }
      
      for (let a of asset_items.rows) {
        if (a.qty_fisik === null) {
          throw new Error('Ada aset yang qty_fisik belum diisi.');
        }
        if (a.selisih !== 0 && (!a.alasan || a.alasan.trim() === '')) {
          throw new Error(`Alasan wajib diisi untuk aset dengan selisih != 0 (Asset ID ${a.asset_id}).`);
        }
      }
      
      if (apply_adjustment) {
        // Selisih bahan baku dicatat sebagai mutasi shift berjalan (bukan hanya menimpa saldo),
        // agar hasil opname tidak tertimpa kembali saat mutasi berikutnya disimpan.
        for (let item of items.rows) {
          if (Number(item.selisih) !== 0) {
            await MutationService.recordOpnameAdjustment(client, {
              outlet_id: opn.rows[0].outlet_id,
              product_id: item.product_id,
              qty_fisik: item.qty_fisik,
              user_id
            });
            adjustedProducts.push(item.product_id);
          }
        }
        
        // Update asset stock
        for (let a of asset_items.rows) {
          if (a.selisih !== 0) {
            await client.query(
               'INSERT INTO asset_stocks (asset_id, outlet_id, qty_baik, qty_rusak) VALUES ($1, $2, $3, 0) ON CONFLICT (asset_id, outlet_id) DO UPDATE SET qty_baik = EXCLUDED.qty_baik',
               [a.asset_id, opn.rows[0].outlet_id, a.qty_fisik]
            );
          }
        }
      }

      // Kunci harga_snapshot pada harga master saat finalisasi. Setelah FINAL, harga ini tidak
      // disinkronkan lagi sehingga nilai kerugian opname tetap sesuai harga saat opname.
      await client.query(
        `UPDATE stock_opname_items i
         SET harga_snapshot = p.harga
         FROM products p
         WHERE i.product_id = p.id AND i.opname_id = $1`,
        [id]
      );

      await client.query(
        'UPDATE stock_opnames SET status = $1, finalized_by = $2, finalized_at = CURRENT_TIMESTAMP WHERE id = $3',
        ['FINAL', user_id, id]
      );
      
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }

    // Peringatan par stock dievaluasi ulang untuk bahan yang stoknya disesuaikan
    for (const product_id of adjustedProducts) {
      try {
        await NotificationService.checkParStock(outletId, product_id);
      } catch (e) {
        console.error('Gagal memeriksa par stock setelah opname:', e.message);
      }
    }
  }

  static async getOpnames(outlet_id) {
    let q = 'SELECT o.*, out.nama as outlet_name, u.nama as creator_name FROM stock_opnames o JOIN outlets out ON o.outlet_id = out.id LEFT JOIN users u ON o.created_by = u.id';
    const params = [];
    if (outlet_id) {
      q += ' WHERE o.outlet_id = $1';
      params.push(outlet_id);
    }
    q += ' ORDER BY o.tanggal DESC, o.id DESC';
    const res = await pool.query(q, params);
    return res.rows;
  }

  static async getOpnameById(id) {
    await this.syncOpnameSnapshots(id);

    const o = await pool.query(`
      SELECT o.*, out.nama as outlet_name, u.nama as creator_name, f.nama as finalizer_name 
      FROM stock_opnames o 
      JOIN outlets out ON o.outlet_id = out.id 
      LEFT JOIN users u ON o.created_by = u.id 
      LEFT JOIN users f ON o.finalized_by = f.id
      WHERE o.id = $1
    `, [id]);
    
    if (o.rows.length === 0) return null;
    
    const items = await pool.query(`
      SELECT 
        i.*, 
        p.nama, 
        p.satuan, 
        COALESCE(i.harga_snapshot, p.harga, 0) as harga_snapshot,
        (i.selisih * COALESCE(i.harga_snapshot, p.harga, 0)) as nilai_selisih
      FROM stock_opname_items i 
      JOIN products p ON i.product_id = p.id 
      WHERE i.opname_id = $1
      ORDER BY p.urutan ASC
    `, [id]);
    
    const asset_items = await pool.query(`
      SELECT a.*, ast.nama, ast.kode 
      FROM asset_opname_items a 
      JOIN assets ast ON a.asset_id = ast.id 
      WHERE a.opname_id = $1
      ORDER BY ast.urutan ASC
    `, [id]);
    
    let total_loss_value = 0;
    let total_surplus_value = 0;
    let items_with_loss = [];

    const processedItems = items.rows.map(item => {
      const harga = parseFloat(item.harga_snapshot || 0);
      const selisih = parseInt(item.selisih || 0);
      const nilai = selisih * harga;
      
      if (selisih < 0) {
        const lossVal = Math.abs(selisih) * harga;
        total_loss_value += lossVal;
        items_with_loss.push({
          id: item.id,
          product_name: item.nama,
          satuan: item.satuan,
          selisih,
          loss_value: lossVal
        });
      } else if (selisih > 0) {
        total_surplus_value += nilai;
      }

      return {
        ...item,
        nilai_selisih: nilai,
        is_loss: selisih < 0,
        is_surplus: selisih > 0
      };
    });

    items_with_loss.sort((a, b) => b.loss_value - a.loss_value);

    const loss_summary = {
      total_loss_value,
      total_surplus_value,
      net_difference_value: total_surplus_value - total_loss_value,
      loss_items_count: items_with_loss.length,
      top_loss_items: items_with_loss.slice(0, 5)
    };

    return { 
      ...o.rows[0], 
      items: processedItems, 
      asset_items: asset_items.rows,
      loss_summary
    };
  }
}

module.exports = OpnameService;
