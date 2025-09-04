const express = require('express');
const router = express.Router();

const authRoutes = require('./auth');
const leadRoutes = require('./leads');
const personalizationRoutes = require('./personalization');
const exportRoutes = require('./export');

router.use('/auth', authRoutes);
router.use('/leads', leadRoutes);
router.use('/personalization', personalizationRoutes);
router.use('/export', exportRoutes);

router.get('/health', (req, res) => {
  res.json({ status: 'OK', message: 'AI Outreach Personalizer API is running' });
});

module.exports = router;
