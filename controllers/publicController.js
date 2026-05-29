// controllers/publicController.js - Public Portal Controller
const { getDB } = require('../config/db');

// 1. Landing Page
exports.getIndex = async (req, res) => {
  const db = getDB();
  try {
    // Pull high level statistics for count indicators
    const athletesCount = await db.query('SELECT COUNT(*) as total FROM athletes');
    const unisCount = await db.query('SELECT COUNT(*) as total FROM universities');
    const scholCount = await db.query('SELECT COUNT(*) as total FROM scholarships');

    // Retrieve high-performing featured athletes (5-star, ordered by rating descending)
    const featuredAthletes = await db.query(
      'SELECT id, full_name, sport, country, rating, gpa, profile_image FROM athletes ORDER BY rating DESC LIMIT 3'
    );

    // Retrieve latest scholarships
    const latestScholarships = await db.query(`
      SELECT s.*, u.name as university_name, u.logo as university_logo 
      FROM scholarships s
      JOIN universities u ON s.university_id = u.id
      ORDER BY s.created_at DESC LIMIT 3
    `);

    res.render('pages/index', {
      title: 'Home',
      stats: {
        athletes: athletesCount[0]?.total || 0,
        universities: unisCount[0]?.total || 0,
        scholarships: scholCount[0]?.total || 0
      },
      featured: featuredAthletes,
      scholarships: latestScholarships,
      user: req.session.user || null
    });
  } catch (err) {
    console.error('Error loading index page:', err);
    res.render('pages/index', {
      title: 'Home',
      stats: { athletes: 4, universities: 2, scholarships: 3 },
      featured: [],
      scholarships: [],
      user: req.session.user || null,
      error: 'Failed to query live metrics from database.'
    });
  }
};

// 2. Athlete Discovery Directory with dynamic query filters
exports.getAthletes = async (req, res) => {
  const db = getDB();
  const { search, sport, country, rating } = req.query;

  try {
    let sql = `
      SELECT a.*, u.email 
      FROM athletes a 
      JOIN users u ON a.user_id = u.id
      WHERE u.is_approved = 1
    `;
    const params = [];

    // Filter by name (case-insensitive search)
    if (search && search.trim() !== '') {
      sql += ` AND a.full_name LIKE ?`;
      params.push(`%${search.trim()}%`);
    }

    // Filter by sport category
    if (sport && sport !== 'All Sports') {
      sql += ` AND a.sport = ?`;
      params.push(sport);
    }

    // Filter by country
    if (country && country !== 'All Countries') {
      sql += ` AND a.country = ?`;
      params.push(country);
    }

    // Filter by rating baseline
    if (rating && rating !== 'All Ratings') {
      const minRating = parseFloat(rating);
      sql += ` AND a.rating >= ?`;
      params.push(minRating);
    }

    sql += ' ORDER BY a.rating DESC';

    const athletes = await db.query(sql, params);

    // Dynamic Lists for filter dropdowns
    const sportsList = await db.query('SELECT DISTINCT sport FROM athletes');
    const countriesList = await db.query('SELECT DISTINCT country FROM athletes');

    // Retrieve skills preview for each athlete
    for (let athlete of athletes) {
      athlete.skills = await db.query(
        'SELECT skill_name, proficiency FROM athlete_skills WHERE athlete_id = ? LIMIT 3',
        [athlete.id]
      );
    }

    res.render('pages/athletes', {
      title: 'Discover Athletes',
      athletes,
      sports: sportsList.map(s => s.sport),
      countries: countriesList.map(c => c.country),
      filters: { search, sport, country, rating },
      user: req.session.user || null
    });
  } catch (err) {
    console.error('Error loading athlete discovery page:', err);
    res.redirect('/?error=Discovery service currently unavailable.');
  }
};

// 3. Public Scholarship list & Universities index
exports.getUniversities = async (req, res) => {
  const db = getDB();
  const { sport } = req.query;

  try {
    let sql = `
      SELECT s.*, u.name as uni_name, u.location, u.logo, u.website 
      FROM scholarships s
      JOIN universities u ON s.university_id = u.id
    `;
    const params = [];

    if (sport && sport !== 'All') {
      sql += ` WHERE s.sport_category = ?`;
      params.push(sport);
    }

    sql += ' ORDER BY s.deadline ASC';

    const scholarships = await db.query(sql, params);
    
    // Aggregate university list
    const universities = await db.query('SELECT * FROM universities');

    // Sports filter catalog
    const sportsList = await db.query('SELECT DISTINCT sport_category FROM scholarships');

    res.render('pages/universities', {
      title: 'Scholarship Directory',
      scholarships,
      universities,
      sports: sportsList.map(s => s.sport_category),
      selectedSport: sport || 'All',
      user: req.session.user || null
    });
  } catch (err) {
    console.error('Error fetching scholarships:', err);
    res.redirect('/?error=Scholarship directory currently offline.');
  }
};

// 4. About & Info page
exports.getAbout = (req, res) => {
  res.render('pages/about', {
    title: 'About Us',
    user: req.session.user || null
  });
};

// 5. Contact page
exports.getContact = (req, res) => {
  res.render('pages/contact', {
    title: 'Contact Support',
    user: req.session.user || null
  });
};
