// routes/athlete.js - Athlete Endpoints & File Upload Handling
const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { protect, restrictTo } = require('../middleware/authMiddleware');
const athleteController = require('../controllers/athleteController');

// Ensure upload directory exists
const uploadDir = path.join(__dirname, '..', 'public', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Multer Storage Configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, 'avatar-' + uniqueSuffix + path.extname(file.originalname));
  }
});

// Filter file extensions
const fileFilter = (req, file, cb) => {
  const allowed = ['.png', '.jpg', '.jpeg', '.webp'];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Only PNG, JPG, JPEG, and WEBP image uploads are permitted!'), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: { fileSize: 3 * 1024 * 1024 } // 3MB Limit
});

// --- DASHBOARD ROUTE ---
router.get('/dashboard/athlete', protect, restrictTo('athlete'), athleteController.getDashboard);

// --- PROFILE EDIT ROUTES ---
router.get('/athlete/profile', protect, restrictTo('athlete'), athleteController.getProfile);
router.post('/athlete/profile/update', protect, restrictTo('athlete'), upload.single('profileImage'), athleteController.postUpdateProfile);

// --- SKILLS CRUD ---
router.post('/athlete/skills/add', protect, restrictTo('athlete'), athleteController.postAddSkill);
router.post('/athlete/skills/delete/:id', protect, restrictTo('athlete'), athleteController.postDeleteSkill);

// --- STATISTICS CRUD ---
router.post('/athlete/stats/add', protect, restrictTo('athlete'), athleteController.postAddStat);
router.post('/athlete/stats/delete/:id', protect, restrictTo('athlete'), athleteController.postDeleteStat);

// --- ACADEMICS CRUD ---
router.post('/athlete/academics/add', protect, restrictTo('athlete'), athleteController.postAddAcademic);
router.post('/athlete/academics/delete/:id', protect, restrictTo('athlete'), athleteController.postDeleteAcademic);

// --- HIGHLIGHT VIDEO CRUD ---
router.post('/athlete/videos/add', protect, restrictTo('athlete'), athleteController.postAddVideo);
router.post('/athlete/videos/delete/:id', protect, restrictTo('athlete'), athleteController.postDeleteVideo);

// --- SCHOLARSHIP APPLICATIONS ---
router.post('/athlete/apply', protect, restrictTo('athlete'), athleteController.postApplyScholarship);

// --- PUBLIC CV EXPORT (PDF) ---
// Securely open to universities and coaches who want to view the athlete PDF CV
router.get('/athlete/export-cv/:id', protect, athleteController.exportCV);

// --- SCOUT SHEET DATA ENDPOINT (AJAX) ---
router.get('/athlete/scout-sheet/:id', protect, athleteController.getScoutSheet);

module.exports = router;
