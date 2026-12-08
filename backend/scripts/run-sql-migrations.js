"use strict";

const { spawnSync } = require("node:child_process");
const path = require("node:path");

const runnerPath = path.join(__dirname, "../dist/scripts/run-sql-migrations.js");
const result = spawnSync(process.execPath, [runnerPath], { stdio: "inherit" });

if (result.error) {
  console.error("Could not start the shared migration runner.");
  process.exitCode = 1;
} else {
  process.exitCode = result.status === null ? 1 : result.status;
}
