const express = require('express');
const router = express.Router();
const personalizationController = require('../controllers/personalizationController');
const auth = require('../middleware/auth');

// All routes require authentication
router.use(auth);

// Generate personalization for a lead
router.post('/generate', personalizationController.generatePersonalization);

// Get personalization for a specific lead
router.get('/lead/:leadId', personalizationController.getPersonalization);

// Update personalization
router.put('/:personalizationId', personalizationController.updatePersonalization);

// Get all personalizations for the user
router.get('/user', personalizationController.getUserPersonalizations);

// Get personalization statistics
router.get('/stats', personalizationController.getPersonalizationStats);

// Delete personalization
router.delete('/:personalizationId', personalizationController.deletePersonalization);

module.exports = router;
