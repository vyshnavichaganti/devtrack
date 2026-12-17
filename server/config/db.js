const mongoose = require('mongoose');
const { configureDns } = require('./dns');

/**
 * Connect to MongoDB using the MONGO_URI environment variable.
 * Applies dynamic Windows DNS discovery if Node defaults to 127.0.0.1,
 * and prefers IPv4 (family: 4) to avoid ISP DNS64/NAT64 egress mismatch.
 */
const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    if (process.env.NODE_ENV === 'production') {
      console.error('Fatal: MONGO_URI is required in production.');
      process.exit(1);
    }
    console.warn('Warning: MONGO_URI is not defined in .env. Skipping MongoDB connection.');
    return false;
  }

  const dnsResult = configureDns();
  if (dnsResult.applied) {
    console.log(`Configured Node DNS (${dnsResult.source}): ${dnsResult.servers.join(', ')}`);
  }

  const familyEnv = process.env.MONGO_IP_FAMILY;
  const family =
    familyEnv !== undefined && familyEnv !== '' ? Number(familyEnv) : 4;
  const connectOptions = Number.isInteger(family) && (family === 4 || family === 6)
    ? { family }
    : {};

  try {
    const conn = await mongoose.connect(mongoUri, connectOptions);
    console.log(`MongoDB connected: ${conn.connection.host}`);
    return true;
  } catch (error) {
    console.error(`MongoDB connection error: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
