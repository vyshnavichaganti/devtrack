const mongoose = require('mongoose');

const DB_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

/**
 * Return API health status, active environment, and MongoDB connection state.
 */
const getHealthStatus = (req, res) => {
  const database = DB_STATES[mongoose.connection.readyState] || 'unknown';

  res.status(200).json({
    success: true,
    message: 'DevTrack API is running',
    environment: process.env.NODE_ENV || 'development',
    database,
    timestamp: new Date().toISOString(),
  });
};

/**
 * Readiness probe returning 200 only when MongoDB is connected, else 503.
 */
const getReadinessStatus = (req, res) => {
  const database = DB_STATES[mongoose.connection.readyState] || 'unknown';
  const isReady = mongoose.connection.readyState === 1;

  res.status(isReady ? 200 : 503).json({
    success: isReady,
    message: isReady ? 'DevTrack API is ready' : 'Database connection is not ready',
    database,
    timestamp: new Date().toISOString(),
  });
};

module.exports = { getHealthStatus, getReadinessStatus };
