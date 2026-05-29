// controllers/athleteController.js - Athlete Workflows
const { getDB } = require('../config/db');
const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs');

// Recalculate athlete composite rating based on evaluations & GPA
async function recalculateRating(athleteId, db) {
  try {
    // 1. Get evaluations
    const evals = await db.query('SELECT rating, type FROM evaluations WHERE athlete_id = ?', [athleteId]);
    
    // 2. Get GPA
    const athleteRows = await db.query('SELECT gpa FROM athletes WHERE id = ?', [athleteId]);
    if (athleteRows.length === 0) return;
    const gpa = parseFloat(athleteRows[0].gpa) || 0.00;

    let coachSum = 0;
    let coachCount = 0;
    let lectSum = 0;
    let lectCount = 0;

    for (const e of evals) {
      if (e.type === 'performance') {
        coachSum += e.rating;
        coachCount++;
      } else if (e.type === 'academic') {
        lectSum += e.rating;
        lectCount++;
      }
    }

    // Default average ratings
    const coachAvg = coachCount > 0 ? (coachSum / coachCount) : 4.00; // default 4-star baseline
    const lectAvg = lectCount > 0 ? (lectSum / lectCount) : 4.00;

    // Convert GPA to 5-scale: GPA / 4.0 * 5.0
    const gpaOn5Scale = Math.min((gpa / 4.0) * 5.0, 5.0);

    // AI/Weighted Rating Score: 
    // - Coach evaluations (Performance) = 40%
    // - Lecturer evaluations (Academic reviews) = 25%
    // - GPA (Actual grades) = 35%
    const compositeScore = (coachAvg * 0.40) + (lectAvg * 0.25) + (gpaOn5Scale * 0.35);
    const finalRating = Math.max(0.0, Math.min(5.0, Math.round(compositeScore * 100) / 100));

    await db.query('UPDATE athletes SET rating = ? WHERE id = ?', [finalRating, athleteId]);
  } catch (err) {
    console.error('Error recalculating rating:', err);
  }
}

// 1. Renders Athlete Dashboard
exports.getDashboard = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;

  try {
    // Get athlete profile
    const athleteRows = await db.query('SELECT * FROM athletes WHERE user_id = ?', [userId]);
    if (athleteRows.length === 0) {
      return res.redirect('/auth/logout?error=Profile not provisioned properly.');
    }
    const athlete = athleteRows[0];

    // Recalculate composite rating to stay accurate
    await recalculateRating(athlete.id, db);

    // Get fresh athlete data
    const updatedAthleteRows = await db.query('SELECT * FROM athletes WHERE id = ?', [athlete.id]);
    const freshAthlete = updatedAthleteRows[0];

    // Get athletic statistics
    const stats = await db.query('SELECT id, stat_name, stat_value FROM athlete_statistics WHERE athlete_id = ?', [athlete.id]);

    // Get skills
    const skills = await db.query('SELECT id, skill_name, proficiency FROM athlete_skills WHERE athlete_id = ?', [athlete.id]);

    // Get academic records
    const academics = await db.query('SELECT id, subject, grade, semester FROM academic_records WHERE athlete_id = ?', [athlete.id]);

    // Get matching scholarships based on sport category
    const scholarships = await db.query(
      `SELECT s.*, u.name as university_name 
       FROM scholarships s 
       JOIN universities u ON s.university_id = u.id 
       WHERE s.sport_category = ? 
       ORDER BY s.deadline ASC LIMIT 4`,
      [freshAthlete.sport]
    );

    // Get submitted applications
    const applications = await db.query(
      `SELECT a.*, s.title as scholarship_title, s.amount, u.name as university_name 
       FROM applications a 
       JOIN scholarships s ON a.scholarship_id = s.id 
       JOIN universities u ON s.university_id = u.id 
       WHERE a.athlete_id = ? 
       ORDER BY a.created_at DESC`,
      [athlete.id]
    );

    // Get evaluations
    const evaluations = await db.query(
      `SELECT e.*, 
              CASE 
                WHEN u.role = 'coach' THEN (SELECT name FROM coaches WHERE user_id = u.id)
                WHEN u.role = 'lecturer' THEN (SELECT name FROM lecturers WHERE user_id = u.id)
                ELSE 'System Evaluator'
              END as evaluator_name, u.role as evaluator_role
       FROM evaluations e
       JOIN users u ON e.evaluator_id = u.id
       WHERE e.athlete_id = ? 
       ORDER BY e.created_at DESC`,
      [athlete.id]
    );

    // Get recent messages limit 3
    const recentMessages = await db.query(
      `SELECT m.*, 
              CASE 
                WHEN u.role = 'university' THEN (SELECT name FROM universities WHERE user_id = u.id)
                WHEN u.role = 'coach' THEN (SELECT name FROM coaches WHERE user_id = u.id)
                WHEN u.role = 'lecturer' THEN (SELECT name FROM lecturers WHERE user_id = u.id)
                ELSE 'Administrator'
              END as sender_name
       FROM messages m
       JOIN users u ON m.sender_id = u.id
       WHERE m.receiver_id = ? 
       ORDER BY m.created_at DESC LIMIT 3`,
      [userId]
    );

    res.render('athlete/dashboard', {
      title: 'Athlete Dashboard',
      athlete: freshAthlete,
      stats,
      skills,
      academics,
      scholarships,
      applications,
      evaluations,
      messages: recentMessages,
      user: req.session.user
    });

  } catch (err) {
    console.error('Error loading athlete dashboard:', err);
    res.redirect('/?error=Could not load dashboard metrics.');
  }
};

// 2. Renders Athlete Profile Edit Page
exports.getProfile = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;

  try {
    const athleteRows = await db.query('SELECT * FROM athletes WHERE user_id = ?', [userId]);
    if (athleteRows.length === 0) return res.redirect('/?error=Profile missing.');
    const athlete = athleteRows[0];

    const stats = await db.query('SELECT * FROM athlete_statistics WHERE athlete_id = ?', [athlete.id]);
    const skills = await db.query('SELECT * FROM athlete_skills WHERE athlete_id = ?', [athlete.id]);
    const videos = await db.query('SELECT * FROM highlight_videos WHERE athlete_id = ?', [athlete.id]);
    const academics = await db.query('SELECT * FROM academic_records WHERE athlete_id = ?', [athlete.id]);

    res.render('athlete/profile', {
      title: 'Edit Athlete Profile',
      athlete,
      stats,
      skills,
      videos,
      academics,
      user: req.session.user,
      error: req.query.error || null,
      success: req.query.success || null
    });
  } catch (err) {
    console.error('Error loading profile editor:', err);
    res.redirect('/dashboard/athlete?error=Could not retrieve profile settings.');
  }
};

// 3. Handle Profile Updates
exports.postUpdateProfile = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { fullName, sport, country, bio, school, gradYear, gpa } = req.body;

  try {
    const athleteRows = await db.query('SELECT id, profile_image FROM athletes WHERE user_id = ?', [userId]);
    if (athleteRows.length === 0) return res.redirect('/?error=Profile missing');
    const athleteId = athleteRows[0].id;

    // Check if new profile picture was uploaded via multer
    let imagePath = athleteRows[0].profile_image;
    if (req.file) {
      imagePath = `/uploads/${req.file.filename}`;
    }

    const gpaFloat = parseFloat(gpa) || 0.00;
    const gradInt = parseInt(gradYear) || 0;

    await db.query(
      `UPDATE athletes 
       SET full_name = ?, sport = ?, country = ?, bio = ?, school = ?, grad_year = ?, gpa = ?, profile_image = ? 
       WHERE id = ?`,
      [fullName, sport, country, bio, school, gradInt, gpaFloat, imagePath, athleteId]
    );

    // Recalculate rating to apply new GPA weight
    await recalculateRating(athleteId, db);

    res.redirect('/athlete/profile?success=Profile successfully updated!');
  } catch (err) {
    console.error('Profile update failed:', err);
    res.redirect('/athlete/profile?error=Failed to save profile changes.');
  }
};

// Skills CRUD
exports.postAddSkill = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { skillName, proficiency } = req.body;

  try {
    const athleteRows = await db.query('SELECT id FROM athletes WHERE user_id = ?', [userId]);
    const athId = athleteRows[0].id;

    await db.query(
      'INSERT INTO athlete_skills (athlete_id, skill_name, proficiency) VALUES (?, ?, ?)',
      [athId, skillName, parseInt(proficiency) || 50]
    );

    res.redirect('/athlete/profile?success=Skill successfully added!');
  } catch (err) {
    res.redirect('/athlete/profile?error=Could not add skill.');
  }
};

exports.postDeleteSkill = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { id } = req.params;

  try {
    const athleteRows = await db.query('SELECT id FROM athletes WHERE user_id = ?', [userId]);
    const athId = athleteRows[0].id;

    await db.query('DELETE FROM athlete_skills WHERE id = ? AND athlete_id = ?', [id, athId]);
    res.redirect('/athlete/profile?success=Skill removed.');
  } catch (err) {
    res.redirect('/athlete/profile?error=Failed to delete skill.');
  }
};

// Stats CRUD
exports.postAddStat = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { statName, statValue } = req.body;

  try {
    const athleteRows = await db.query('SELECT id FROM athletes WHERE user_id = ?', [userId]);
    const athId = athleteRows[0].id;

    await db.query(
      'INSERT INTO athlete_statistics (athlete_id, stat_name, stat_value) VALUES (?, ?, ?)',
      [athId, statName, statValue]
    );
    res.redirect('/athlete/profile?success=Statistic logged!');
  } catch (err) {
    res.redirect('/athlete/profile?error=Failed to log statistic.');
  }
};

exports.postDeleteStat = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { id } = req.params;

  try {
    const athleteRows = await db.query('SELECT id FROM athletes WHERE user_id = ?', [userId]);
    const athId = athleteRows[0].id;

    await db.query('DELETE FROM athlete_statistics WHERE id = ? AND athlete_id = ?', [id, athId]);
    res.redirect('/athlete/profile?success=Statistic removed.');
  } catch (err) {
    res.redirect('/athlete/profile?error=Failed to delete statistic.');
  }
};

// Academic Reports CRUD
exports.postAddAcademic = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { subject, grade, semester } = req.body;

  try {
    const athleteRows = await db.query('SELECT id FROM athletes WHERE user_id = ?', [userId]);
    const athId = athleteRows[0].id;

    await db.query(
      'INSERT INTO academic_records (athlete_id, subject, grade, semester) VALUES (?, ?, ?, ?)',
      [athId, subject, grade, semester]
    );
    res.redirect('/athlete/profile?success=Academic record inserted.');
  } catch (err) {
    res.redirect('/athlete/profile?error=Failed to add record.');
  }
};

exports.postDeleteAcademic = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { id } = req.params;

  try {
    const athleteRows = await db.query('SELECT id FROM athletes WHERE user_id = ?', [userId]);
    const athId = athleteRows[0].id;

    await db.query('DELETE FROM academic_records WHERE id = ? AND athlete_id = ?', [id, athId]);
    res.redirect('/athlete/profile?success=Academic record removed.');
  } catch (err) {
    res.redirect('/athlete/profile?error=Failed to delete academic row.');
  }
};

// Video highlights CRUD
exports.postAddVideo = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { videoUrl, title, duration } = req.body;

  try {
    const athleteRows = await db.query('SELECT id FROM athletes WHERE user_id = ?', [userId]);
    const athId = athleteRows[0].id;

    await db.query(
      'INSERT INTO highlight_videos (athlete_id, video_url, title, duration) VALUES (?, ?, ?, ?)',
      [athId, videoUrl, title, duration || '3:00']
    );
    res.redirect('/athlete/profile?success=Highlight video linked!');
  } catch (err) {
    res.redirect('/athlete/profile?error=Failed to add highlight tape.');
  }
};

exports.postDeleteVideo = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { id } = req.params;

  try {
    const athleteRows = await db.query('SELECT id FROM athletes WHERE user_id = ?', [userId]);
    const athId = athleteRows[0].id;

    await db.query('DELETE FROM highlight_videos WHERE id = ? AND athlete_id = ?', [id, athId]);
    res.redirect('/athlete/profile?success=Video link removed.');
  } catch (err) {
    res.redirect('/athlete/profile?error=Could not delete video.');
  }
};

// Submit Scholarship Application
exports.postApplyScholarship = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;
  const { scholarshipId, coverLetter } = req.body;

  try {
    const athleteRows = await db.query('SELECT id FROM athletes WHERE user_id = ?', [userId]);
    const athId = athleteRows[0].id;

    // Check if already applied
    const existing = await db.query(
      'SELECT id FROM applications WHERE athlete_id = ? AND scholarship_id = ?',
      [athId, scholarshipId]
    );

    if (existing && existing.length > 0) {
      return res.redirect('/dashboard/athlete?error=You have already applied for this scholarship.');
    }

    await db.query(
      'INSERT INTO applications (athlete_id, scholarship_id, status, cover_letter) VALUES (?, ?, ?, ?)',
      [athId, scholarshipId, 'pending', coverLetter || '']
    );

    // Notify the university user
    const uniDetails = await db.query(
      'SELECT u.user_id FROM scholarships s JOIN universities u ON s.university_id = u.id WHERE s.id = ?',
      [scholarshipId]
    );
    if (uniDetails.length > 0) {
      const uniUserId = uniDetails[0].user_id;
      const athName = athleteRows[0].full_name || 'An athlete';
      await db.query(
        'INSERT INTO notifications (user_id, title, content) VALUES (?, ?, ?)',
        [uniUserId, 'New Application Received', `${athName} has applied to your scholarship posting.`]
      );
    }

    res.redirect('/dashboard/athlete?success=Application successfully submitted!');
  } catch (err) {
    console.error('Apply scholarship failed:', err);
    res.redirect('/dashboard/athlete?error=Failed to submit application.');
  }
};

// Export Athlete Resume CV in Sleek Professional PDF format
exports.exportCV = async (req, res) => {
  const db = getDB();
  const athleteId = req.params.id;

  try {
    // 1. Fetch all detailed information
    const athleteRows = await db.query('SELECT * FROM athletes WHERE id = ?', [athleteId]);
    if (athleteRows.length === 0) return res.status(404).send('Athlete not found.');
    const athlete = athleteRows[0];

    const stats = await db.query('SELECT * FROM athlete_statistics WHERE athlete_id = ?', [athlete.id]);
    const skills = await db.query('SELECT * FROM athlete_skills WHERE athlete_id = ?', [athlete.id]);
    const academics = await db.query('SELECT * FROM academic_records WHERE athlete_id = ?', [athlete.id]);
    const evaluations = await db.query(
      `SELECT e.*, 
              CASE 
                WHEN u.role = 'coach' THEN (SELECT name FROM coaches WHERE user_id = u.id)
                WHEN u.role = 'lecturer' THEN (SELECT name FROM lecturers WHERE user_id = u.id)
                ELSE 'System Scout'
              END as evaluator_name
       FROM evaluations e
       JOIN users u ON e.evaluator_id = u.id
       WHERE e.athlete_id = ? AND e.rating >= 4 LIMIT 2`,
      [athlete.id]
    );

    // 2. Initialize PDFKit document
    const doc = new PDFDocument({ margin: 50, size: 'A4' });

    // Stream PDF directly to client response
    res.setHeader('Content-disposition', `attachment; filename=Athletic_CV_${athlete.full_name.replace(/\s+/g, '_')}.pdf`);
    res.setHeader('Content-type', 'application/pdf');
    doc.pipe(res);

    // --- DESIGN SYSTEM VALUES ---
    const primaryColor = '#0d0e12'; // Slate Obsidian
    const accentGreen = '#00e676'; // Neon sports emerald
    const accentGold = '#d4af37';  // Gold medal gold
    const textMuted = '#5c6370';
    const textDark = '#1e222b';

    // Top Header Banner
    doc.rect(0, 0, 595.28, 140).fill(primaryColor);

    // Decorative Accent Line
    doc.rect(0, 137, 595.28, 3).fill(accentGreen);

    // Title / Header Texts
    doc.fillColor('#ffffff')
       .font('Helvetica-Bold')
       .fontSize(24)
       .text(athlete.full_name, 50, 40);

    doc.fillColor(accentGreen)
       .font('Helvetica-Bold')
       .fontSize(12)
       .text(`${athlete.sport.toUpperCase()} PROSPECT  |  CLASS OF ${athlete.grad_year || 'N/A'}`, 50, 70);

    doc.fillColor('#ffffff')
       .font('Helvetica')
       .fontSize(10)
       .text(`Origin: ${athlete.country}   |   GPA: ${athlete.gpa.toFixed(2)}   |   Platform Rating: ${athlete.rating.toFixed(2)} / 5.0 ★`, 50, 95);

    // Body content grid placement
    let y = 160;

    // LEFT COLUMN: Profile Bio, Skills & Academic Transcripts (X: 50 to 300)
    doc.fillColor(primaryColor)
       .font('Helvetica-Bold')
       .fontSize(14)
       .text('ATHLETIC PROFILE & BIOGRAPHY', 50, y);
    
    doc.rect(50, y + 18, 230, 1.5).fill(accentGreen);
    
    doc.fillColor(textDark)
       .font('Helvetica')
       .fontSize(9.5)
       .text(athlete.bio || 'Dedicated student-athlete with complete commitment to training and studies.', 50, y + 27, { width: 230, align: 'left', lineGap: 3 });

    // Skills radar bars
    let skillsY = y + 120;
    doc.fillColor(primaryColor)
       .font('Helvetica-Bold')
       .fontSize(14)
       .text('CORE PERFORMANCE SKILLS', 50, skillsY);
    
    doc.rect(50, skillsY + 18, 230, 1.5).fill(accentGreen);
    
    let barY = skillsY + 27;
    if (skills.length === 0) {
      doc.fillColor(textMuted).font('Helvetica-Oblique').fontSize(9.5).text('No metrics logged yet.', 50, barY);
    } else {
      skills.forEach(s => {
        doc.fillColor(textDark)
           .font('Helvetica-Bold')
           .fontSize(9)
           .text(`${s.skill_name} (${s.proficiency}%)`, 50, barY);
        
        // Draw skill background bar
        doc.rect(50, barY + 11, 230, 6).fill('#e5e5e5');
        // Draw skill progress bar
        doc.rect(50, barY + 11, (s.proficiency / 100) * 230, 6).fill(accentGreen);
        
        barY += 27;
      });
    }

    // RIGHT COLUMN: Key Statistics & Academic transcripts (X: 315 to 545)
    doc.fillColor(primaryColor)
       .font('Helvetica-Bold')
       .fontSize(14)
       .text('OFFICIAL SPORT METRICS', 315, y);
    
    doc.rect(315, y + 18, 230, 1.5).fill(accentGold);

    let statY = y + 27;
    if (stats.length === 0) {
      doc.fillColor(textMuted).font('Helvetica-Oblique').fontSize(9.5).text('No official stats recorded.', 315, statY);
    } else {
      stats.forEach(st => {
        // Draw glassmorphic-style container line for each statistic
        doc.rect(315, statY, 230, 20).fill('#f7f9fa');
        doc.rect(315, statY, 3, 20).fill(accentGold);
        
        doc.fillColor(textDark)
           .font('Helvetica')
           .fontSize(9)
           .text(st.stat_name, 325, statY + 5);

        doc.fillColor(primaryColor)
           .font('Helvetica-Bold')
           .fontSize(10)
           .text(st.stat_value, 480, statY + 5, { width: 55, align: 'right' });

        statY += 25;
      });
    }

    // Academic reports
    let academicY = y + 160;
    doc.fillColor(primaryColor)
       .font('Helvetica-Bold')
       .fontSize(14)
       .text('ACADEMIC REPORT CARD', 315, academicY);
    
    doc.rect(315, academicY + 18, 230, 1.5).fill(accentGold);

    let acadY = academicY + 27;
    if (academics.length === 0) {
      doc.fillColor(textMuted).font('Helvetica-Oblique').fontSize(9.5).text('No classroom transcripts recorded.', 315, acadY);
    } else {
      academics.forEach(ac => {
        doc.fillColor(textDark)
           .font('Helvetica-Bold')
           .fontSize(9)
           .text(ac.subject, 315, acadY);

        doc.fillColor(textMuted)
           .font('Helvetica')
           .fontSize(8.5)
           .text(ac.semester, 315, acadY + 10);

        doc.fillColor(accentGold)
           .font('Helvetica-Bold')
           .fontSize(11)
           .text(ac.grade, 515, acadY, { width: 30, align: 'right' });

        doc.rect(315, acadY + 22, 230, 0.5).fill('#e0e0e0');
        acadY += 27;
      });
    }

    // EVALUATIONS & RECOMMENDATIONS (Lower full-page box)
    let evalY = 460;
    doc.fillColor(primaryColor)
       .font('Helvetica-Bold')
       .fontSize(14)
       .text('COACH & LECTURER VERIFIED TESTIMONIALS', 50, evalY);
    
    doc.rect(50, evalY + 18, 495, 1.5).fill(primaryColor);

    let testY = evalY + 27;
    if (evaluations.length === 0) {
      doc.fillColor(textMuted)
         .font('Helvetica-Oblique')
         .fontSize(9.5)
         .text('No verified recommendations have been logged yet.', 50, testY);
    } else {
      evaluations.forEach(e => {
        doc.rect(50, testY, 495, 55).fill('#f4f6f8');
        doc.rect(50, testY, 3, 55).fill(accentGreen);

        doc.fillColor(primaryColor)
           .font('Helvetica-Bold')
           .fontSize(9)
           .text(`${e.evaluator_name.toUpperCase()} (★ ${e.rating}.0 / 5.0 Rating)`, 60, testY + 7);

        doc.fillColor(textDark)
           .font('Helvetica-Oblique')
           .fontSize(8.5)
           .text(`"${e.comments || 'No evaluation comments uploaded.'}"`, 60, testY + 22, { width: 470, height: 28 });

        testY += 63;
      });
    }

    // Document Footer
    doc.rect(0, 800, 595.28, 42).fill(primaryColor);
    doc.fillColor('#ffffff')
       .font('Helvetica')
       .fontSize(8.5)
       .text('Verified Athlete CV generated securely by Elite Athlete Recruitment Platform (c) 2026', 0, 815, { width: 595.28, align: 'center' });

    // End stream
    doc.end();

  } catch (err) {
    console.error('PDF CV Export failed:', err);
    res.status(500).send('Fatal error occurred compiling the Athletic CV PDF.');
  }
};

// 4. Retrieve complete Athlete Scouting Sheet records as JSON (for public directory AJAX modal)
exports.getScoutSheet = async (req, res) => {
  const db = getDB();
  const athleteId = req.params.id;

  try {
    const athleteRows = await db.query('SELECT * FROM athletes WHERE id = ?', [athleteId]);
    if (athleteRows.length === 0) {
      return res.status(404).json({ success: false, error: 'Athlete not found.' });
    }
    const athlete = athleteRows[0];

    const stats = await db.query('SELECT * FROM athlete_statistics WHERE athlete_id = ?', [athlete.id]);
    const skills = await db.query('SELECT * FROM athlete_skills WHERE athlete_id = ?', [athlete.id]);
    const academics = await db.query('SELECT * FROM academic_records WHERE athlete_id = ?', [athlete.id]);
    const videos = await db.query('SELECT * FROM highlight_videos WHERE athlete_id = ?', [athlete.id]);
    const evaluations = await db.query(
      `SELECT e.*, 
              CASE 
                WHEN u.role = 'coach' THEN (SELECT name FROM coaches WHERE user_id = u.id)
                WHEN u.role = 'lecturer' THEN (SELECT name FROM lecturers WHERE user_id = u.id)
                ELSE 'System Scout'
              END as evaluator_name, u.role as evaluator_role
       FROM evaluations e
       JOIN users u ON e.evaluator_id = u.id
       WHERE e.athlete_id = ? 
       ORDER BY e.created_at DESC`,
      [athlete.id]
    );

    // Package everything together
    const completeAthlete = {
      ...athlete,
      stats,
      skills,
      academics,
      videos,
      evaluations
    };

    res.json({
      success: true,
      athlete: completeAthlete
    });

  } catch (err) {
    console.error('AJAX Scout Sheet query failed:', err);
    res.status(500).json({ success: false, error: 'Failed to compile candidate metrics.' });
  }
};
