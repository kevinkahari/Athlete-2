// controllers/uniController.js - University Recruiter Workflows
const { getDB } = require('../config/db');

// Renders the University Dashboard
exports.getDashboard = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;

  try {
    // 1. Get university profile
    const uniRows = await db.query('SELECT * FROM universities WHERE user_id = ?', [userId]);
    if (uniRows.length === 0) {
      return res.redirect('/auth/logout?error=University profile not configured.');
    }
    const university = uniRows[0];

    // 2. Fetch scholarships posted by this university
    const scholarships = await db.query(
      'SELECT * FROM scholarships WHERE university_id = ? ORDER BY deadline ASC',
      [university.id]
    );

    // 3. Fetch applications submitted to this university's scholarships
    const applications = await db.query(
      `SELECT a.*, s.title as scholarship_title, ath.full_name as athlete_name, ath.sport, ath.rating, ath.id as athlete_db_id
       FROM applications a
       JOIN scholarships s ON a.scholarship_id = s.id
       JOIN athletes ath ON a.athlete_id = ath.id
       WHERE s.university_id = ?
       ORDER BY a.created_at DESC`,
      [university.id]
    );

    // 4. Fetch saved athletes list
    const savedAthletes = await db.query(
      `SELECT sa.*, ath.full_name, ath.sport, ath.country, ath.gpa, ath.rating, ath.profile_image 
       FROM saved_athletes sa
       JOIN athletes ath ON sa.athlete_id = ath.id
       WHERE sa.university_id = ?
       ORDER BY sa.created_at DESC`,
      [university.id]
    );

    // 5. Fetch message threads limit 3
    const messages = await db.query(
      `SELECT m.*, ath.full_name as sender_name 
       FROM messages m
       JOIN users u ON m.sender_id = u.id
       JOIN athletes ath ON u.id = ath.user_id
       WHERE m.receiver_id = ? 
       ORDER BY m.created_at DESC LIMIT 3`,
      [userId]
    );

    res.render('university/dashboard', {
      title: 'Recruiter Dashboard',
      university,
      scholarships,
      applications,
      savedAthletes,
      messages,
      user: req.session.user
    });
  } catch (err) {
    console.error('Error loading university dashboard:', err);
    res.redirect('/?error=Could not load university portal.');
  }
};

// Create a new Scholarship Posting
exports.postCreateScholarship = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { title, sportCategory, amount, deadline, requirements, description } = req.body;

  try {
    const uniRows = await db.query('SELECT id FROM universities WHERE user_id = ?', [userId]);
    const uniId = uniRows[0].id;

    await db.query(
      `INSERT INTO scholarships (university_id, title, sport_category, amount, deadline, requirements, description) 
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [uniId, title, sportCategory, amount, deadline, requirements, description]
    );

    res.redirect('/dashboard/university?success=Scholarship posting successfully published!');
  } catch (err) {
    console.error('Create scholarship error:', err);
    res.redirect('/dashboard/university?error=Failed to publish scholarship.');
  }
};

// Delete a Scholarship Posting
exports.postDeleteScholarship = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { id } = req.params;

  try {
    const uniRows = await db.query('SELECT id FROM universities WHERE user_id = ?', [userId]);
    const uniId = uniRows[0].id;

    await db.query('DELETE FROM scholarships WHERE id = ? AND university_id = ?', [id, uniId]);
    res.redirect('/dashboard/university?success=Scholarship listing successfully deleted.');
  } catch (err) {
    res.redirect('/dashboard/university?error=Failed to delete scholarship.');
  }
};

// Accept or Reject an Application
exports.postUpdateApplicationStatus = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { id } = req.params;
  const { status } = req.body; // 'approved' or 'rejected'

  if (!['approved', 'rejected'].includes(status)) {
    return res.redirect('/dashboard/university?error=Invalid application status value.');
  }

  try {
    const uniRows = await db.query('SELECT id, name FROM universities WHERE user_id = ?', [userId]);
    const uniId = uniRows[0].id;
    const uniName = uniRows[0].name;

    // Check ownership of scholarship before updating application
    const ownsApplication = await db.query(
      `SELECT a.*, s.title as scholarship_title, ath.user_id as athlete_user_id
       FROM applications a
       JOIN scholarships s ON a.scholarship_id = s.id
       JOIN athletes ath ON a.athlete_id = ath.id
       WHERE a.id = ? AND s.university_id = ?`,
      [id, uniId]
    );

    if (ownsApplication.length === 0) {
      return res.redirect('/dashboard/university?error=Permission denied.');
    }

    const app = ownsApplication[0];

    // Update status
    await db.query('UPDATE applications SET status = ? WHERE id = ?', [status, id]);

    // Send a notification to the target athlete user
    const titleText = `Application Update: ${status.toUpperCase()}`;
    const descText = `Your application for the "${app.scholarship_title}" scholarship posting at ${uniName} has been ${status}.`;
    
    await db.query(
      'INSERT INTO notifications (user_id, title, content) VALUES (?, ?, ?)',
      [app.athlete_user_id, titleText, descText]
    );

    res.redirect(`/dashboard/university?success=Application marked as ${status} and athlete notified.`);
  } catch (err) {
    console.error('Update application status failed:', err);
    res.redirect('/dashboard/university?error=Could not update application.');
  }
};

// Bookmark / Save Athlete or remove from bookmarks
exports.postToggleSaveAthlete = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { athleteId } = req.body;

  try {
    const uniRows = await db.query('SELECT id FROM universities WHERE user_id = ?', [userId]);
    const uniId = uniRows[0].id;

    // Check if already bookmarked
    const existing = await db.query(
      'SELECT id FROM saved_athletes WHERE university_id = ? AND athlete_id = ?',
      [uniId, athleteId]
    );

    if (existing && existing.length > 0) {
      // Unsave
      await db.query(
        'DELETE FROM saved_athletes WHERE university_id = ? AND athlete_id = ?',
        [uniId, athleteId]
      );
      return res.json({ success: true, saved: false, message: 'Athlete removed from watchlist.' });
    } else {
      // Save
      await db.query(
        'INSERT INTO saved_athletes (university_id, athlete_id) VALUES (?, ?)',
        [uniId, athleteId]
      );
      return res.json({ success: true, saved: true, message: 'Athlete added to watchlist!' });
    }
  } catch (err) {
    console.error('Toggle save athlete failed:', err);
    return res.status(500).json({ success: false, error: 'Database execution failed.' });
  }
};
