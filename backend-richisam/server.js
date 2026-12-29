const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();
const helmet = require('helmet');
const morgan = require('morgan');

process.on('uncaughtException', (err) => {
  console.error('🔥 UNCAUGHT EXCEPTION:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('🔥 UNHANDLED REJECTION:', reason);
});

const { initCronJobs } = require('./jobs/cronJobs');

const app = express();

// Init cron jobs (hanya jika bukan di environment serverless Vercel)
if (!process.env.VERCEL) {
  initCronJobs();
}

// Di Vercel, setiap permintaan melewati satu proxy. Pengaturan ini membuat pembatas
// percobaan login membaca alamat IP asli pengguna, bukan alamat proxy.
if (process.env.VERCEL) {
  app.set('trust proxy', 1);
}

// 1. CORS (diletakkan paling atas agar preflight OPTIONS selalu dijawab sebelum autentikasi).
// Hanya alamat frontend di FRONTEND_URL yang diizinkan (boleh lebih dari satu, dipisah koma).
// Selama FRONTEND_URL belum diatur, semua origin masih diizinkan agar aplikasi tidak putus.
const allowedOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((url) => url.trim().replace(/\/$/, ''))
  .filter(Boolean);
const isLocalDevOrigin = (origin) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
const isOriginAllowed = (origin) =>
  !origin ||
  allowedOrigins.length === 0 ||
  allowedOrigins.includes(origin) ||
  (!process.env.VERCEL && isLocalDevOrigin(origin));

if (allowedOrigins.length === 0) {
  console.warn('⚠️ FRONTEND_URL belum diatur: CORS masih mengizinkan semua origin.');
}

app.use((req, res, next) => {
  console.log(`[REQ] ${req.method} ${req.url}`);
  next();
});
app.use(cors({
  origin: (origin, callback) => callback(null, isOriginAllowed(origin)),
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Origin', 'X-Requested-With', 'Content-Type', 'Accept', 'Authorization'],
  optionsSuccessStatus: 200
}));

app.use(helmet({
  crossOriginResourcePolicy: false
}));
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Menyajikan folder public agar file yang diupload (mis. foto defect) bisa diakses via URL
app.use(express.static(path.join(__dirname, 'public')));

// 2. IMPORT ROUTES
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const outletRoutes = require('./routes/outletRoutes');
const productRoutes = require('./routes/productRoutes');
const parStockRoutes = require('./routes/parStockRoutes');
const mutationRoutes = require('./routes/mutationRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const stockRoutes = require('./routes/stockRoutes');
const requestRoutes = require('./routes/requestRoutes');
const reportRoutes = require('./routes/reportRoutes');
const newDefectRoutes = require('./routes/defectRoutes');
const openingBalanceRoutes = require('./routes/openingBalanceRoutes');
const opnameRoutes = require('./routes/opnameRoutes');
const assetRoutes = require('./routes/assetRoutes');
const importRoutes = require('./routes/importRoutes');

// 3. GUNAKAN ROUTES (Mendukung baik dengan prefix /api maupun tanpa prefix)
app.use(['/api/auth', '/auth'], authRoutes);
app.use(['/api/users', '/users'], userRoutes);
app.use(['/api/outlets', '/outlets'], outletRoutes);
app.use(['/api/products', '/products'], productRoutes);
app.use(['/api/par-stocks', '/par-stocks'], parStockRoutes);
app.use(['/api/mutations', '/mutations'], mutationRoutes);
app.use(['/api/notifications', '/notifications'], notificationRoutes);
app.use(['/api/stocks', '/stocks'], stockRoutes);
app.use(['/api/requests', '/requests'], requestRoutes);
app.use(['/api/reports', '/reports'], reportRoutes);
app.use(['/api/defects', '/defects'], newDefectRoutes);
app.use(['/api/opening-balances', '/opening-balances'], openingBalanceRoutes);
app.use(['/api/opnames', '/opnames'], opnameRoutes);
app.use(['/api/assets', '/assets'], assetRoutes);
app.use(['/api/import', '/import'], importRoutes);
app.use(['/api/transfers', '/transfers'], require('./routes/transferRoutes'));
app.use(['/api/analytics', '/analytics'], require('./routes/analyticsRoutes'));
app.use(['/api/batches', '/batches'], require('./routes/batchRoutes'));
app.use(['/api/audit', '/audit'], require('./routes/auditRoutes'));
app.use(['/api/shifts', '/shifts'], require('./routes/shiftRoutes'));

// Cek Status API
app.get(['/', '/api', '/health'], (req, res) => {
  res.json({
    status: 'ok',
    message: 'API Sistem Inventaris Richisam Aktif dengan Arsitektur MVC!',
    timestamp: new Date().toISOString()
  });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Server error:', err.stack);
  if (err.name === 'MulterError' || (err.message && err.message.includes('file gambar'))) {
    return res.status(400).json({
      success: false,
      message: err.code === 'LIMIT_FILE_SIZE'
        ? 'Ukuran file melebihi batas maksimal 2MB'
        : err.message
    });
  }
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Terjadi kesalahan internal pada server'
  });
});

const PORT = process.env.PORT || 5000;
if (!process.env.VERCEL) {
  const host = process.env.LOCAL_ONLY === '1' ? '127.0.0.1' : undefined;
  app.listen(PORT, host, (error) => {
    if (error) {
      console.error('Server gagal berjalan:', error.message);
      process.exit(1);
    }
    console.log(`🚀 Server berjalan di http://${host || 'localhost'}:${PORT}`);
  });
}

module.exports = app;
