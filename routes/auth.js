// routes/auth.js - Authentication Routes
const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');

// Registration routes
router.get('/register', authController.getRegister);
router.post('/register', authController.postRegister);

// Login routes
router.get('/login', authController.getLogin);
router.post('/login', authController.postLogin);

// Admin Login routes
router.get('/admin-login', authController.getAdminLogin);
router.post('/admin-login', authController.postAdminLogin);

// Logout route
router.get('/logout', authController.logout);

module.exports = router;
