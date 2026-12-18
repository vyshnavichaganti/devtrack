const mongoose = require('mongoose');
const { configureDns } = require('./dns');

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

const isTestEnv = () => process.env.NODE_ENV === 'test';

/**
 * Strictly verify that a MongoDB URI used under NODE_ENV=test targets only
 * a local loopback mongod instance (127.0.0.1, localhost, or [::1]) and never Atlas/remote hosts.
 */
const assertSafeTestMongoUri = (mongoUri) => {
  if (!mongoUri || typeof mongoUri !== 'string' || !mongoUri.trim()) {
    throw new Error(
      'Test mode requires an explicit loopback MONGO_URI (mongodb://127.0.0.1:<port>/<db>).'
    );
  }

  const trimmed = mongoUri.trim();
  const lower = trimmed.toLowerCase();

  if (lower.startsWith('mongodb+srv://')) {
    throw new Error(
      'Test mode rejected mongodb+srv:// URI to prevent MongoDB Atlas access.'
    );
  }

  if (!lower.startsWith('mongodb://')) {
    throw new Error(
      'Test mode requires standard mongodb:// protocol targeting a loopback host.'
    );
  }

  if (lower.includes('mongodb.net')) {
    throw new Error(
      'Test mode rejected mongodb.net URI to prevent MongoDB Atlas access.'
    );
  }

  const afterScheme = trimmed.slice('mongodb://'.length);
  const authority = afterScheme.split(/[/?#]/)[0];
  if (!authority) {
    throw new Error('Test mode MongoDB URI is missing a host.');
  }
  if (authority.includes('\\')) {
    throw new Error('Test mode MongoDB URI authority must not contain backslashes.');
  }

  const hostsPart = authority.includes('@')
    ? authority.slice(authority.lastIndexOf('@') + 1)
    : authority;

  const hostEntries = hostsPart.split(',');
  if (hostEntries.length === 0 || hostEntries.some((entry) => !entry.trim())) {
    throw new Error('Test mode MongoDB URI contains an empty host segment.');
  }

  for (const hostEntry of hostEntries) {
    const trimmedHost = hostEntry.trim();
    let parsed;
    try {
      parsed = new URL(`http://${trimmedHost}`);
    } catch {
      throw new Error(`Invalid host segment in test MongoDB URI: "${hostEntry}"`);
    }

    if (
      parsed.pathname !== '/' ||
      parsed.search ||
      parsed.hash ||
      parsed.username ||
      parsed.password
    ) {
      throw new Error(`Invalid host segment in test MongoDB URI: "${hostEntry}"`);
    }

    const hostname = parsed.hostname.toLowerCase();
    if (!LOOPBACK_HOSTS.has(hostname)) {
      throw new Error(
        `Test mode rejected non-loopback MongoDB host "${hostname}". Only 127.0.0.1, localhost, or [::1] is allowed.`
      );
    }
  }

  return trimmed;
};

/**
 * Connect to MongoDB using the MONGO_URI environment variable.
 * In NODE_ENV=test, enforces loopback-only URIs and throws errors rather than calling process.exit().
 * Outside test mode, applies dynamic Windows DNS discovery if Node defaults to 127.0.0.1,
 * and prefers IPv4 (family: 4) to avoid ISP DNS64/NAT64 egress mismatch.
 */
const connectDB = async (uriOverride = null) => {
  const testMode = isTestEnv();
  const mongoUri =
    uriOverride !== undefined && uriOverride !== null
      ? uriOverride
      : process.env.MONGO_URI;

  if (testMode) {
    const safeUri = assertSafeTestMongoUri(mongoUri);
    const conn = await mongoose.connect(safeUri);
    return conn;
  }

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

connectDB.assertSafeTestMongoUri = assertSafeTestMongoUri;
connectDB.isTestEnv = isTestEnv;

module.exports = connectDB;
