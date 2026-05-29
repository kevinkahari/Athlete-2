// server.js - Secure HTTPS Web Server & WebSockets Entry Point
require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const socketIo = require('socket.io');

const { initDB } = require('./config/db');
const { injectUser } = require('./middleware/authMiddleware');

const app = express();
const PORT = process.env.PORT || 3000;

// Initialize Database Adapter on Boot
initDB().then(() => {
  console.log('✅ Database Adaptor pipeline ready.');
}).catch(err => {
  console.error('❌ Failed to initialize database pipeline:', err);
});

// --- SESSION ENGINE ---
const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET || 'elite_athlete_default_fallback_secret_key_2026',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 24 * 60 * 60 * 1000, // 24 Hours duration
    secure: false // Set to false to allow testing over self-signed HTTPS/HTTP without complex proxy headers
  }
});
app.use(sessionMiddleware);

// --- STATIC ASSETS & VIEW CONFIG ---
app.use(express.static(path.join(__dirname, 'public')));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Body Parser Middlewares
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Inject dynamic user sessions into all EJS local contexts
app.use(injectUser);

// Bind custom request variables to locals
app.use((req, res, next) => {
  res.locals.req = req;
  next();
});

// --- ROUTING SCOPES ---
const authRoutes = require('./routes/auth');
const publicRoutes = require('./routes/public');
const athleteRoutes = require('./routes/athlete');
const uniRoutes = require('./routes/university');
const evalRoutes = require('./routes/evaluation');
const msgRoutes = require('./routes/messaging');
const adminRoutes = require('./routes/admin');

app.use('/auth', authRoutes);
app.use('/', publicRoutes);
app.use('/', athleteRoutes);
app.use('/', uniRoutes);
app.use('/', evalRoutes);
app.use('/', msgRoutes);
app.use('/', adminRoutes);

// --- 404 PAGE ROUTER ---
app.use((req, res) => {
  res.status(404).render('pages/about', {
    title: '404 - Page Not Found',
    error: 'The resource or page you requested could not be located in our recruiting logs.',
    user: req.session.user || null
  });
});

// --- 500 SERVER ERROR HANDLER ---
app.use((err, req, res, next) => {
  console.error('Fatal Server Pipeline Crash:', err);
  res.status(500).render('pages/about', {
    title: '500 - Internal Server Error',
    error: 'An unexpected technical glitch occurred on the recruiting board. Our coaches are looking into it.',
    user: req.session.user || null
  });
});

// --- HTTPS / HTTP BOOT SELECTOR ENGINE ---
const sslKeyPath = path.join(__dirname, 'key.pem');
const sslCertPath = path.join(__dirname, 'cert.pem');

let server;
let isHTTPS = false;

if (fs.existsSync(sslKeyPath) && fs.existsSync(sslCertPath)) {
  try {
    const sslOptions = {
      key: fs.readFileSync(sslKeyPath),
      cert: fs.readFileSync(sslCertPath)
    };
    server = https.createServer(sslOptions, app);
    isHTTPS = true;
    console.log('🔒 SSL Key & Cert found. Preparing secure HTTPS Server...');
  } catch (sslErr) {
    console.error('⚠️ Found SSL certificates but failed to read them. Falling back to HTTP. Reason:', sslErr.message);
    server = http.createServer(app);
  }
} else {
  server = http.createServer(app);
  console.log('🔓 SSL Credentials (key.pem / cert.pem) not found in root.');
}

// --- Socket.io WEBSOCKETS COORDINATOR ---
const io = socketIo(server);

// Share session middleware values inside socket connections
io.use((socket, next) => {
  sessionMiddleware(socket.request, {}, next);
});

io.on('connection', (socket) => {
  const socketSession = socket.request.session;
  
  if (socketSession && socketSession.userId) {
    const userId = socketSession.userId;
    const userRole = socketSession.userRole;
    
    // Automatically bind the socket to a private channel room matching their User ID
    socket.join(`user_${userId}`);
    console.log(`🔌 WebSockets: User ID ${userId} (${userRole}) connected and joined secure room "user_${userId}"`);

    // Handle posting real-time messages
    socket.on('send_message', (msg) => {
      // Direct message routing to the target recipient's private room
      socket.to(`user_${msg.receiver_id}`).emit('receive_message', {
        sender_id: userId,
        receiver_id: msg.receiver_id,
        content: msg.content,
        created_at: new Date().toISOString()
      });
      console.log(`💬 WebSockets: Direct message forwarded from User ${userId} to User ${msg.receiver_id}`);
    });

    // Handle messaging read receipts
    socket.on('message_read', (receipt) => {
      console.log(`👁️ WebSockets: Messages read receipt logged between User ${receipt.sender_id} and User ${receipt.receiver_id}`);
    });
  }

  socket.on('disconnect', () => {
    console.log('🔌 WebSockets: A communication client socket disconnected.');
  });
});

// Start Server Listen
server.listen(PORT, '0.0.0.0', () => {
  console.log('================================================================');
  console.log(`🔥 ELITE ATHLETE PLATFORM ACTIVE OVER ${isHTTPS ? 'HTTPS (SECURE)' : 'HTTP (DEVELOPMENT)'}`);
  console.log(`👉 Access URL: ${isHTTPS ? 'https' : 'http'}://localhost:${PORT}`);
  
  if (!isHTTPS) {
    console.log('\n💡 Tip: To run securely over HTTPS port 3000, simply generate SSL keys by running:');
    console.log('   openssl req -nodes -x509 -newkey rsa:2048 -keyout key.pem -out cert.pem -days 365 -subj "/CN=localhost"');
  }
  console.log('================================================================');
});
