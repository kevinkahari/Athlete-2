// config/seed.js - High Fidelity Database Seeder
const bcrypt = require('bcryptjs');
const { initDB } = require('./db');

async function seedData() {
  console.log('🌱 Starting high-fidelity database seeding...');
  
  let db;
  try {
    db = await initDB();
  } catch (err) {
    console.error('Database connection failed in seeder:', err);
    return;
  }

  // Clear existing data (in order of dependencies)
  console.log('🧹 Purging any existing records to avoid duplicate conflicts...');
  const tables = [
    'saved_athletes', 'highlight_videos', 'academic_records', 
    'athlete_statistics', 'athlete_skills', 'evaluations', 
    'notifications', 'messages', 'applications', 'scholarships', 
    'lecturers', 'coaches', 'universities', 'athletes', 'users'
  ];
  
  for (const table of tables) {
    try {
      await db.query(`DELETE FROM ${table}`);
      // Reset autoincrement sequence in SQLite if applicable
      if (db.type === 'sqlite') {
        await db.query(`DELETE FROM sqlite_sequence WHERE name='${table}'`);
      }
    } catch (e) {
      // Ignore if table doesn't exist
    }
  }

  // Common password hash for test accounts: "password123"
  const passwordHash = await bcrypt.hash('password123', 10);

  // 1. Create Users
  console.log('👤 Seeding user accounts...');
  
  // Athlete Users
  const user1 = await db.query(`INSERT INTO users (email, password, role, is_approved) VALUES (?, ?, ?, ?)`, ['athlete@elite.com', passwordHash, 'athlete', 1]);
  const user2 = await db.query(`INSERT INTO users (email, password, role, is_approved) VALUES (?, ?, ?, ?)`, ['chloe@elite.com', passwordHash, 'athlete', 1]);
  const user3 = await db.query(`INSERT INTO users (email, password, role, is_approved) VALUES (?, ?, ?, ?)`, ['kenji@elite.com', passwordHash, 'athlete', 1]);
  const user4 = await db.query(`INSERT INTO users (email, password, role, is_approved) VALUES (?, ?, ?, ?)`, ['sarah@elite.com', passwordHash, 'athlete', 1]);

  // University Users
  const userUni = await db.query(`INSERT INTO users (email, password, role, is_approved) VALUES (?, ?, ?, ?)`, ['university@elite.com', passwordHash, 'university', 1]);
  const userUni2 = await db.query(`INSERT INTO users (email, password, role, is_approved) VALUES (?, ?, ?, ?)`, ['apex@elite.com', passwordHash, 'university', 1]);

  // Coach User
  const userCoach = await db.query(`INSERT INTO users (email, password, role, is_approved) VALUES (?, ?, ?, ?)`, ['coach@elite.com', passwordHash, 'coach', 1]);

  // Lecturer User
  const userLecturer = await db.query(`INSERT INTO users (email, password, role, is_approved) VALUES (?, ?, ?, ?)`, ['lecturer@elite.com', passwordHash, 'lecturer', 1]);

  // Admin User
  const userAdmin = await db.query(`INSERT INTO users (email, password, role, is_approved) VALUES (?, ?, ?, ?)`, ['admin@elite.com', passwordHash, 'admin', 1]);

  const athlete1Id = user1.insertId;
  const athlete2Id = user2.insertId;
  const athlete3Id = user3.insertId;
  const athlete4Id = user4.insertId;
  const uniId = userUni.insertId;
  const uni2Id = userUni2.insertId;
  const coachUserId = userCoach.insertId;
  const lecturerUserId = userLecturer.insertId;

  // 2. Create Athletes
  console.log('🏃 Seeding athlete profiles...');
  const ath1 = await db.query(`
    INSERT INTO athletes (user_id, full_name, sport, country, bio, profile_image, gpa, rating, school, grad_year) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [athlete1Id, 'Marcus Carter', 'Basketball', 'USA', 'Elite 6\'6" Point Guard with exceptional court vision, ball handling, and playmaking ability. Dedicated student-athlete seeking a Division I program that aligns with my athletic drive and business finance degree aspirations.', '/images/athlete1.jpg', 3.85, 4.80, 'Oakwood High School', 2026]
  );
  
  const ath2 = await db.query(`
    INSERT INTO athletes (user_id, full_name, sport, country, bio, profile_image, gpa, rating, school, grad_year) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [athlete2Id, 'Chloe Jenkins', 'Soccer', 'Canada', 'Agile and lethal striker with excellent finishing, spatial awareness, and acceleration. 3-time regional top scorer looking to bring scoring intensity and a strong teamwork ethic to a competitive collegiate program.', '/images/athlete2.jpg', 3.92, 4.90, 'Vancouver Preparatory', 2026]
  );

  const ath3 = await db.query(`
    INSERT INTO athletes (user_id, full_name, sport, country, bio, profile_image, gpa, rating, school, grad_year) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [athlete3Id, 'Kenji Sato', 'Track & Field', 'Japan', 'Blazing fast 100m/200m sprinter. National youth finalist with a personal best of 10.42 seconds in the 100m. Highly disciplined, academically resilient student seeking a competitive international track program.', '/images/athlete3.jpg', 3.70, 4.50, 'Kyoto High School', 2027]
  );

  const ath4 = await db.query(`
    INSERT INTO athletes (user_id, full_name, sport, country, bio, profile_image, gpa, rating, school, grad_year) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [athlete4Id, 'Sarah Lindqvist', 'Swimming', 'Sweden', 'Distinguished competitive swimmer specializing in 100m and 200m Butterfly. Nordic Junior Championship gold medalist. Committing to a rigorous sports science academic environment with championship-caliber swimming.', '/images/athlete4.jpg', 3.65, 4.20, 'Stockholm Sports Academy', 2026]
  );

  const ath1Id = ath1.insertId;
  const ath2Id = ath2.insertId;
  const ath3Id = ath3.insertId;
  const ath4Id = ath4.insertId;

  // 3. Create Universities
  console.log('🏛️ Seeding university profiles...');
  const university1 = await db.query(`
    INSERT INTO universities (user_id, name, location, logo, description, website) 
    VALUES (?, ?, ?, ?, ?, ?)`,
    [uniId, 'Pacific Rim University', 'California, USA', '/images/uni1.png', 'Pacific Rim University is a world-class institution combining rigorous academic standards with an elite NCAA Division I athletics legacy. We offer state-of-the-art training facilities, comprehensive academic support for student-athletes, and a gorgeous coastal campus.', 'https://pacrim.edu']
  );

  const university2 = await db.query(`
    INSERT INTO universities (user_id, name, location, logo, description, website) 
    VALUES (?, ?, ?, ?, ?, ?)`,
    [uni2Id, 'Apex Athletics Academy', 'London, UK', '/images/uni2.png', 'Apex Athletics is Europe\'s premier sporting university, famous for grooming Olympic-level athletes. With cutting-edge sports biomechanics labs and expert coaching panels, we offer unparalleled growth for track, soccer, and aquatic disciplines.', 'https://apexathletics.org']
  );

  const uni1DbId = university1.insertId;
  const uni2DbId = university2.insertId;

  // 4. Create Coaches
  console.log('📋 Seeding coach profiles...');
  await db.query(`
    INSERT INTO coaches (user_id, name, organization, title, is_approved) 
    VALUES (?, ?, ?, ?, ?)`,
    [coachUserId, 'Coach Charles Miller', 'Pacific Rim University', 'Head Men\'s Basketball Coach', 1]
  );

  // 5. Create Lecturers
  console.log('📚 Seeding lecturer profiles...');
  await db.query(`
    INSERT INTO lecturers (user_id, name, institution, department, is_approved) 
    VALUES (?, ?, ?, ?, ?)`,
    [lecturerUserId, 'Dr. Aris Thorne', 'Pacific Rim University', 'Kinesiology & Sports Science', 1]
  );

  // 6. Seed Athlete Skills
  console.log('🎯 Seeding athlete skills...');
  const skills = [
    // Marcus Carter (Basketball)
    { ath: ath1Id, name: 'Playmaking & Vision', prof: 94 },
    { ath: ath1Id, name: 'Ball Handling', prof: 90 },
    { ath: ath1Id, name: 'Mid-range Shooting', prof: 85 },
    { ath: ath1Id, name: 'Perimeter Defense', prof: 82 },
    // Chloe Jenkins (Soccer)
    { ath: ath2Id, name: 'Finishing & Shot Power', prof: 96 },
    { ath: ath2Id, name: 'Dribbling & Agility', prof: 92 },
    { ath: ath2Id, name: 'Sprint Speed', prof: 89 },
    { ath: ath2Id, name: 'Positioning', prof: 95 },
    // Kenji Sato (Track)
    { ath: ath3Id, name: 'Block Acceleration', prof: 98 },
    { ath: ath3Id, name: 'Top-End Velocity', prof: 95 },
    { ath: ath3Id, name: 'Stride Power', prof: 91 },
    // Sarah Lindqvist (Swimming)
    { ath: ath4Id, name: 'Butterfly Technique', prof: 94 },
    { ath: ath4Id, name: 'Underwater Dolphin Kick', prof: 88 },
    { ath: ath4Id, name: 'Cardio Endurance', prof: 92 }
  ];

  for (const s of skills) {
    await db.query(`INSERT INTO athlete_skills (athlete_id, skill_name, proficiency) VALUES (?, ?, ?)`, [s.ath, s.name, s.prof]);
  }

  // 7. Seed Athlete Statistics
  console.log('📊 Seeding athlete stats...');
  const stats = [
    // Marcus Carter
    { ath: ath1Id, name: 'Points Per Game', val: '22.4' },
    { ath: ath1Id, name: 'Assists Per Game', val: '8.7' },
    { ath: ath1Id, name: 'Steals Per Game', val: '2.1' },
    { ath: ath1Id, name: 'Free Throw %', val: '86.4%' },
    // Chloe Jenkins
    { ath: ath2Id, name: 'Goals (Season)', val: '28' },
    { ath: ath2Id, name: 'Assists (Season)', val: '12' },
    { ath: ath2Id, name: 'Shot Accuracy', val: '71.5%' },
    // Kenji Sato
    { ath: ath3Id, name: '100m PB', val: '10.42s' },
    { ath: ath3Id, name: '200m PB', val: '21.05s' },
    { ath: ath3Id, name: '60m Indoor PB', val: '6.71s' },
    // Sarah Lindqvist
    { ath: ath4Id, name: '100m Butterfly PB', val: '57.84s' },
    { ath: ath4Id, name: '200m Butterfly PB', val: '2:08.12' },
    { ath: ath4Id, name: 'Fina Points', val: '840' }
  ];

  for (const st of stats) {
    await db.query(`INSERT INTO athlete_statistics (athlete_id, stat_name, stat_value) VALUES (?, ?, ?)`, [st.ath, st.name, st.val]);
  }

  // 8. Seed Academic Records
  console.log('📖 Seeding academic reports...');
  const academics = [
    { ath: ath1Id, sub: 'Introduction to Business', gd: 'A', sem: 'Fall 2025' },
    { ath: ath1Id, sub: 'Pre-Calculus Algebra', gd: 'A-', sem: 'Fall 2025' },
    { ath: ath1Id, sub: 'English Composition', gd: 'B+', sem: 'Fall 2025' },
    
    { ath: ath2Id, sub: 'Physics I', gd: 'A', sem: 'Winter 2025' },
    { ath: ath2Id, sub: 'Advanced Calculus', gd: 'A', sem: 'Winter 2025' },
    { ath: ath2Id, sub: 'Chemistry Fundamentals', gd: 'A-', sem: 'Winter 2025' }
  ];

  for (const ac of academics) {
    await db.query(`INSERT INTO academic_records (athlete_id, subject, grade, semester) VALUES (?, ?, ?, ?)`, [ac.ath, ac.sub, ac.gd, ac.sem]);
  }

  // 9. Seed Highlight Videos
  console.log('🎥 Seeding highlight videos...');
  await db.query(`
    INSERT INTO highlight_videos (athlete_id, video_url, title, duration) 
    VALUES (?, ?, ?, ?)`, 
    [ath1Id, 'https://www.w3schools.com/html/mov_bbb.mp4', 'Oakwood High Championship Highlights - 35 Pts, 11 Asts', '4:12']
  );
  await db.query(`
    INSERT INTO highlight_videos (athlete_id, video_url, title, duration) 
    VALUES (?, ?, ?, ?)`, 
    [ath2Id, 'https://www.w3schools.com/html/movie.mp4', 'Chloe Jenkins - Striker Highlight Tape (Winter Cup Goals)', '3:30']
  );

  // 10. Seed Scholarships
  console.log('💰 Seeding university scholarships...');
  const schol1 = await db.query(`
    INSERT INTO scholarships (university_id, title, sport_category, amount, deadline, requirements, description) 
    VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [uni1DbId, 'Gold Medal Basketball Scholarship', 'Basketball', 'Full Tuition + Room & Board ($65,000/yr)', '2026-10-15', 'Minimum 3.5 High School GPA. High School varsity experience with national rankings preferred. Must submit reference letters.', 'Pacific Rim University offers a full-ride athletic scholarship for a premier, team-oriented Point Guard or Shooting Guard. Award includes comprehensive training resources, personal tutoring, and career mentoring services.']
  );

  const schol2 = await db.query(`
    INSERT INTO scholarships (university_id, title, sport_category, amount, deadline, requirements, description) 
    VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [uni1DbId, 'Vanguard Women\'s Soccer Scholarship', 'Soccer', 'Full Tuition Covered ($48,000/yr)', '2026-09-01', 'High School GPA > 3.2. Striker or Midfielder position with regional representation credentials.', 'A prestigious athletic fellowship targeting international prospects in women\'s soccer. Awarded directly by the head athletic board, offering fully integrated academic counseling and competitive travel allowances.']
  );

  const schol3 = await db.query(`
    INSERT INTO scholarships (university_id, title, sport_category, amount, deadline, requirements, description) 
    VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [uni2DbId, 'Apex Elite Sprinting Scholarship', 'Track & Field', '75% Tuition Covered ($35,000/yr)', '2026-12-10', '100m Personal Best below 10.60 seconds. Grade A transcripts in mathematics or general sciences.', 'Apex Athletics Academy seeks championship caliber speed prospects for our 100m/200m squads. Full access to cutting-edge track analysis and elite-level trainers is included.']
  );

  const schol1Id = schol1.insertId;
  const schol2Id = schol2.insertId;

  // 11. Seed Applications
  console.log('📝 Seeding scholarship applications...');
  await db.query(`
    INSERT INTO applications (athlete_id, scholarship_id, status, cover_letter) 
    VALUES (?, ?, ?, ?)`,
    [ath1Id, schol1Id, 'pending', 'Dear Pacific Rim Athletic Board, Basketball is my ultimate calling, and I have trained tirelessly to bridge athletic grit with rigorous studies. I believe my playmaking, coachability, and GPA make me an asset to your business school and NCAA roster. Thank you!']
  );

  await db.query(`
    INSERT INTO applications (athlete_id, scholarship_id, status, cover_letter) 
    VALUES (?, ?, ?, ?)`,
    [ath2Id, schol2Id, 'approved', 'I am incredibly excited about the prospect of playing for Vanguard Soccer. Attached is my performance breakdown. I hope to help guide the team to another coastal championship!']
  );

  // 12. Seed Evaluations (Academic and Performance)
  console.log('⭐ Seeding athlete evaluations & coach reviews...');
  // Coach evaluations (performance)
  await db.query(`
    INSERT INTO evaluations (evaluator_id, athlete_id, type, rating, comments) 
    VALUES (?, ?, ?, ?, ?)`,
    [coachUserId, ath1Id, 'performance', 5, 'Marcus is a spectacular court general. His basketball IQ is off the charts, and he is a natural team leader. Defensively active and shoots with great confidence. Strong Division I prospect.']
  );
  
  await db.query(`
    INSERT INTO evaluations (evaluator_id, athlete_id, type, rating, comments) 
    VALUES (?, ?, ?, ?, ?)`,
    [coachUserId, ath2Id, 'performance', 5, 'Chloe is a world-class finisher. Her spatial positioning leaves defenders helpless, and she is incredibly lethal inside the box. Dedicated and handles pressure like a seasoned veteran.']
  );

  // Lecturer evaluations (academic)
  await db.query(`
    INSERT INTO evaluations (evaluator_id, athlete_id, type, rating, comments) 
    VALUES (?, ?, ?, ?, ?)`,
    [lecturerUserId, ath1Id, 'academic', 4, 'Marcus is very diligent in class. He balances a grueling training schedule with outstanding assignment submissions in Kinesiology studies. Participative and analytical.']
  );

  await db.query(`
    INSERT INTO evaluations (evaluator_id, athlete_id, type, rating, comments) 
    VALUES (?, ?, ?, ?, ?)`,
    [lecturerUserId, ath2Id, 'academic', 5, 'Chloe displays exceptional mathematical understanding. She has maintained a near-perfect exam average while competing at the regional level. An intellectual leader in the classroom.']
  );

  // 13. Seed Messages
  console.log('💬 Seeding messaging threads...');
  // Chat thread between University recruiter and Athlete (Marcus Carter)
  await db.query(`INSERT INTO messages (sender_id, receiver_id, content, is_read) VALUES (?, ?, ?, ?)`, [uniId, athlete1Id, 'Hello Marcus! We reviewed your highlight reel and were highly impressed by your ball handling. Are you available for a Zoom recruitment call this Thursday?', 1]);
  await db.query(`INSERT INTO messages (sender_id, receiver_id, content, is_read) VALUES (?, ?, ?, ?)`, [athlete1Id, uniId, 'Thank you so much! I am thrilled to hear that. I am definitely free this Thursday at 4 PM EST. I will make sure to bring my latest transcript as well.', 1]);
  await db.query(`INSERT INTO messages (sender_id, receiver_id, content, is_read) VALUES (?, ?, ?, ?)`, [uniId, athlete1Id, 'Outstanding. I will email the link shortly. Keep up the hustle!', 0]);

  // Chat between Coach and Athlete
  await db.query(`INSERT INTO messages (sender_id, receiver_id, content, is_read) VALUES (?, ?, ?, ?)`, [coachUserId, athlete1Id, 'Marcus, great hustle in the workout videos. I want you to focus on your off-ball movements in the next tape. I have uploaded an evaluation score for you.', 0]);

  // 14. Seed Saved Athletes
  console.log('💾 Seeding saved athletes list...');
  await db.query(`INSERT INTO saved_athletes (university_id, athlete_id) VALUES (?, ?)`, [uni1DbId, ath1Id]);
  await db.query(`INSERT INTO saved_athletes (university_id, athlete_id) VALUES (?, ?)`, [uni1DbId, ath2Id]);

  console.log('🎉 Database seeding complete! 15 tables successfully pre-populated.');
}

// Support executing this script directly via command line
if (require.main === module) {
  seedData().then(() => {
    console.log('Seeder process ended.');
    process.exit(0);
  }).catch((err) => {
    console.error('Seeder failed:', err);
    process.exit(1);
  });
}

module.exports = { seedData };
