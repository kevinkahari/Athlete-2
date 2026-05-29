// middleware/authMiddleware.js - Role-Based Access Control
const { getDB } = require('../config/db');

// Protect route: Ensure user is authenticated
function protect(req, res, next) {
  if (req.session && req.session.userId) {
    return next();
  }
  
  req.session.redirectUrl = req.originalUrl;
  return res.redirect('/auth/login?error=Please log in to access this page.');
}

// Restrict to roles
function restrictTo(...allowedRoles) {
  return (req, res, next) => {
    if (!req.session || !req.session.userRole) {
      return res.redirect('/auth/login?error=Session expired. Please log in.');
    }
    
    if (allowedRoles.includes(req.session.userRole)) {
      return next();
    }
    
    // Redirect unauthorized roles back to their dashboards
    return res.status(403).render('pages/about', {
      title: 'Access Denied',
      error: 'Unauthorized access. You do not have permissions to view this resource.',
      user: req.session.user || null
    });
  };
}

// Ensure account approval (Universities, Coaches, Lecturers)
async function ensureApproved(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.redirect('/auth/login');
  }

  // Admins and Athletes are auto-approved
  if (req.session.userRole === 'admin' || req.session.userRole === 'athlete') {
    return next();
  }

  try {
    const db = getDB();
    const rows = await db.query('SELECT is_approved FROM users WHERE id = ?', [req.session.userId]);
    
    if (rows && rows.length > 0 && rows[0].is_approved === 1) {
      return next();
    }
    
    // Account pending approval
    return res.render('pages/about', {
      title: 'Account Pending Approval',
      warning: 'Your recruiter or evaluation profile is currently pending administrator verification. Please check back soon or contact support.',
      user: req.session.user || null
    });
  } catch (err) {
    console.error('Error in approval middleware:', err);
    return res.redirect('/?error=System error checking approval state.');
  }
}

// Inject user session into res.locals for EJS views
async function injectUser(req, res, next) {
  res.locals.user = null;
  res.locals.athleteProfile = null;
  res.locals.uniProfile = null;
  res.locals.coachProfile = null;
  res.locals.lecturerProfile = null;
  
  if (req.session && req.session.userId) {
    try {
      const db = getDB();
      const users = await db.query('SELECT id, email, role, is_approved FROM users WHERE id = ?', [req.session.userId]);
      
      if (users && users.length > 0) {
        const u = users[0];
        res.locals.user = u;
        req.session.user = u; // Keep session fresh
        
        // Load role-specific profile details if available
        if (u.role === 'athlete') {
          const profiles = await db.query('SELECT * FROM athletes WHERE user_id = ?', [u.id]);
          if (profiles.length > 0) res.locals.athleteProfile = profiles[0];
        } else if (u.role === 'university') {
          const profiles = await db.query('SELECT * FROM universities WHERE user_id = ?', [u.id]);
          if (profiles.length > 0) res.locals.uniProfile = profiles[0];
        } else if (u.role === 'coach') {
          const profiles = await db.query('SELECT * FROM coaches WHERE user_id = ?', [u.id]);
          if (profiles.length > 0) res.locals.coachProfile = profiles[0];
        } else if (u.role === 'lecturer') {
          const profiles = await db.query('SELECT * FROM lecturers WHERE user_id = ?', [u.id]);
          if (profiles.length > 0) res.locals.lecturerProfile = profiles[0];
        }
      }
    } catch (err) {
      console.error('Error injecting user in middleware:', err);
    }
  }
  
  next();
}

module.exports = {
  protect,
  restrictTo,
  ensureApproved,
  injectUser
};
