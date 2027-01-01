import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  selectedUsers,
  maskAccountName,
  maskMobileNumber,
  writeJsonAtomic,
  formatCountdown,
  nextIranMidnight,
} from "../bot.mjs";

const TEST_USERS = [
  { name: "alice", cookie: "a=1" },
  { name: "bob", cookie: "b=2" },
  { name: "alex", cookie: "c=3" },
];

test("selectedUsers returns all users when no --user given", () => {
  assert.deepEqual(selectedUsers({ user: undefined }, TEST_USERS), TEST_USERS);
});

test("selectedUsers supports comma-separated names", () => {
  const result = selectedUsers({ user: "alice,bob" }, TEST_USERS);
  assert.deepEqual(result.map((u) => u.name), ["alice", "bob"]);
});

test("selectedUsers supports trailing * prefix match", () => {
  const result = selectedUsers({ user: "al*" }, TEST_USERS);
  assert.deepEqual(result.map((u) => u.name), ["alice", "alex"]);
});

test("selectedUsers supports the literal 'all'", () => {
  assert.deepEqual(selectedUsers({ user: "all" }, TEST_USERS), TEST_USERS);
});

test("selectedUsers throws on unknown user", () => {
  assert.throws(() => selectedUsers({ user: "nobody" }, TEST_USERS), /Unknown user/);
});

test("selectedUsers throws on invalid pattern", () => {
  assert.throws(() => selectedUsers({ user: "*al*" }, TEST_USERS), /Invalid user pattern/);
});

test("maskAccountName masks long names but keeps short ones", () => {
  assert.equal(maskAccountName("alice"), "al**e");
  assert.equal(maskAccountName("ab"), "ab");
});

test("maskMobileNumber masks digits", () => {
  assert.equal(maskMobileNumber("09121234567"), "091********");
  assert.equal(maskMobileNumber("12"), "12");
});

test("formatCountdown formats hours:minutes:seconds", () => {
  assert.equal(formatCountdown(0), "00:00:00");
  assert.equal(formatCountdown(3_600_000), "01:00:00");
  assert.equal(formatCountdown(3_661_000), "01:01:01");
});

test("formatCountdown includes days when over 24h", () => {
  assert.equal(formatCountdown(90_000_000), "1d 01:00:00");
});

test("nextIranMidnight returns the next 00:00 IRST", () => {
  // 2026-12-26 12:00 UTC = 15:30 IRST; next midnight IRST = 2026-12-26 20:30 UTC
  const now = Date.parse("2026-12-26T12:00:00.000Z");
  const next = nextIranMidnight(now);
  assert.equal(new Date(next).toISOString(), "2026-12-26T20:30:00.000Z");
});

test("writeJsonAtomic writes and reads back", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "goldenhunt-test-"));
  const file = path.join(dir, "data.json");
  const value = { version: 1, hello: "world" };
  await writeJsonAtomic(file, value);
  const loaded = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.deepEqual(loaded, value);
  fs.rmSync(dir, { recursive: true, force: true });
});
