// routes/public.js - Public Router
const express = require('express');
const router = express.Router();
const publicController = require('../controllers/publicController');
const { protect, restrictTo } = require('../middleware/authMiddleware');

// Home Landing
router.get('/', publicController.getIndex);

// Athlete Discovery Database (Restricted to Coaches, Lecturers, and Admins!)
router.get('/athletes', protect, restrictTo('coach', 'lecturer', 'admin'), publicController.getAthletes);

// Scholarship Directory
router.get('/universities', publicController.getUniversities);

// About page
router.get('/about', publicController.getAbout);

// Contact page
router.get('/contact', publicController.getContact);

module.exports = router;
