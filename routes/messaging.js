// routes/messaging.js - Messaging & Notification Routes
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const msgController = require('../controllers/msgController');

// --- MESSAGE INBOX VIEW ---
router.get('/messages/inbox', protect, msgController.getInbox);

// --- CONVERSATION HISTORY ---
router.get('/messages/thread/:partnerId', protect, msgController.getChatRoom);

// --- SEND MESSAGE fallback/endpoint ---
router.post('/messages/send', protect, msgController.postSendMessage);

// --- NOTIFICATIONS ---
router.get('/notifications/list', protect, msgController.getNotifications);

module.exports = router;
