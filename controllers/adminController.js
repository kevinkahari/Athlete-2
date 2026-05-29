// controllers/adminController.js - Platform Administrator Dashboard
const bcrypt = require('bcryptjs');
const { getDB } = require('../config/db');

// Renders the main Admin Control Panel
exports.getAdminDashboard = async (req, res) => {
  const db = getDB();

  try {
    // 1. High Level Platform Audits
    const countAthletes = await db.query('SELECT COUNT(*) as total FROM athletes');
    const countUnis = await db.query('SELECT COUNT(*) as total FROM universities');
    const countCoaches = await db.query('SELECT COUNT(*) as total FROM coaches');
    const countLecturers = await db.query('SELECT COUNT(*) as total FROM lecturers');
    const countApplications = await db.query('SELECT COUNT(*) as total FROM applications');

    // 2. Fetch Pending Approvals (Universities, Coaches, Lecturers with is_approved = 0)
    const pendingUsers = await db.query(
      `SELECT id, email, role, created_at, is_approved
       FROM users 
       WHERE is_approved = 0 AND role IN ('university', 'coach', 'lecturer')
       ORDER BY created_at DESC`
    );

    // Load matching profile names for pending users
    for (let u of pendingUsers) {
      if (u.role === 'university') {
        const p = await db.query('SELECT name as profile_name FROM universities WHERE user_id = ?', [u.id]);
        u.name = p[0]?.profile_name || 'Pending University';
      } else if (u.role === 'coach') {
        const p = await db.query('SELECT name as profile_name FROM coaches WHERE user_id = ?', [u.id]);
        u.name = p[0]?.profile_name || 'Pending Coach';
      } else if (u.role === 'lecturer') {
        const p = await db.query('SELECT name as profile_name FROM lecturers WHERE user_id = ?', [u.id]);
        u.name = p[0]?.profile_name || 'Pending Lecturer';
      }
    }

    // 2.b Fetch Pending Athlete verifications (for qualification check)
    const pendingAthletes = await db.query(
      `SELECT u.id as user_id, u.email, u.created_at, a.id as athlete_id, a.full_name, a.sport, a.country, a.gpa, a.rating, a.school, a.grad_year,
              (SELECT COUNT(*) FROM athlete_statistics WHERE athlete_id = a.id) as stats_count,
              (SELECT COUNT(*) FROM athlete_skills WHERE athlete_id = a.id) as skills_count,
              (SELECT COUNT(*) FROM highlight_videos WHERE athlete_id = a.id) as videos_count
       FROM users u
       JOIN athletes a ON u.id = a.user_id
       WHERE u.is_approved = 0 AND u.role = 'athlete'
       ORDER BY u.created_at DESC`
    );

    // 3. Fetch All Users list for full CRUD management table
    const allUsers = await db.query(
      `SELECT id, email, role, is_approved, created_at 
       FROM users 
       ORDER BY role ASC, email ASC`
    );

    // Bind names to the general user table
    for (let u of allUsers) {
      if (u.role === 'athlete') {
        const p = await db.query('SELECT full_name as name FROM athletes WHERE user_id = ?', [u.id]);
        u.name = p[0]?.name || 'N/A';
      } else if (u.role === 'university') {
        const p = await db.query('SELECT name FROM universities WHERE user_id = ?', [u.id]);
        u.name = p[0]?.name || 'N/A';
      } else if (u.role === 'coach') {
        const p = await db.query('SELECT name FROM coaches WHERE user_id = ?', [u.id]);
        u.name = p[0]?.name || 'N/A';
      } else if (u.role === 'lecturer') {
        const p = await db.query('SELECT name FROM lecturers WHERE user_id = ?', [u.id]);
        u.name = p[0]?.name || 'N/A';
      } else {
        u.name = 'System Administrator';
      }
    }

    // 4. Analytics Data for Chart.js
    // - Athlete Sport Distribution
    const sportDist = await db.query(
      'SELECT sport, COUNT(*) as count FROM athletes GROUP BY sport'
    );
    // - Application Outcome Trends
    const appDist = await db.query(
      'SELECT status, COUNT(*) as count FROM applications GROUP BY status'
    );

    res.render('admin/dashboard', {
      title: 'Admin Control Center',
      stats: {
        athletes: countAthletes[0]?.total || 0,
        universities: countUnis[0]?.total || 0,
        coaches: countCoaches[0]?.total || 0,
        lecturers: countLecturers[0]?.total || 0,
        applications: countApplications[0]?.total || 0
      },
      pendingUsers,
      pendingAthletes,
      allUsers,
      analytics: {
        sports: sportDist.map(s => s.sport),
        sportsCounts: sportDist.map(s => s.count),
        appStatus: appDist.map(a => a.status),
        appCounts: appDist.map(a => a.count)
      },
      user: req.session.user,
      error: req.query.error || null,
      success: req.query.success || null
    });

  } catch (err) {
    console.error('Error loading admin dashboard:', err);
    res.redirect('/?error=Could not boot admin dashboard services.');
  }
};

// Toggle approval status for a recruiter / coach / lecturer
exports.postToggleApproval = async (req, res) => {
  const db = getDB();
  const userId = req.params.id;

  try {
    const userRows = await db.query('SELECT is_approved, email, role FROM users WHERE id = ?', [userId]);
    if (userRows.length === 0) return res.redirect('/dashboard/admin?error=Target user not found.');
    
    const user = userRows[0];
    const nextStatus = user.is_approved === 1 ? 0 : 1;

    await db.query('UPDATE users SET is_approved = ? WHERE id = ?', [nextStatus, userId]);

    // Also toggle the is_approved property in individual tables to keep synched
    if (user.role === 'coach') {
      await db.query('UPDATE coaches SET is_approved = ? WHERE user_id = ?', [nextStatus, userId]);
    } else if (user.role === 'lecturer') {
      await db.query('UPDATE lecturers SET is_approved = ? WHERE user_id = ?', [nextStatus, userId]);
    }

    // Send notifications to the user
    if (nextStatus === 1) {
      await db.query('INSERT INTO notifications (user_id, title, content) VALUES (?, ?, ?)', [
        userId, 
        'Account Verification Approved', 
        'Congratulations! An administrator has verified and approved your Elite Athlete recruiter credentials.'
      ]);
    }

    res.redirect(`/dashboard/admin?success=Verification status updated for ${user.email}.`);
  } catch (err) {
    console.error('Toggle approval failed:', err);
    res.redirect('/dashboard/admin?error=Failed to update verification state.');
  }
};

// Add User manually (Admin CRUD)
exports.postAddUser = async (req, res) => {
  const db = getDB();
  const { email, password, role, name, extraVal } = req.body;

  if (!email || !password || !role || !name) {
    return res.redirect('/dashboard/admin?error=Please fill in all mandatory fields.');
  }

  try {
    const existing = await db.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.redirect('/dashboard/admin?error=That email is already registered.');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userResult = await db.query(
      'INSERT INTO users (email, password, role, is_approved) VALUES (?, ?, ?, 1)',
      [email, hashedPassword, role]
    );
    const userId = userResult.insertId;

    // Insert individual profile rows
    if (role === 'athlete') {
      await db.query(
        'INSERT INTO athletes (user_id, full_name, sport, country, bio) VALUES (?, ?, ?, ?, ?)',
        [userId, name, extraVal || 'General', 'USA', 'Profile manually created by platform admin.']
      );
    } else if (role === 'university') {
      await db.query(
        'INSERT INTO universities (user_id, name, location) VALUES (?, ?, ?)',
        [userId, name, extraVal || 'Global']
      );
    } else if (role === 'coach') {
      await db.query(
        'INSERT INTO coaches (user_id, name, organization, is_approved) VALUES (?, ?, ?, 1)',
        [userId, name, extraVal || 'Independent']
      );
    } else if (role === 'lecturer') {
      await db.query(
        'INSERT INTO lecturers (user_id, name, institution, is_approved) VALUES (?, ?, ?, 1)',
        [userId, name, extraVal || 'Independent']
      );
    }

    res.redirect('/dashboard/admin?success=New user account successfully created.');
  } catch (err) {
    console.error('Admin add user failed:', err);
    res.redirect('/dashboard/admin?error=Failed to manually insert user.');
  }
};

// Delete user account (Cascades to profile, stats, evaluations automatically)
exports.postDeleteUser = async (req, res) => {
  const db = getDB();
  const userId = req.params.id;

  if (parseInt(userId) === parseInt(req.session.userId)) {
    return res.redirect('/dashboard/admin?error=Access Denied. You cannot delete your own admin account.');
  }

  try {
    await db.query('DELETE FROM users WHERE id = ?', [userId]);
    res.redirect('/dashboard/admin?success=User account and all related files successfully purged.');
  } catch (err) {
    console.error('Delete user failed:', err);
    res.redirect('/dashboard/admin?error=Failed to delete user.');
  }
};
