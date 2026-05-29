// controllers/msgController.js - Message Inbox and Chats
const { getDB } = require('../config/db');

// 1. Get Inbox Threads List
exports.getInbox = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;

  try {
    // Advanced query to retrieve unique communication partners with the last message exchanged
    const threads = await db.query(
      `SELECT u.id as partner_id, u.email as partner_email, u.role as partner_role,
              m.content as last_message, m.created_at as last_message_time, m.sender_id, m.is_read,
              CASE 
                WHEN u.role = 'athlete' THEN (SELECT full_name FROM athletes WHERE user_id = u.id)
                WHEN u.role = 'university' THEN (SELECT name FROM universities WHERE user_id = u.id)
                WHEN u.role = 'coach' THEN (SELECT name FROM coaches WHERE user_id = u.id)
                WHEN u.role = 'lecturer' THEN (SELECT name FROM lecturers WHERE user_id = u.id)
                ELSE 'Administrator'
              END as partner_name,
              CASE 
                WHEN u.role = 'athlete' THEN (SELECT profile_image FROM athletes WHERE user_id = u.id)
                WHEN u.role = 'university' THEN (SELECT logo FROM universities WHERE user_id = u.id)
                ELSE '/images/default-avatar.png'
              END as partner_avatar
       FROM users u
       JOIN messages m ON (m.sender_id = u.id AND m.receiver_id = ?) 
                       OR (m.receiver_id = u.id AND m.sender_id = ?)
       WHERE u.id != ?
       AND m.id = (
          SELECT MAX(id) 
          FROM messages 
          WHERE (sender_id = ? AND receiver_id = u.id) 
             OR (sender_id = u.id AND receiver_id = ?)
       )
       ORDER BY m.created_at DESC`,
      [userId, userId, userId, userId, userId]
    );

    // Get notifications
    const notifications = await db.query(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 10',
      [userId]
    );

    // Get list of active recruiters or athletes to start a new chat with
    let contacts = [];
    if (req.session.userRole === 'athlete') {
      // Athletes can start chats with recruiters and coaches
      contacts = await db.query(
        `SELECT u.id, u.role, 
                CASE 
                  WHEN u.role = 'university' THEN (SELECT name FROM universities WHERE user_id = u.id)
                  WHEN u.role = 'coach' THEN (SELECT name FROM coaches WHERE user_id = u.id)
                  ELSE 'Lecturer'
                END as name 
         FROM users u 
         WHERE u.role IN ('university', 'coach', 'lecturer') AND u.is_approved = 1`
      );
    } else {
      // Recruiters, Coaches, Lecturers can start chats with athletes
      contacts = await db.query(
        `SELECT u.id, u.role, a.full_name as name 
         FROM users u 
         JOIN athletes a ON u.id = a.user_id 
         WHERE u.role = 'athlete'`
      );
    }

    res.render('pages/messages', { // Dedicated high-fidelity EJS layout
      title: 'Messaging Center',
      threads,
      notifications,
      contacts,
      user: req.session.user
    });

  } catch (err) {
    console.error('Inbox loading failed:', err);
    res.redirect('/?error=Inbox service temporarily offline.');
  }
};

// 2. Load Chatroom Thread History Between Two Users
exports.getChatRoom = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const partnerId = parseInt(req.params.partnerId);

  try {
    // Mark incoming messages in this conversation thread as read
    await db.query(
      'UPDATE messages SET is_read = 1 WHERE sender_id = ? AND receiver_id = ?',
      [partnerId, userId]
    );

    // Fetch conversation history
    const chatHistory = await db.query(
      `SELECT m.*, 
              sender.role as sender_role,
              receiver.role as receiver_role
       FROM messages m
       JOIN users sender ON m.sender_id = sender.id
       JOIN users receiver ON m.receiver_id = receiver.id
       WHERE (m.sender_id = ? AND m.receiver_id = ?) 
          OR (m.sender_id = ? AND m.receiver_id = ?)
       ORDER BY m.created_at ASC`,
      [userId, partnerId, partnerId, userId]
    );

    // Fetch communication partner role & name details
    const partnerRows = await db.query('SELECT id, role, email FROM users WHERE id = ?', [partnerId]);
    if (partnerRows.length === 0) return res.status(404).json({ error: 'Recruitment partner not found.' });
    
    const partner = partnerRows[0];
    let partnerName = 'Member';
    let partnerAvatar = '/images/default-avatar.png';

    if (partner.role === 'athlete') {
      const p = await db.query('SELECT full_name, profile_image FROM athletes WHERE user_id = ?', [partnerId]);
      if (p.length > 0) { partnerName = p[0].full_name; partnerAvatar = p[0].profile_image; }
    } else if (partner.role === 'university') {
      const p = await db.query('SELECT name, logo FROM universities WHERE user_id = ?', [partnerId]);
      if (p.length > 0) { partnerName = p[0].name; partnerAvatar = p[0].logo; }
    } else if (partner.role === 'coach') {
      const p = await db.query('SELECT name FROM coaches WHERE user_id = ?', [partnerId]);
      if (p.length > 0) { partnerName = p[0].name; }
    } else if (partner.role === 'lecturer') {
      const p = await db.query('SELECT name FROM lecturers WHERE user_id = ?', [partnerId]);
      if (p.length > 0) { partnerName = p[0].name; }
    }

    res.json({
      success: true,
      partner: {
        id: partner.id,
        name: partnerName,
        role: partner.role,
        avatar: partnerAvatar
      },
      messages: chatHistory
    });

  } catch (err) {
    console.error('Chat history loading failed:', err);
    res.status(500).json({ error: 'Database query failure.' });
  }
};

// 3. Persistent POST Send Message Action
exports.postSendMessage = async (req, res) => {
  const db = getDB();
  const senderId = req.session.userId;
  const { receiverId, content } = req.body;

  if (!receiverId || !content || content.trim() === '') {
    return res.status(400).json({ error: 'Message body or receiver ID missing.' });
  }

  try {
    const result = await db.query(
      'INSERT INTO messages (sender_id, receiver_id, content, is_read) VALUES (?, ?, ?, 0)',
      [senderId, receiverId, content]
    );

    // Generate in-app notification for receiver
    const senderRole = req.session.userRole;
    let senderName = 'A user';
    
    if (senderRole === 'athlete') {
      const s = await db.query('SELECT full_name FROM athletes WHERE user_id = ?', [senderId]);
      if (s.length > 0) senderName = s[0].full_name;
    } else if (senderRole === 'university') {
      const s = await db.query('SELECT name FROM universities WHERE user_id = ?', [senderId]);
      if (s.length > 0) senderName = s[0].name;
    } else if (senderRole === 'coach') {
      const s = await db.query('SELECT name FROM coaches WHERE user_id = ?', [senderId]);
      if (s.length > 0) senderName = s[0].name;
    } else if (senderRole === 'lecturer') {
      const s = await db.query('SELECT name FROM lecturers WHERE user_id = ?', [senderId]);
      if (s.length > 0) senderName = s[0].name;
    }

    await db.query(
      'INSERT INTO notifications (user_id, title, content) VALUES (?, ?, ?)',
      [receiverId, 'New Message Received', `You received a message from ${senderName}: "${content.substring(0, 30)}..."`]
    );

    res.json({
      success: true,
      messageId: result.insertId
    });

  } catch (err) {
    console.error('Send message failure:', err);
    res.status(500).json({ error: 'Database write failed.' });
  }
};

// 4. Retrieve notifications and dismiss
exports.getNotifications = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;

  try {
    const notifications = await db.query(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC',
      [userId]
    );

    // Dismiss notifications (mark as read)
    await db.query('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [userId]);

    res.json({ success: true, notifications });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve notifications.' });
  }
};
