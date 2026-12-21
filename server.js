const mongoose = require("mongoose");
const connectDB = require("./src/config/db");

process.on("uncaughtException", (err) => {
  console.log("UNCAUGHT EXCEPTION! Shutting down...");
  console.log(err.name, err.message);
  process.exit(1);
});

require("dotenv").config();
const app = require("./src/app");

const port = process.env.PORT || 3000;

async function start() {
  const missing = ["MONGODB_URI", "JWT_SECRET"].filter((name) => !process.env[name]?.trim());
  if (missing.length) {
    console.error(`Startup failed: set ${missing.join(", ")}.`);
    process.exitCode = 1;
    return;
  }

  try {
    await connectDB();
  } catch {
    console.error("Startup failed: could not connect to MongoDB.");
    process.exitCode = 1;
    return;
  }

  const server = app.listen(port, () => {
    console.log(`App Is Running On Port: ${port}`);
  });

  process.on("unhandledRejection", (err) => {
    console.log("UNHANDLED REJECTION! Shutting down...");
    console.log(err.name, err.message);
    server.close(() => {
      process.exit(1);
    });
  });

  let shuttingDown = false;
  process.on("SIGTERM", () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log("👋 SIGTERM RECEIVED. Shutting down gracefully");
    server.close(async (error) => {
      if (error) {
        console.error("Shutdown failed: could not close the HTTP server.");
        process.exitCode = 1;
      }
      try {
        await mongoose.disconnect();
      } catch {
        console.error("Shutdown failed: could not close the MongoDB connection.");
        process.exitCode = 1;
        return;
      }
      if (!error) console.log("HTTP server and MongoDB connection closed.");
    });
  });
}

start();
