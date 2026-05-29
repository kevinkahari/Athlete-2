// config/db.js - Universal Database Adapter for MySQL and SQLite Fallback
const mysql = require('mysql2/promise');
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const path = require('path');
const fs = require('fs');

let dbInstance = null;
let dbType = 'sqlite';

async function initDB() {
  if (dbInstance) return dbInstance;

  const useMySQL = process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME;

  if (useMySQL) {
    try {
      console.log('Attempting connection to MySQL database...');
      const pool = mysql.createPool({
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        enableKeepAlive: true,
        keepAliveInitialDelay: 10000
      });

      // Test connection
      const conn = await pool.getConnection();
      conn.release();
      
      console.log('🔥 Success: Connected to MySQL database!');
      dbType = 'mysql';
      
      dbInstance = {
        query: async (sql, params = []) => {
          // Normalize query params (MySQL uses ?)
          const [results] = await pool.query(sql, params);
          return results;
        },
        type: 'mysql'
      };
      
      return dbInstance;
    } catch (err) {
      console.warn('⚠️ MySQL connection failed. Falling back to SQLite for local development. Reason:', err.message);
    }
  }

  // SQLite Fallback
  console.log('⚡ Fallback Activated: Initializing local SQLite database...');
  dbType = 'sqlite';
  const dbPath = path.join(__dirname, '..', 'database.sqlite');
  
  // Flag to check if we need to seed
  const dbExists = fs.existsSync(dbPath);

  const db = await open({
    filename: dbPath,
    driver: sqlite3.Database
  });

  // Enable foreign keys in SQLite
  await db.run('PRAGMA foreign_keys = ON');

  // Create SQLite tables if this is a fresh setup
  if (!dbExists || (await db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")) === undefined) {
    console.log('📁 SQLite tables not found. Provisioning local database tables...');
    await createSQLiteTables(db);
    console.log('✨ SQLite tables successfully provisioned!');
    
    // Defer seeder execution to avoid circular dependency
    setTimeout(async () => {
      try {
        const { seedData } = require('./seed');
        await seedData();
      } catch (seedErr) {
        console.error('Failed to auto-seed local database:', seedErr);
      }
    }, 100);
  }

  dbInstance = {
    query: async (sql, params = []) => {
      const trimmedSql = sql.trim().toLowerCase();
      
      // SQLite compatibility conversions
      let sqliteSql = sql;
      
      // SQLite doesn't have ENUM, we used VARCHAR in SQLite definition.
      // SQLite uses standard ? params which match MySQL
      if (trimmedSql.startsWith('select') || trimmedSql.startsWith('show') || trimmedSql.startsWith('describe') || trimmedSql.startsWith('pragma')) {
        return await db.all(sqliteSql, params);
      } else {
        const result = await db.run(sqliteSql, params);
        return {
          insertId: result.lastID,
          affectedRows: result.changes
        };
      }
    },
    type: 'sqlite'
  };

  return dbInstance;
}

async function createSQLiteTables(db) {
  // 1. Users
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      role TEXT NOT NULL,
      is_approved INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 2. Athletes
  await db.exec(`
    CREATE TABLE IF NOT EXISTS athletes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      full_name TEXT NOT NULL,
      sport TEXT NOT NULL,
      country TEXT NOT NULL,
      bio TEXT,
      profile_image TEXT DEFAULT '/images/default-avatar.png',
      gpa REAL DEFAULT 0.00,
      rating REAL DEFAULT 0.00,
      school TEXT DEFAULT '',
      grad_year INTEGER DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    )
  `);

  // 3. Universities
  await db.exec(`
    CREATE TABLE IF NOT EXISTS universities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      location TEXT NOT NULL,
      logo TEXT DEFAULT '/images/default-university.png',
      description TEXT,
      website TEXT DEFAULT '',
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    )
  `);

  // 4. Coaches
  await db.exec(`
    CREATE TABLE IF NOT EXISTS coaches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      organization TEXT NOT NULL,
      title TEXT DEFAULT '',
      is_approved INTEGER DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    )
  `);

  // 5. Lecturers
  await db.exec(`
    CREATE TABLE IF NOT EXISTS lecturers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      institution TEXT NOT NULL,
      department TEXT DEFAULT '',
      is_approved INTEGER DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    )
  `);

  // 6. Scholarships
  await db.exec(`
    CREATE TABLE IF NOT EXISTS scholarships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      university_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      sport_category TEXT NOT NULL,
      amount TEXT NOT NULL,
      deadline TEXT NOT NULL,
      requirements TEXT,
      description TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (university_id) REFERENCES universities (id) ON DELETE CASCADE
    )
  `);

  // 7. Applications
  await db.exec(`
    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      athlete_id INTEGER NOT NULL,
      scholarship_id INTEGER NOT NULL,
      status TEXT DEFAULT 'pending',
      cover_letter TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (athlete_id) REFERENCES athletes (id) ON DELETE CASCADE,
      FOREIGN KEY (scholarship_id) REFERENCES scholarships (id) ON DELETE CASCADE
    )
  `);

  // 8. Messages
  await db.exec(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id INTEGER NOT NULL,
      receiver_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      is_read INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sender_id) REFERENCES users (id) ON DELETE CASCADE,
      FOREIGN KEY (receiver_id) REFERENCES users (id) ON DELETE CASCADE
    )
  `);

  // 9. Notifications
  await db.exec(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      is_read INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    )
  `);

  // 10. Evaluations
  await db.exec(`
    CREATE TABLE IF NOT EXISTS evaluations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      evaluator_id INTEGER NOT NULL,
      athlete_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comments TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (evaluator_id) REFERENCES users (id) ON DELETE CASCADE,
      FOREIGN KEY (athlete_id) REFERENCES athletes (id) ON DELETE CASCADE
    )
  `);

  // 11. Athlete Skills
  await db.exec(`
    CREATE TABLE IF NOT EXISTS athlete_skills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      athlete_id INTEGER NOT NULL,
      skill_name TEXT NOT NULL,
      proficiency INTEGER DEFAULT 50,
      FOREIGN KEY (athlete_id) REFERENCES athletes (id) ON DELETE CASCADE
    )
  `);

  // 12. Athlete Statistics
  await db.exec(`
    CREATE TABLE IF NOT EXISTS athlete_statistics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      athlete_id INTEGER NOT NULL,
      stat_name TEXT NOT NULL,
      stat_value TEXT NOT NULL,
      FOREIGN KEY (athlete_id) REFERENCES athletes (id) ON DELETE CASCADE
    )
  `);

  // 13. Academic Records
  await db.exec(`
    CREATE TABLE IF NOT EXISTS academic_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      athlete_id INTEGER NOT NULL,
      subject TEXT NOT NULL,
      grade TEXT NOT NULL,
      semester TEXT NOT NULL,
      FOREIGN KEY (athlete_id) REFERENCES athletes (id) ON DELETE CASCADE
    )
  `);

  // 14. Highlight Videos
  await db.exec(`
    CREATE TABLE IF NOT EXISTS highlight_videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      athlete_id INTEGER NOT NULL,
      video_url TEXT NOT NULL,
      title TEXT NOT NULL,
      duration TEXT DEFAULT '',
      FOREIGN KEY (athlete_id) REFERENCES athletes (id) ON DELETE CASCADE
    )
  `);

  // 15. Saved Athletes
  await db.exec(`
    CREATE TABLE IF NOT EXISTS saved_athletes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      university_id INTEGER NOT NULL,
      athlete_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (university_id) REFERENCES universities (id) ON DELETE CASCADE,
      FOREIGN KEY (athlete_id) REFERENCES athletes (id) ON DELETE CASCADE
    )
  `);
}

module.exports = {
  initDB,
  getDB: () => {
    if (!dbInstance) throw new Error("Database not initialized. Run initDB() first.");
    return dbInstance;
  }
};
