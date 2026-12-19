import { test } from "node:test";
import assert from "node:assert/strict";
import { schedulerStartupMessage } from "../src/server.js";

test("startup log explicitly describes scheduler state", () => {
  assert.equal(schedulerStartupMessage(true), "scheduler: enabled");
  assert.equal(schedulerStartupMessage(false), 'scheduler: disabled (SCHEDULER_ENABLED is not "1" — schedules will not run)');
});
