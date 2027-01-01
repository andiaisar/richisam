const express = require('express');
const router = express.Router();
const analyticsController = require('../controllers/analyticsController');
const { verifyToken, authorize } = require('../middlewares/authMiddleware');

// Klasifikasi ABC dan prediksi WMA adalah fitur pendukung keputusan khusus Owner.
router.get('/abc-analysis', verifyToken, authorize('OWNER'), analyticsController.getABCAnalysis);
router.get('/forecast', verifyToken, authorize('OWNER'), analyticsController.getDemandForecast);
router.get('/monthly-comparison', verifyToken, authorize('OWNER'), analyticsController.getMonthlyComparison);
// Grafik tren pemakaian tetap terbuka karena ditampilkan di dashboard semua peran.
router.get('/visual-charts', verifyToken, analyticsController.getVisualCharts);

module.exports = router;
