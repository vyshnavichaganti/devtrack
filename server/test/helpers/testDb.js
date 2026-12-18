process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_MAX = process.env.RATE_LIMIT_MAX || '10000';
process.env.TRIAGE_RATE_LIMIT_MAX = process.env.TRIAGE_RATE_LIMIT_MAX || '10000';

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const connectDB = require('../../config/db');
const Project = require('../../models/Project');
const Sprint = require('../../models/Sprint');
const Issue = require('../../models/Issue');
const IssueActivity = require('../../models/IssueActivity');
const Counter = require('../../models/Counter');
const { resetIssueKeyMigrationState } = require('../../services/issueKeyService');

let mongoServer = null;
let appInstance = null;

/**
 * Boot an isolated in-memory MongoDB server on 127.0.0.1, verify Stage 1 URI safeguards,
 * connect Mongoose, initialize all model indexes, and load the Express app without server/.env.
 */
async function startTestDb() {
  if (mongoose.connection.readyState !== 0 && !mongoServer) {
    await mongoose.disconnect();
  }

  if (!mongoServer) {
    mongoServer = await MongoMemoryServer.create({
      instance: {
        ip: '127.0.0.1',
      },
    });
  }

  try {
    const uri = mongoServer.getUri();
    connectDB.assertSafeTestMongoUri(uri);
    process.env.MONGO_URI = uri;

    if (mongoose.connection.readyState === 0) {
      await connectDB(uri);
    }

    await Promise.all([
      Project.init(),
      Sprint.init(),
      Issue.init(),
      IssueActivity.init(),
      Counter.init(),
    ]);

    if (!appInstance) {
      appInstance = require('../../server').app;
    }

    return { app: appInstance, uri };
  } catch (error) {
    await stopTestDb();
    throw error;
  }
}

/**
 * Clear all collections and cached migration state between integration tests.
 */
async function clearTestDb() {
  await Promise.all([
    IssueActivity.deleteMany({}),
    Issue.deleteMany({}),
    Sprint.deleteMany({}),
    Project.deleteMany({}),
    Counter.deleteMany({}),
  ]);
  resetIssueKeyMigrationState();
}

/**
 * Disconnect Mongoose and cleanly shut down the in-memory MongoDB instance.
 */
async function stopTestDb() {
  try {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  } finally {
    try {
      if (mongoServer) {
        await mongoServer.stop();
      }
    } finally {
      mongoServer = null;
      appInstance = null;
    }
  }
}

module.exports = {
  startTestDb,
  clearTestDb,
  stopTestDb,
};
