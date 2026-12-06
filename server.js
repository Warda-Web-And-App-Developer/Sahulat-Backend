require('dotenv').config(); // must run before config files read process.env

const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const { Server } = require('socket.io');

const connectDB = require('./config/db');
const initSocket = require('./socket/socketHandler');
const { UPLOAD_DIR } = require('./middleware/uploadMiddleware');

const app = express();
app.set('trust proxy', 1); // correct req.protocol behind Vercel / tunnels

// ---- CORS: CLIENT_URL may be a comma-separated list of origins ------------
const allowedOrigins = (process.env.CLIENT_URL || 'https://sahulat-frontend576-rho.vercel.app')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

const corsOptions = {
  origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)), // no Origin = curl/Postman
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  optionsSuccessStatus: 204,
};

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors(corsOptions)); // also answers preflight (OPTIONS) requests
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// Health check (no DB needed)
app.get('/api/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

// Local-fallback uploads (see README: use Cloudinary on Vercel)
app.use('/uploads', express.static(UPLOAD_DIR));

// Reuse the cached Mongo connection on every request (serverless-safe)
app.use('/api', async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    console.error('[db] connection failed:', err.message);
    res.status(503).json({ message: 'Database unavailable' });
  }
});

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/providers', require('./routes/providerRoutes'));
app.use('/api/services', require('./routes/serviceRoutes'));
app.use('/api/bookings', require('./routes/bookingRoutes'));
app.use('/api/payments', require('./routes/paymentRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));

app.use((req, res) => res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` }));

// ---- Central error handler ------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  let status = err.status || err.statusCode || 500;
  let message = err.message || 'Server error';

  if (err.name === 'ValidationError') {
    status = 400;
    message = Object.values(err.errors).map((e) => e.message).join(', ');
  } else if (err.code === 11000) {
    status = 409;
    message = `Duplicate value for: ${Object.keys(err.keyPattern || {}).join(', ') || 'unique field'}`;
  } else if (err.name === 'CastError') {
    status = 400;
    message = `Invalid ${err.path}`;
  } else if (err.name === 'MulterError' || /Only JPG, PNG/.test(message)) {
    status = 400;
  } else if (/append-only/.test(message)) {
    status = 409;
  }

  if (status >= 500) console.error(err);
  res.status(status).json({ message: status >= 500 && process.env.NODE_ENV === 'production' ? 'Server error' : message });
});

// ---- Long-running server (local / persistent host) ------------------------
// On Vercel the app is exported below and Socket.IO is NOT attached (see README).
if (require.main === module) {
  const PORT = process.env.PORT || 5000;
  connectDB()
    .then(() => {
      const server = http.createServer(app);
      const io = new Server(server, { cors: { origin: allowedOrigins, credentials: true } });
      initSocket(io);
      app.set('io', io);
      server.listen(PORT, () => console.log(`Sahulat API + Socket.IO listening on port ${PORT}`));
    })
    .catch((err) => {
      console.error('Failed to start server:', err.message);
      process.exit(1);
    });
}

module.exports = app;
