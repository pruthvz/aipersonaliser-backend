const express = require('express');
const router = express.Router();
const exportController = require('../controllers/exportController');
const auth = require('../middleware/auth');

// All routes require authentication
router.use(auth);

// Export personalizations as CSV
router.post('/csv', exportController.exportCSV);

// Export personalizations as JSON
router.post('/json', exportController.exportJSON);

// Get export history
router.get('/history', exportController.getExportHistory);

module.exports = router;
