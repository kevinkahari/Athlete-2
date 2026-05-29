// controllers/evalController.js - Athletic and Academic Evaluations
const { getDB } = require('../config/db');

// Reuse composite rating calculator
async function recalculateRating(athleteId, db) {
  try {
    const evals = await db.query('SELECT rating, type FROM evaluations WHERE athlete_id = ?', [athleteId]);
    const athleteRows = await db.query('SELECT gpa FROM athletes WHERE id = ?', [athleteId]);
    if (athleteRows.length === 0) return;
    const gpa = parseFloat(athleteRows[0].gpa) || 0.00;

    let coachSum = 0, coachCount = 0;
    let lectSum = 0, lectCount = 0;

    for (const e of evals) {
      if (e.type === 'performance') {
        coachSum += e.rating;
        coachCount++;
      } else if (e.type === 'academic') {
        lectSum += e.rating;
        lectCount++;
      }
    }

    const coachAvg = coachCount > 0 ? (coachSum / coachCount) : 4.00;
    const lectAvg = lectCount > 0 ? (lectSum / lectCount) : 4.00;
    const gpaOn5Scale = Math.min((gpa / 4.0) * 5.0, 5.0);

    const compositeScore = (coachAvg * 0.40) + (lectAvg * 0.25) + (gpaOn5Scale * 0.35);
    const finalRating = Math.max(0.0, Math.min(5.0, Math.round(compositeScore * 100) / 100));

    await db.query('UPDATE athletes SET rating = ? WHERE id = ?', [finalRating, athleteId]);
  } catch (err) {
    console.error('Error recalculating rating in eval controller:', err);
  }
}

// 1. Coach Dashboard
exports.getCoachDashboard = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;

  try {
    const coachRows = await db.query('SELECT * FROM coaches WHERE user_id = ?', [userId]);
    if (coachRows.length === 0) return res.redirect('/auth/logout?error=Profile issue.');
    const coach = coachRows[0];

    // Get all athletes to evaluate
    const athletes = await db.query('SELECT id, full_name, sport, country, rating FROM athletes ORDER BY full_name ASC');

    // Get evaluations written by this coach
    const evaluations = await db.query(
      `SELECT e.*, ath.full_name as athlete_name, ath.sport 
       FROM evaluations e
       JOIN athletes ath ON e.athlete_id = ath.id
       WHERE e.evaluator_id = ? AND e.type = 'performance'
       ORDER BY e.created_at DESC`,
      [userId]
    );

    res.render('coach/dashboard', {
      title: 'Coach Dashboard',
      coach,
      athletes,
      evaluations,
      user: req.session.user
    });
  } catch (err) {
    console.error('Error loading coach dashboard:', err);
    res.redirect('/?error=Could not load coach panel.');
  }
};

// 2. Lecturer Dashboard
exports.getLecturerDashboard = async (req, res) => {
  const db = getDB();
  const userId = req.session.userId;

  try {
    const lectRows = await db.query('SELECT * FROM lecturers WHERE user_id = ?', [userId]);
    if (lectRows.length === 0) return res.redirect('/auth/logout?error=Profile issue.');
    const lecturer = lectRows[0];

    // Get athletes
    const athletes = await db.query('SELECT id, full_name, sport, gpa, rating FROM athletes ORDER BY full_name ASC');

    // Get evaluations authored by this lecturer
    const evaluations = await db.query(
      `SELECT e.*, ath.full_name as athlete_name 
       FROM evaluations e
       JOIN athletes ath ON e.athlete_id = ath.id
       WHERE e.evaluator_id = ? AND e.type = 'academic'
       ORDER BY e.created_at DESC`,
      [userId]
    );

    // Get academic records added by this school system
    const transcripts = await db.query(
      `SELECT ar.*, ath.full_name as athlete_name 
       FROM academic_records ar
       JOIN athletes ath ON ar.athlete_id = ath.id
       ORDER BY ar.id DESC LIMIT 15`
    );

    res.render('lecturer/dashboard', {
      title: 'Lecturer Dashboard',
      lecturer,
      athletes,
      evaluations,
      transcripts,
      user: req.session.user
    });
  } catch (err) {
    console.error('Error loading lecturer dashboard:', err);
    res.redirect('/?error=Could not load lecturer panel.');
  }
};

// 3. Post an Athlete Evaluation (Coach or Lecturer)
exports.postSubmitEvaluation = async (req, res) => {
  const db = getDB();
  const evaluatorId = req.session.userId;
  const evaluatorRole = req.session.userRole;
  const { athleteId, rating, comments } = req.body;

  const evalType = evaluatorRole === 'coach' ? 'performance' : 'academic';

  try {
    // 1. Insert evaluation
    await db.query(
      'INSERT INTO evaluations (evaluator_id, athlete_id, type, rating, comments) VALUES (?, ?, ?, ?, ?)',
      [evaluatorId, athleteId, evalType, parseInt(rating) || 5, comments || '']
    );

    // 2. Recalculate rating
    await recalculateRating(athleteId, db);

    // 3. Send notification to athlete
    const athDetails = await db.query('SELECT user_id, full_name FROM athletes WHERE id = ?', [athleteId]);
    if (athDetails.length > 0) {
      const athUserId = athDetails[0].user_id;
      const evaluatorName = evaluatorRole === 'coach' ? 'A coach' : 'A lecturer';
      await db.query(
        'INSERT INTO notifications (user_id, title, content) VALUES (?, ?, ?)',
        [athUserId, 'New Profile Evaluation', `${evaluatorName} has posted a new ${evalType} evaluation on your profile.`]
      );
    }

    res.redirect(`/dashboard/${evaluatorRole}?success=Evaluation successfully submitted and logged.`);
  } catch (err) {
    console.error('Submit evaluation error:', err);
    res.redirect(`/dashboard/${evaluatorRole}?error=Failed to submit evaluation.`);
  }
};

// 4. Post a Grade / Academic Report (Lecturer only)
exports.postSubmitGrade = async (req, res) => {
  const db = getDB();
  const { athleteId, subject, grade, semester } = req.body;

  try {
    await db.query(
      'INSERT INTO academic_records (athlete_id, subject, grade, semester) VALUES (?, ?, ?, ?)',
      [athleteId, subject, grade, semester]
    );

    // Dynamic GPA calculation simulation:
    // Convert grades (A=4, B=3, C=2, D=1, F=0) and update athlete GPA
    const gradesRows = await db.query('SELECT grade FROM academic_records WHERE athlete_id = ?', [athleteId]);
    if (gradesRows.length > 0) {
      let sum = 0;
      let count = 0;
      
      const gradeMap = {
        'A': 4.0, 'A-': 3.7,
        'B+': 3.3, 'B': 3.0, 'B-': 2.7,
        'C+': 2.3, 'C': 2.0, 'C-': 1.7,
        'D': 1.0, 'F': 0.0
      };

      for (const g of gradesRows) {
        const cleanGrade = g.grade.trim().toUpperCase();
        if (gradeMap[cleanGrade] !== undefined) {
          sum += gradeMap[cleanGrade];
          count++;
        }
      }

      if (count > 0) {
        const calculatedGpa = Math.round((sum / count) * 100) / 100;
        await db.query('UPDATE athletes SET gpa = ? WHERE id = ?', [calculatedGpa, athleteId]);
      }
    }

    // Recalculate overall rating with new GPA weight
    await recalculateRating(athleteId, db);

    // Notify athlete
    const athDetails = await db.query('SELECT user_id FROM athletes WHERE id = ?', [athleteId]);
    if (athDetails.length > 0) {
      await db.query(
        'INSERT INTO notifications (user_id, title, content) VALUES (?, ?, ?)',
        [athDetails[0].user_id, 'Academic Record Updated', `A new grade has been added for ${subject}. Your GPA has been updated.`]
      );
    }

    res.redirect('/dashboard/lecturer?success=Grade record successfully posted to transcripts.');
  } catch (err) {
    console.error('Submit grade error:', err);
    res.redirect('/dashboard/lecturer?error=Failed to submit grade card.');
  }
};
