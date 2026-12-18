const path = require('node:path');
if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
}

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const { backfillMissingIssueKeys } = require('../services/issueKeyService');

const runMigration = async () => {
  await connectDB();
  const result = await backfillMissingIssueKeys();
  console.log(
    `Issue key migration complete: ${result.migratedCount} issue(s) updated.`
  );
  for (const entry of result.assignedKeys) {
    console.log(`  - ${entry._id} -> ${entry.issueKey}`);
  }
};

if (require.main === module) {
  runMigration()
    .catch((error) => {
      console.error(`Issue key migration failed: ${error.message}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    });
}

module.exports = { runMigration };
