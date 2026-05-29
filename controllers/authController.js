// controllers/authController.js - Authentication Pipeline
const bcrypt = require('bcryptjs');
const { getDB } = require('../config/db');

// Render Register Page
exports.getRegister = (req, res) => {
  if (req.session.userId) {
    return res.redirect(`/dashboard/${req.session.userRole}`);
  }
  res.render('auth/register', { title: 'Register', error: null, success: null });
};

// Handle Register POST
exports.postRegister = async (req, res) => {
  const { email, password, confirmPassword, role, fullName, sport, country, school, gradYear, organization, title, institution, department, uniName, location } = req.body;
  const db = getDB();

  if (!email || !password || !confirmPassword || !role) {
    return res.render('auth/register', { title: 'Register', error: 'Please fill in all mandatory credentials.', success: null });
  }

  if (password !== confirmPassword) {
    return res.render('auth/register', { title: 'Register', error: 'Passwords do not match.', success: null });
  }

  try {
    // Check if email already exists
    const existing = await db.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing && existing.length > 0) {
      return res.render('auth/register', { title: 'Register', error: 'An account with that email already exists.', success: null });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    
    // Auto-approve only admins; recruits, recruiters, coaches, lecturers start as pending admin verification
    const isApproved = (role === 'admin') ? 1 : 0;

    // Create user
    const userResult = await db.query(
      'INSERT INTO users (email, password, role, is_approved) VALUES (?, ?, ?, ?)',
      [email, hashedPassword, role, isApproved]
    );
    const userId = userResult.insertId;

    // Provision Profile details based on Role
    if (role === 'athlete') {
      const name = fullName || 'Unnamed Athlete';
      const sp = sport || 'General';
      const ctry = country || 'Global';
      const sch = school || '';
      const grad = parseInt(gradYear) || 0;
      await db.query(
        'INSERT INTO athletes (user_id, full_name, sport, country, bio, profile_image, gpa, rating, school, grad_year) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [userId, name, sp, ctry, 'Passionate athlete ready to connect with recruiters.', '/images/default-avatar.png', 0.00, 0.00, sch, grad]
      );
      
      // Auto-insert a few base skills so their radar charts have structure
      const athRow = await db.query('SELECT id FROM athletes WHERE user_id = ?', [userId]);
      if (athRow.length > 0) {
        const athId = athRow[0].id;
        await db.query('INSERT INTO athlete_skills (athlete_id, skill_name, proficiency) VALUES (?, ?, ?)', [athId, 'Speed', 50]);
        await db.query('INSERT INTO athlete_skills (athlete_id, skill_name, proficiency) VALUES (?, ?, ?)', [athId, 'Agility', 50]);
        await db.query('INSERT INTO athlete_skills (athlete_id, skill_name, proficiency) VALUES (?, ?, ?)', [athId, 'Endurance', 50]);
      }

    } else if (role === 'university') {
      const name = uniName || 'Unnamed University';
      const loc = location || 'Global';
      await db.query(
        'INSERT INTO universities (user_id, name, location, logo, description, website) VALUES (?, ?, ?, ?, ?, ?)',
        [userId, name, loc, '/images/default-university.png', 'Prominent educational institution looking for prospective athletes.', '']
      );
    } else if (role === 'coach') {
      const name = fullName || 'Unnamed Coach';
      const org = organization || 'Independent';
      const coachTitle = title || 'Scout';
      await db.query(
        'INSERT INTO coaches (user_id, name, organization, title, is_approved) VALUES (?, ?, ?, ?, ?)',
        [userId, name, org, coachTitle, 0]
      );
    } else if (role === 'lecturer') {
      const name = fullName || 'Unnamed Lecturer';
      const inst = institution || 'Independent';
      const dept = department || 'General Studies';
      await db.query(
        'INSERT INTO lecturers (user_id, name, institution, department, is_approved) VALUES (?, ?, ?, ?, ?)',
        [userId, name, inst, dept, 0]
      );
    }

    // Auto-create a notification welcoming the user
    await db.query('INSERT INTO notifications (user_id, title, content) VALUES (?, ?, ?)', [
      userId, 
      'Welcome to Elite Athlete!', 
      role === 'athlete' 
        ? 'Welcome to the platform! Please build your profile, stats, and highlight reels. Your profile is currently pending administrator verification before being listed in the public catalog.'
        : 'Welcome! Your recruiter application is currently pending admin review. We will notify you once approved.'
    ]);

    return res.render('auth/login', { 
      title: 'Login', 
      error: null, 
      success: role === 'athlete' 
        ? 'Registration successful! Your athlete profile is created and pending administrator verification. Please log in to complete your stats.'
        : 'Registration successful! Your application is pending administrator review. You may log in once approved.' 
    });

  } catch (err) {
    console.error('Registration Error:', err);
    return res.render('auth/register', { title: 'Register', error: 'An unexpected database error occurred. Please try again.', success: null });
  }
};

// Render Login Page
exports.getLogin = (req, res) => {
  if (req.session.userId) {
    return res.redirect(`/dashboard/${req.session.userRole}`);
  }
  
  const error = req.query.error || null;
  const success = req.query.success || null;
  res.render('auth/login', { title: 'Login', error, success });
};

// Handle Login POST
exports.postLogin = async (req, res) => {
  const { email, password } = req.body;
  const db = getDB();

  if (!email || !password) {
    return res.render('auth/login', { title: 'Login', error: 'Please enter both email and password.', success: null });
  }

  try {
    const users = await db.query('SELECT * FROM users WHERE email = ?', [email]);
    if (!users || users.length === 0) {
      return res.render('auth/login', { title: 'Login', error: 'Invalid email or password.', success: null });
    }

    const user = users[0];

    // Verify Password
    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return res.render('auth/login', { title: 'Login', error: 'Invalid email or password.', success: null });
    }

    // Save details in session
    req.session.userId = user.id;
    req.session.userRole = user.role;
    req.session.user = user;

    // Check Redirects
    const redirectUrl = req.session.redirectUrl || `/dashboard/${user.role}`;
    delete req.session.redirectUrl;

    return res.redirect(redirectUrl);

  } catch (err) {
    console.error('Login error:', err);
    return res.render('auth/login', { title: 'Login', error: 'An unexpected system error occurred.', success: null });
  }
};

// Handle Logout
exports.logout = (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('Logout error:', err);
    }
    res.redirect('/');
  });
};

// Render Admin Login Page
exports.getAdminLogin = (req, res) => {
  if (req.session.userId && req.session.userRole === 'admin') {
    return res.redirect('/dashboard/admin');
  }
  
  const error = req.query.error || null;
  const success = req.query.success || null;
  res.render('auth/admin-login', { title: 'Admin Login', error, success });
};

// Handle Admin Login POST
exports.postAdminLogin = async (req, res) => {
  const { email, password } = req.body;
  const db = getDB();

  if (!email || !password) {
    return res.render('auth/admin-login', { title: 'Admin Login', error: 'Please enter both email and password.', success: null });
  }

  try {
    const users = await db.query('SELECT * FROM users WHERE email = ?', [email]);
    if (!users || users.length === 0) {
      return res.render('auth/admin-login', { title: 'Admin Login', error: 'Invalid admin credentials.', success: null });
    }

    const user = users[0];

    if (user.role !== 'admin') {
      return res.render('auth/admin-login', { title: 'Admin Login', error: 'Access Denied. This terminal is strictly reserved for administrators.', success: null });
    }

    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return res.render('auth/admin-login', { title: 'Admin Login', error: 'Invalid admin credentials.', success: null });
    }

    // Save details in session
    req.session.userId = user.id;
    req.session.userRole = user.role;
    req.session.user = user;

    return res.redirect('/dashboard/admin');

  } catch (err) {
    console.error('Admin Login error:', err);
    return res.render('auth/admin-login', { title: 'Admin Login', error: 'An unexpected system error occurred.', success: null });
  }
};
