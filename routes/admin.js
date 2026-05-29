// routes/admin.js - Administrator Routes
const express = require('express');
const router = express.Router();
const { protect, restrictTo } = require('../middleware/authMiddleware');
const adminController = require('../controllers/adminController');

// --- DASHBOARD ROUTER ---
router.get('/dashboard/admin', protect, restrictTo('admin'), adminController.getAdminDashboard);

// --- TOGGLE ACCOUNT APPROVAL ---
router.post('/admin/approval/toggle/:id', protect, restrictTo('admin'), adminController.postToggleApproval);

// --- MANUAL USER CREATION (CRUD) ---
router.post('/admin/user/create', protect, restrictTo('admin'), adminController.postAddUser);

// --- PURGE USER ACCOUNT (CRUD) ---
router.post('/admin/user/delete/:id', protect, restrictTo('admin'), adminController.postDeleteUser);

module.exports = router;
