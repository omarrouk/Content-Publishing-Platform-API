const mongoose = require("mongoose");
const { bootstrapFirstAdmin } = require("../src/utils/adminAccounts");

async function main() {
  const [, , id, ...extra] = process.argv;
  if (!id || !/^[a-f0-9]{24}$/i.test(id) || extra.length) {
    console.error("Usage: npm run bootstrap:admin -- <existing-account-id>");
    process.exitCode = 1;
    return;
  }
  require("dotenv").config({ quiet: true });
  const uri = process.env.MONGODB_URI;
  if (!uri?.trim()) {
    console.error("Set MONGODB_URI to the intended database before bootstrapping an admin.");
    process.exitCode = 1;
    return;
  }
  try {
    await mongoose.connect(uri);
    await bootstrapFirstAdmin(id);
    console.log("First admin assigned to the selected account.");
  } catch (error) {
    console.error(error.isOperational ? error.message : "Could not assign the first admin. Check the database connection and transaction support.");
    process.exitCode = 1;
  } finally {
    try {
      await mongoose.disconnect();
    } catch {
      console.error("Could not close the database connection cleanly.");
      process.exitCode = 1;
    }
  }
}

main();
