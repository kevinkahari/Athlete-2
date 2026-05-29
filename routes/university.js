// routes/university.js - Recruiter Routes
const express = require('express');
const router = express.Router();
const { protect, restrictTo, ensureApproved } = require('../middleware/authMiddleware');
const uniController = require('../controllers/uniController');

// --- DASHBOARD ---
router.get('/dashboard/university', protect, restrictTo('university'), ensureApproved, uniController.getDashboard);

// --- SCHOLARSHIP CRUDS ---
router.post('/university/scholarships/create', protect, restrictTo('university'), ensureApproved, uniController.postCreateScholarship);
router.post('/university/scholarships/delete/:id', protect, restrictTo('university'), ensureApproved, uniController.postDeleteScholarship);

// --- APPLICATIONS ---
router.post('/university/applications/update/:id', protect, restrictTo('university'), ensureApproved, uniController.postUpdateApplicationStatus);

// --- SAVE / WATCHLIST ---
router.post('/university/athletes/save-toggle', protect, restrictTo('university'), ensureApproved, uniController.postToggleSaveAthlete);

module.exports = router;
