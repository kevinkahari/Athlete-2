// routes/evaluation.js - Evaluations & Grading Router
const express = require('express');
const router = express.Router();
const { protect, restrictTo, ensureApproved } = require('../middleware/authMiddleware');
const evalController = require('../controllers/evalController');

// --- DASHBOARD ROUTERS ---
router.get('/dashboard/coach', protect, restrictTo('coach'), ensureApproved, evalController.getCoachDashboard);
router.get('/dashboard/lecturer', protect, restrictTo('lecturer'), ensureApproved, evalController.getLecturerDashboard);

// --- EVALUATION ENDPOINTS ---
router.post('/evaluation/submit', protect, restrictTo('coach', 'lecturer'), ensureApproved, evalController.postSubmitEvaluation);

// --- LECTURER GRADE BOOK ENDPOINT ---
router.post('/evaluation/grade/submit', protect, restrictTo('lecturer'), ensureApproved, evalController.postSubmitGrade);

module.exports = router;
