const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

const SERVER_PATH = require.resolve('../server');
const MIGRATE_SCRIPT_PATH = require.resolve('../scripts/migrateIssueKeys');
const DB_PATH = require.resolve('../config/db');
const connectDB = require(DB_PATH);

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_DOTENV_CONFIG = dotenv.config;
const ORIGINAL_MONGOOSE_CONNECT = mongoose.connect;
const ORIGINAL_PROCESS_EXIT = process.exit;
const ORIGINAL_CONSOLE_ERROR = console.error;

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) {
      delete process.env[key];
    }
  }
  for (const [key, val] of Object.entries(ORIGINAL_ENV)) {
    process.env[key] = val;
  }
}

afterEach(() => {
  restoreEnv();
  dotenv.config = ORIGINAL_DOTENV_CONFIG;
  mongoose.connect = ORIGINAL_MONGOOSE_CONNECT;
  process.exit = ORIGINAL_PROCESS_EXIT;
  console.error = ORIGINAL_CONSOLE_ERROR;
  delete require.cache[SERVER_PATH];
  delete require.cache[MIGRATE_SCRIPT_PATH];
});

describe('Stage 1 isolation safeguards — dotenv guard', () => {
  it('does not load server/.env when server.js is required with NODE_ENV=test', () => {
    process.env.NODE_ENV = 'test';
    delete process.env.MONGO_URI;
    delete process.env.CLIENT_URL;
    delete process.env.PORT;

    let dotenvCalls = 0;
    dotenv.config = () => {
      dotenvCalls += 1;
      return { parsed: {} };
    };

    delete require.cache[SERVER_PATH];
    const exported = require(SERVER_PATH);

    assert.equal(dotenvCalls, 0);
    assert.equal(process.env.MONGO_URI, undefined);
    assert.equal(typeof exported.app, 'function');
    assert.equal(typeof exported.startServer, 'function');
  });

  it('does not load server/.env or run migration when migrateIssueKeys.js is required under NODE_ENV=test', () => {
    process.env.NODE_ENV = 'test';
    delete process.env.MONGO_URI;

    let dotenvCalls = 0;
    let connectCalled = false;
    dotenv.config = () => {
      dotenvCalls += 1;
      return { parsed: {} };
    };
    mongoose.connect = async () => {
      connectCalled = true;
    };

    delete require.cache[MIGRATE_SCRIPT_PATH];
    const exported = require(MIGRATE_SCRIPT_PATH);

    assert.equal(dotenvCalls, 0);
    assert.equal(connectCalled, false);
    assert.equal(typeof exported.runMigration, 'function');
  });
});

describe('Stage 1 isolation safeguards — test-mode MongoDB URI guard', () => {
  it('rejects missing, empty, or non-string URIs without connecting', async () => {
    process.env.NODE_ENV = 'test';
    let connectCalled = false;
    mongoose.connect = async () => {
      connectCalled = true;
    };

    for (const badEnvUri of [undefined, '', '   ']) {
      if (badEnvUri === undefined) {
        delete process.env.MONGO_URI;
      } else {
        process.env.MONGO_URI = badEnvUri;
      }
      await assert.rejects(() => connectDB(), /explicit loopback MONGO_URI/i);
    }

    for (const badDirectUri of [undefined, null, 123, {}, '', '   ']) {
      assert.throws(
        () => connectDB.assertSafeTestMongoUri(badDirectUri),
        /explicit loopback MONGO_URI/i
      );
    }

    assert.equal(connectCalled, false);
  });

  it('rejects mongodb+srv, mongodb.net, and remote/non-loopback hosts without calling process.exit', async () => {
    process.env.NODE_ENV = 'test';
    let connectCalled = false;
    let exitCalled = false;
    mongoose.connect = async () => {
      connectCalled = true;
    };
    process.exit = () => {
      exitCalled = true;
    };

    const blockedUris = [
      'mongodb+srv://user:pass@cluster0.example.mongodb.net/devtrack',
      'mongodb://user:pass@cluster0.example.mongodb.net:27017/devtrack',
      'mongodb://127.0.0.1:27017,cluster0.example.mongodb.net:27017/devtrack',
      'mongodb://127.0.0.1:27017,192.168.1.50:27017/devtrack',
      'mongodb://127.0.0.1:27017@evil.com:27017/devtrack_test',
      'mongodb://localhost@evil.example.com:27017/devtrack_test',
      'mongodb://127.0.0.1\\evil.com/devtrack_test',
      'mongodb://127.0.0.1:27017\\foo/devtrack_test',
      'mongodb://user:pass@127.0.0.1\\@evil.com/devtrack_test',
      'mongodb://0.0.0.0:27017/devtrack_test',
      'mongodb://10.0.0.12:27017/devtrack_test',
      'mongodb://127.0.0.2:27017/devtrack_test',
      'mongodb://db.example.com:27017/devtrack_test',
      'http://127.0.0.1:27017/devtrack_test',
    ];

    for (const uri of blockedUris) {
      process.env.MONGO_URI = uri;
      await assert.rejects(() => connectDB(), Error);
    }

    assert.equal(connectCalled, false);
    assert.equal(exitCalled, false);
  });

  it('accepts valid local loopback URIs, credentials, IPv6, and multi-host loopback seeds in test mode', async () => {
    process.env.NODE_ENV = 'test';
    const connectedUris = [];
    mongoose.connect = async (uri) => {
      connectedUris.push(uri);
      return { connection: { host: '127.0.0.1' } };
    };

    const allowedUris = [
      'mongodb://127.0.0.1:27017/devtrack_test',
      'mongodb://127.0.0.1:54321/',
      'mongodb://localhost:27017/devtrack_test',
      'mongodb://[::1]:27017/devtrack_test',
      'mongodb://user:pass@127.0.0.1:27017/devtrack_test',
      'mongodb://qa_user@localhost:27017/devtrack_test',
      'mongodb://127.0.0.1:27017,localhost:27017/devtrack_test',
      'mongodb://127.0.0.1:27017,[::1]:27017/devtrack_test',
    ];

    for (const uri of allowedUris) {
      process.env.MONGO_URI = uri;
      await connectDB();
    }

    assert.deepEqual(connectedUris, allowedUris);
  });
});

describe('Stage 1 isolation safeguards — test vs production error handling', () => {
  it('throws connection errors in NODE_ENV=test instead of calling process.exit', async () => {
    process.env.NODE_ENV = 'test';
    process.env.MONGO_URI = 'mongodb://127.0.0.1:59999/devtrack_test';

    let exitCalled = false;
    process.exit = () => {
      exitCalled = true;
    };
    mongoose.connect = async () => {
      throw new Error('ECONNREFUSED 127.0.0.1:59999');
    };

    await assert.rejects(() => connectDB(), /ECONNREFUSED 127\.0\.0\.1:59999/);
    assert.equal(exitCalled, false);
  });

  it('startServer throws in NODE_ENV=test when connectDB fails instead of calling process.exit', async () => {
    process.env.NODE_ENV = 'test';
    process.env.MONGO_URI = 'mongodb+srv://blocked.mongodb.net/devtrack';

    let exitCalled = false;
    process.exit = () => {
      exitCalled = true;
    };
    console.error = () => {};

    delete require.cache[SERVER_PATH];
    const { startServer } = require(SERVER_PATH);

    await assert.rejects(() => startServer(), /mongodb\+srv/i);
    assert.equal(exitCalled, false);
  });

  it('preserves process.exit(1) behavior when NODE_ENV=production lacks MONGO_URI', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.MONGO_URI;

    let exitCode = null;
    process.exit = (code) => {
      exitCode = code;
      throw new Error('EXIT_SENTINEL');
    };
    console.error = () => {};

    await assert.rejects(() => connectDB(), /EXIT_SENTINEL/);
    assert.equal(exitCode, 1);
  });
});
