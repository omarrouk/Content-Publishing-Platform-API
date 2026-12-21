const mongoose = require("mongoose");

const databaseProbeTimeoutMs = 750;

async function databaseWritable(connection = mongoose.connection) {
  const { readyState, db } = connection;
  if (readyState !== 1 || !db) return false;
  try {
    // Db.command forwards AbortSignal in the pinned driver; Admin.command does not.
    const hello = await db.command({ hello: 1 }, {
      readPreference: "primary",
      signal: AbortSignal.timeout(databaseProbeTimeoutMs),
    });
    return hello.isWritablePrimary === true;
  } catch {
    // The probe must never disclose or log database connection details.
    return false;
  }
}

module.exports = { databaseWritable, databaseProbeTimeoutMs };
