const express = require('express');
const router = express.Router();
const leadController = require('../controllers/leadController');
const authMiddleware = require('../middleware/auth');
const upload = require('../middleware/upload');

// Apply auth middleware to all routes
router.use(authMiddleware);

// Upload CSV file and process leads
router.post('/upload', upload.single('csv'), leadController.uploadCSV);

// Get all leads for the authenticated user
router.get('/', leadController.getLeads);

// Get lead statistics
router.get('/stats', leadController.getLeadStats);

// Get a single lead
router.get('/:id', leadController.getLead);

// Update a lead
router.put('/:id', leadController.updateLead);

// Delete a single lead
router.delete('/:id', leadController.deleteLead);

// Delete multiple leads
router.delete('/batch/delete', leadController.deleteMultipleLeads);

module.exports = router;
