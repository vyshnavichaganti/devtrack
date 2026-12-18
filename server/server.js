const path = require('node:path');
if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config({ path: path.join(__dirname, '.env') });
}

const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const { ensureIssueKeysMigrated } = require('./services/issueKeyService');
const healthRoutes = require('./routes/healthRoutes');
const projectRoutes = require('./routes/projectRoutes');
const issueRoutes = require('./routes/issueRoutes');
const sprintRoutes = require('./routes/sprintRoutes');
const triageRoutes = require('./routes/triageRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const {
  securityHeaders,
  createRateLimiter,
} = require('./middleware/securityMiddleware');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(securityHeaders);

// Allow requests from configured frontend origins (or non-browser requests with no Origin header)
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      const corsError = new Error('Origin not allowed by CORS policy');
      corsError.statusCode = 403;
      return callback(corsError);
    },
  })
);

// Parse incoming JSON request bodies with bounded payload size
app.use(express.json({ limit: '100kb' }));

const rateWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000;
const apiMaxRequests = Number(process.env.RATE_LIMIT_MAX) || 300;
const triageMaxRequests = Number(process.env.TRIAGE_RATE_LIMIT_MAX) || 60;

const apiLimiter = createRateLimiter({
  windowMs: rateWindowMs,
  max: apiMaxRequests,
  skip: (req) => req.path.startsWith('/health'),
});

const triageLimiter = createRateLimiter({
  windowMs: rateWindowMs,
  max: triageMaxRequests,
  message: 'Too many triage analysis requests, please try again later.',
});

app.use('/api', apiLimiter);

// API routes
app.use('/api/health', healthRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/issues', issueRoutes);
app.use('/api/sprints', sprintRoutes);
app.use('/api/triage', triageLimiter, triageRoutes);
app.use('/api/analytics', analyticsRoutes);

// Catch-all for unknown routes and centralized error handling (must be registered last)
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();
    await ensureIssueKeysMigrated();

    app.listen(PORT, () => {
      const env = process.env.NODE_ENV || 'development';
      console.log(`DevTrack server running in ${env} mode on port ${PORT}`);
    });
  } catch (error) {
    console.error(`Failed to start server: ${error.message}`);
    if (process.env.NODE_ENV === 'test') {
      throw error;
    }
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };
