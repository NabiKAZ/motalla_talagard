#!/usr/bin/env node
// Motalla Talagard
// A command-line bot for discovering characters and collecting gold in the Motalla Golden Hunt game.
// Game: https://motalla.ir/golden-hunt
// Site: https://motalla.ir/app/login?ref=827FAQ
// Project: https://github.com/NabiKAZ/motalla_talagard
// Author: https://x.com/NabiKAZ
// Channel: https://t.me/BotSorati

import fs from "node:fs";
import path from "node:path";
import { clearLine, cursorTo } from "node:readline";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import chalk from "chalk";
import yargs from "yargs";
import Table from "cli-table3";
import lockfile from "proper-lockfile";
import { chromium } from "playwright";
import { USERS } from "./users.mjs";
import { CONFIG } from "./config.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const API_BASE = CONFIG.API_BASE;
const STATS_FILE = path.join(__dirname, CONFIG.STATS_FILE || "stats.json");
const LOG_DIR = path.join(__dirname, CONFIG.LOG_DIR || "logs");
const RUN_LOG_DIR = path.join(__dirname, CONFIG.RUN_LOG_DIR || "logs-run");
const FILE_LOCK_OPTIONS = {
  realpath: false,
  stale: 30_000,
  update: 10_000,
  retries: { retries: 10, minTimeout: 10, maxTimeout: 50, factor: 1.2 },
};
const fileLockQueues = new Map();
let shutdownRequested = false;
const currentRunLogFiles = new Map();
const shutdownWaiters = new Set();
const LEVEL_STYLE = {
  info: chalk.bold.cyan("[INFO] "),
  success: chalk.bold.green("[OK]   "),
  warn: chalk.bold.yellow("[WARN] "),
  error: chalk.bold.red("[ERROR]"),
};
const LOG_TIME_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function timestamp() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function clock() {
  return new Date().toISOString();
}

function formatLogTimestamp(date = new Date()) {
  const parts = Object.fromEntries(
    LOG_TIME_FORMATTER.formatToParts(date).map(({ type, value }) => [type, value])
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}.${String(date.getMilliseconds()).padStart(3, "0")}`;
}

function logFileTimestamp(date = new Date()) {
  return formatLogTimestamp(date).replace(/[ :.]/g, "-");
}

function stripAnsi(value) {
  return String(value).replace(/\u001B\[[0-9;]*m/g, "");
}

export function runLog(userName, message, level = "info", scope = "user", logDir = RUN_LOG_DIR) {
  ensureDir(logDir);
  if (!currentRunLogFiles.has(logDir)) {
    currentRunLogFiles.set(logDir, path.join(logDir, `${logFileTimestamp()}__goldenhunt__run.log`));
  }
  const tag = scope === "watch"
    ? chalk.bold.magenta("[WATCH]")
    : scope === "system"
      ? chalk.bold.magenta("[SYSTEM]")
      : chalk.bold.cyan(`[${userName}]`);
  const line = `${chalk.gray(formatLogTimestamp())} ${LEVEL_STYLE[level] || LEVEL_STYLE.info} ${tag} ${message}`;
  fs.appendFileSync(currentRunLogFiles.get(logDir), `${stripAnsi(line)}\n`, "utf8");
  console.log(line);
}

function printBanner() {
  const gold = chalk.hex("#F6C453");
  const width = 60;
  const row = (content) => {
    const plainContent = stripAnsi(content);
    const zwnjCount = (plainContent.match(/\u200C/g) || []).length;
    const lamAlefCount = (plainContent.match(/لا/g) || []).length;
    const diacriticCount = (plainContent.match(/[ًٌٍَُِّْٰٕٖٜٟٓٔٗ٘ٙٚٛٝٞ]/g) || []).length;
    const padding = " ".repeat(Math.max(1, width - plainContent.length + zwnjCount + lamAlefCount + diacriticCount));
    return `  ${gold("│")} ${content}${padding}${gold("│")}`;
  };
  console.log([
    gold(`  ╭${"─".repeat(width + 1)}╮`),
    row(chalk.bold.hex("#FFD166")("✦  روبات بازی «طلاگَرد» مُطلا  ✦")),
    row(`${chalk.gray("سازنده:")} ${chalk.hex("#55DDE0")("https://x.com/NabiKAZ")}`),
    row(`${chalk.gray("کانـال:")} ${chalk.hex("#55DDE0")("https://t.me/BotSorati")}`),
    row(`${chalk.gray("پـروژه:")} ${chalk.hex("#55DDE0")("https://github.com/NabiKAZ/motalla_talagard")}`),
    row(`${chalk.gray("بــازی:")} ${chalk.hex("#55DDE0")("https://motalla.ir/golden-hunt")}`),
    gold(`  ╰${"─".repeat(width + 1)}╯`),
    "",
  ].join("\n"));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForShutdownOrTimeout(milliseconds) {
  if (shutdownRequested) return Promise.resolve(true);
  return new Promise((resolve) => {
    let timer;
    const finish = (interrupted) => {
      clearTimeout(timer);
      shutdownWaiters.delete(onShutdown);
      resolve(interrupted);
    };
    const onShutdown = () => finish(true);
    timer = setTimeout(() => finish(false), milliseconds);
    shutdownWaiters.add(onShutdown);
  });
}

function requestGracefulShutdown() {
  if (shutdownRequested) return;
  shutdownRequested = true;
  process.exitCode = 130;
  for (const wake of [...shutdownWaiters]) wake();
  try {
    runLog(null, "Ctrl+C received; exiting safely.", "warn", "system");
  } catch (error) {
    console.error(`Could not write shutdown log: ${error.message}`);
  }
}

async function countdown(userName, seconds, message) {
  const header = `${chalk.gray(formatLogTimestamp())} ${LEVEL_STYLE.info} ${chalk.cyan(`[${userName}]`)} `;
  for (let remaining = seconds; remaining > 0; remaining--) {
    if (shutdownRequested) break;
    const line = `${header}${chalk.yellow(`⏳ ${message}: ${remaining} ثانیه`)}`;
    if (process.stdout.isTTY) {
      cursorTo(process.stdout, 0);
      clearLine(process.stdout, 0);
      process.stdout.write(line);
    } else {
      console.log(line);
    }
    if (await waitForShutdownOrTimeout(1000)) break;
  }
  if (process.stdout.isTTY) {
    cursorTo(process.stdout, 0);
    clearLine(process.stdout, 0);
  }
  if (!shutdownRequested) runLog(userName, `${message}؛ مکث تمام شد.`, "success");
}

async function turnCountdown(userName, seconds) {
  await countdown(userName, seconds, "زمان تا بررسی بعدی");
}

async function roundCountdown(userName, seconds) {
  await countdown(userName, seconds, "زمان تا راند بعد");
}

async function watchCountdown(targetMs, message, nonTtyIntervalMs = 60_000) {
  const header = `${chalk.gray(formatLogTimestamp())} ${LEVEL_STYLE.info} ${chalk.magenta("[WATCH]")} `;
  while (true) {
    if (shutdownRequested) break;
    const remaining = targetMs - Date.now();
    if (remaining <= 0) break;
    const line = `${header}${chalk.yellow(`⏳ ${message}: ${formatCountdown(remaining)}`)}`;
    if (process.stdout.isTTY) {
      cursorTo(process.stdout, 0);
      clearLine(process.stdout, 0);
      process.stdout.write(line);
      if (await waitForShutdownOrTimeout(Math.min(remaining, 1000))) break;
    } else {
      runLog(null, `⏳ ${message}: ${formatCountdown(remaining)}`, "info", "watch");
      if (await waitForShutdownOrTimeout(Math.min(remaining, nonTtyIntervalMs))) break;
    }
  }
  if (process.stdout.isTTY) {
    cursorTo(process.stdout, 0);
    clearLine(process.stdout, 0);
  }
  if (!shutdownRequested) runLog(null, "نوبت بعدی فرا رسیده است.", "success", "watch");
}

export function formatCountdown(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const clock = [hours, minutes, seconds].map((n) => String(n).padStart(2, "0")).join(":");
  return days ? `${days}d ${clock}` : clock;
}

function randomBetween(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

// Next midnight in Iran time (UTC+3:30). The game resets daily at 00:00 IRST.
export function nextIranMidnight(now = Date.now()) {
  const IRAN_OFFSET_MS = 3.5 * 3_600_000;
  const local = new Date(now + IRAN_OFFSET_MS);
  const next = new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1)
  );
  return next.getTime() - IRAN_OFFSET_MS;
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

async function withFileLock(file, operation) {
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  const key = path.resolve(file);
  const previous = fileLockQueues.get(key) || Promise.resolve();
  let releaseQueue;
  const queued = new Promise((resolve) => {
    releaseQueue = resolve;
  });
  const queueTail = previous.then(() => queued);
  fileLockQueues.set(key, queueTail);
  await previous;
  try {
    const release = await lockfile.lock(file, FILE_LOCK_OPTIONS);
    try {
      return await operation();
    } finally {
      await release();
    }
  } finally {
    releaseQueue();
    if (fileLockQueues.get(key) === queueTail) fileLockQueues.delete(key);
  }
}

export async function writeJsonAtomic(file, value, renameFile = fs.promises.rename) {
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  const tempFile = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);
  try {
    await fs.promises.writeFile(tempFile, `${JSON.stringify(value, null, 2)}\n`, {
      encoding: "utf8",
      flag: "wx",
    });
    const retryableCodes = new Set(["EACCES", "EBUSY", "EPERM"]);
    const deadline = Date.now() + 700;
    let delay = 100;
    while (true) {
      try {
        await renameFile(tempFile, file);
        break;
      } catch (error) {
        if (!retryableCodes.has(error.code) || Date.now() >= deadline) throw error;
        await sleep(Math.min(delay, deadline - Date.now()));
        delay = Math.min(delay * 2, 250);
      }
    }
  } finally {
    try {
      await fs.promises.unlink(tempFile);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
}

function loadStats() {
  return readJson(STATS_FILE, { version: 1, users: {} });
}

async function updateStats(userName, patch) {
  await withFileLock(STATS_FILE, async () => {
    const stats = loadStats();
    const user = stats.users[userName] ||= {
      runs: 0,
      discovered: 0,
      gold: 0,
      bestTotal: 0,
      days: {},
    };
    user.runs += patch.runDelta || 0;
    user.discovered += patch.discoveredDelta || 0;
    user.gold += patch.goldDelta || 0;
    user.bestTotal = Math.max(user.bestTotal || 0, patch.bestTotal || 0);
    const day = user.days[timestamp()] ||= { runs: 0, discovered: 0, gold: 0 };
    day.runs += patch.runDelta || 0;
    day.discovered += patch.discoveredDelta || 0;
    day.gold += patch.goldDelta || 0;
    await writeJsonAtomic(STATS_FILE, stats);
  });
}

function maskCookieHeader(header) {
  return String(header || "").replace(/(motalla_session=)[^;\s]+/gi, "$1***");
}

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

async function apiPost(user, endpoint, body = null, verbose = false, retries = 3) {
  const url = `${API_BASE}/${endpoint}`;
  const cookie = String(user.cookie ?? "").trim();
  if (!cookie) {
    throw new Error(`Missing cookie for user "${user.name}"; set cookie: "<cookie>" in users.mjs`);
  }
  const init = {
    method: "POST",
    headers: {
      "Accept": "*/*",
      "Accept-Encoding": "gzip, deflate, br, zstd",
      "Accept-Language": "en-US,en;q=0.9",
      "Content-Type": "application/json",
      "x-motalla-client": "web",
      "Origin": "https://motalla.ir",
      "Referer": CONFIG.GAME_URL,
      "Sec-Fetch-Dest": "empty",
      "Sec-Fetch-Mode": "cors",
      "Sec-Fetch-Site": "same-origin",
      "TE": "trailers",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0",
      "Cookie": cookie,
    },
  };
  if (body !== null) init.body = JSON.stringify(body);

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (shutdownRequested) throw new Error(`aborted before ${endpoint} request`);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), CONFIG.API_TIMEOUT_MS);
    let response;
    try {
      response = await fetch(url, { ...init, signal: controller.signal });
    } catch (error) {
      clearTimeout(timeout);
      lastError = error;
      if (error.name === "AbortError") {
        lastError = new Error(`timeout after ${CONFIG.API_TIMEOUT_MS}ms from ${endpoint}`);
      }
      if (attempt < retries) {
        await sleep(CONFIG.API_RETRY_DELAY_MS * (attempt + 1));
        continue;
      }
      throw lastError;
    }
    clearTimeout(timeout);

    const text = await response.text();
    if (response.status === 401) {
      throw new Error(
        `HTTP 401 from ${endpoint}: the saved cookie for "${user.name}" was rejected; replace it in users.mjs with a fresh cookie`
      );
    }
    if (RETRYABLE_STATUS.has(response.status) && attempt < retries) {
      lastError = new Error(`HTTP ${response.status} from ${endpoint}`);
      await sleep(CONFIG.API_RETRY_DELAY_MS * (attempt + 1));
      continue;
    }

    let json;
    try {
      json = JSON.parse(text);
    } catch {
      if (attempt < retries) {
        lastError = new Error(`Invalid JSON from ${endpoint}: HTTP ${response.status}`);
        await sleep(CONFIG.API_RETRY_DELAY_MS * (attempt + 1));
        continue;
      }
      throw new Error(`Invalid JSON from ${endpoint}: HTTP ${response.status}`);
    }

    if (verbose) {
      ensureDir(LOG_DIR);
      const safeName = String(user.name).replace(/[^a-z0-9_-]/gi, "_");
      const safeEndpoint = String(endpoint).replace(/[^a-z0-9_-]/gi, "_");
      const file = path.join(LOG_DIR, `${logFileTimestamp()}__${safeName}__POST__${safeEndpoint}.log`);
      fs.writeFileSync(file, JSON.stringify({
        timestamp: clock(),
        url,
        requestHeaders: {
          ...init.headers,
          Cookie: maskCookieHeader(init.headers.Cookie),
        },
        body,
        status: response.status,
        response: json,
      }, null, 2), "utf8");
    }
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${endpoint}`);
    return json;
  }
  throw lastError;
}

async function readProgress(user, verbose) {
  const json = await apiPost(user, "customer/readGoldenHuntProgress", {}, verbose);
  return json;
}

async function readUserProfile(user, verbose) {
  const json = await apiPost(user, "user/me", {}, verbose);
  return json;
}

async function readServerTime(user, verbose) {
  const json = await apiPost(user, "time/readTime", {}, verbose);
  return json;
}

function parseCookieHeader(cookieHeader) {
  return String(cookieHeader || "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const separator = part.indexOf("=");
      if (separator < 1) return null;
      return {
        name: part.slice(0, separator).trim(),
        value: part.slice(separator + 1).trim(),
        domain: "motalla.ir",
        path: "/",
      };
    })
    .filter(Boolean);
}

async function humanDelay(minMs, maxMs) {
  await sleep(randomBetween(minMs, maxMs));
}

async function moveMouseNaturally(page) {
  const viewport = page.viewportSize() || { width: 1280, height: 720 };
  const steps = randomBetween(8, 18);
  let x = randomBetween(20, Math.max(21, viewport.width - 20));
  let y = randomBetween(20, Math.max(21, viewport.height - 20));
  for (let index = 0; index < steps; index++) {
    x = Math.max(0, Math.min(viewport.width - 1, x + randomBetween(-180, 180)));
    y = Math.max(0, Math.min(viewport.height - 1, y + randomBetween(-120, 120)));
    await page.mouse.move(x, y, { steps: randomBetween(2, 5) });
    await sleep(randomBetween(20, 90));
  }
}

async function playBrowserMode(user, args) {
  const cookies = parseCookieHeader(user.cookie);
  if (!cookies.length) throw new Error(`Missing cookie for user "${user.name}"`);

  const executableCandidates = [
    process.env.CHROME_EXECUTABLE,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean);

  const executablePath = executableCandidates.find((candidate) => fs.existsSync(candidate));
  let browser;
  try {
    browser = await chromium.launch({
      headless: !args.headed,
      slowMo: args.browserSlowMo,
      ...(executablePath ? { executablePath } : {}),
    });
  } catch (error) {
    throw new Error(`مرورگر Chromium یافت نشد. Chrome یا Edge را نصب کنید یا CHROME_EXECUTABLE را تنظیم کنید. ${error.message}`);
  }

  try {
    const context = await browser.newContext({
      viewport: { width: randomBetween(1280, 1600), height: randomBetween(720, 900) },
      locale: "fa-IR",
      timezoneId: "Asia/Tehran",
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });
    await context.addCookies(cookies);
    const page = await context.newPage();

    let discovered = 0;
    for (const gamePath of CONFIG.SPAWN_PATHS) {
      if (shutdownRequested) break;

      await page.goto(`${CONFIG.GAME_URL.replace(/\/golden-hunt$/, "")}${gamePath}`, {
        waitUntil: "domcontentloaded",
        timeout: CONFIG.API_TIMEOUT_MS,
      });
      await page.waitForTimeout(randomBetween(args.stageDelayMinMs, args.stageDelayMaxMs));
      await moveMouseNaturally(page);

      const actor = page.locator(".gh-marker .gh-actor").first();
      if (await actor.count()) {
        await actor.scrollIntoViewIfNeeded();
        await humanDelay(args.stageDelayMinMs, args.stageDelayMaxMs);

        const ariaLabel = await actor.getAttribute("aria-label");
        runLog(user.name, `پرنده در DOM دیده شد: ${ariaLabel || "gh-actor"}`, "success");

        if (!args.dryRun) {
          const discoverResponse = page.waitForResponse(
            (response) => response.url().includes("/api/customer/discoverGoldenHunt") && response.request().method() === "POST",
            { timeout: CONFIG.API_TIMEOUT_MS }
          ).catch(() => null);

          await actor.click({ delay: randomBetween(20, 90) });
          const response = await discoverResponse;
          if (response) {
            const json = await response.json().catch(() => null);
            if (json) {
              const after = progressSummary(json);
              discovered++;
              runLog(
                user.name,
                `کشف ثبت شد؛ progress=${after.discovered}/${after.total} earned=${after.earned}mg`,
                "success"
              );
              await updateStats(user.name, {
                runDelta: 1,
                discoveredDelta: 1,
                goldDelta: Math.max(0, after.earned),
                bestTotal: after.discovered,
              });
            }
          } else {
            runLog(user.name, "کلیک انجام شد اما discover response دریافت نشد", "warn");
          }
        } else {
          runLog(user.name, "dry run: کلیک روی پرنده انجام نشد", "warn");
        }

        await humanDelay(args.stageDelayMinMs, args.stageDelayMaxMs);
      } else {
        runLog(user.name, `پرنده‌ای در ${gamePath} دیده نشد`, "info");
      }

      if (args.maxRounds > 0 && discovered >= args.maxRounds) break;
    }

    return { stopped: false, interrupted: shutdownRequested, nextResetAt: null };
  } finally {
    await browser.close();
  }
}

export function selectedUsers(args, configuredUsers = USERS) {
  if (!args.user) return configuredUsers;
  const names = args.user.split(",").map((s) => s.trim()).filter(Boolean);
  if (names.includes("all")) return configuredUsers;
  const invalidPatterns = names.filter((name) => name.includes("*") && !/^[^*]+\*$/.test(name));
  if (invalidPatterns.length) {
    throw new Error(`Invalid user pattern(s): ${invalidPatterns.join(", ")} (only a trailing * is supported)`);
  }
  const matches = (user, name) =>
    name.endsWith("*") ? user.name.startsWith(name.slice(0, -1)) : user.name === name;
  const found = configuredUsers.filter((user) => names.some((name) => matches(user, name)));
  const missing = names.filter((name) => !configuredUsers.some((user) => matches(user, name)));
  if (missing.length) throw new Error(`Unknown user(s): ${missing.join(", ")}`);
  if (!found.length) throw new Error("No users selected");
  return found;
}

export function maskAccountName(name) {
  const characters = Array.from(String(name));
  return characters.length <= 2
    ? characters.join("")
    : `${characters.slice(0, 2).join("")}${"*".repeat(Math.max(0, characters.length - 3))}${characters.at(-1)}`;
}

export function maskMobileNumber(mobile) {
  const digits = String(mobile).replace(/\D/g, "");
  return digits.length <= 3 ? digits : `${digits.slice(0, 3)}${"*".repeat(digits.length - 3)}`;
}

function printUsers() {
  runLog(null, "──── users.mjs ────", "info", "system");
  if (!USERS.length) {
    runLog(null, "No users configured. Copy users.example.mjs to users.mjs.", "warn", "system");
    return;
  }
  USERS.forEach((user, index) => {
    runLog(null, `${String(index + 1).padEnd(3)} ${chalk.bold(user.name)} [configured]`, "info", "system");
  });
}

function printStats(name, showHeading = true) {
  const stats = loadStats();
  if (showHeading) {
    console.log(chalk.bold.cyan(`──── آمار${name ? `: ${name}` : ""} ────`));
  }

  const names = name
    ? (Object.hasOwn(stats.users, name) ? [name] : [])
    : Object.keys(stats.users);

  if (names.length === 0) {
    console.log(chalk.gray(name ? "آمار این حساب ثبت نشده است." : "هنوز آماری ثبت نشده است."));
    return;
  }

  const summaryTable = new Table({
    head: [
      chalk.bold.cyan("حساب"),
      chalk.bold.cyan("تعداد اجرا"),
      chalk.bold.cyan("کشف‌شده"),
      chalk.bold.cyan("طلا(mg)"),
      chalk.bold.cyan("بهترین کل"),
    ],
    style: { head: ["cyan"], border: ["gray"] },
  });

  for (const userName of names) {
    const user = stats.users[userName];
    summaryTable.push([
      chalk.bold(userName),
      chalk.bold.cyan(String(user.runs || 0)),
      chalk.bold.green(String(user.discovered || 0)),
      chalk.bold.yellow(String(user.gold || 0)),
      chalk.bold.magenta(String(user.bestTotal || 0)),
    ]);
  }
  console.log(summaryTable.toString());

  const dailyTable = new Table({
    head: [
      chalk.bold.cyan("حساب"),
      chalk.bold.cyan("تاریخ"),
      chalk.bold.cyan("تعداد اجرا"),
      chalk.bold.cyan("کشف‌شده"),
      chalk.bold.cyan("طلا(mg)"),
    ],
    style: { head: ["cyan"], border: ["gray"] },
  });

  let hasDailyRows = false;
  for (const userName of names) {
    const days = stats.users[userName].days || {};
    const dates = Object.keys(days).sort((a, b) => b.localeCompare(a));
    for (const date of dates) {
      hasDailyRows = true;
      const day = days[date];
      dailyTable.push([
        chalk.bold(userName),
        chalk.gray(date),
        chalk.bold.cyan(String(day.runs || 0)),
        chalk.bold.green(String(day.discovered || 0)),
        chalk.bold.yellow(String(day.gold || 0)),
      ]);
    }
  }

  if (hasDailyRows) {
    console.log(chalk.bold.cyan("\nآمار روزانه"));
    console.log(dailyTable.toString());
  }
}

function parseArgs(argv) {
  return yargs(argv)
    .scriptName("bot")
    .usage("$0 [options]\n\nAutomate Motalla Golden Hunt using configured accounts.")
    .parserConfiguration({ "short-option-groups": false })
    .option("user", { alias: "u", type: "string", describe: "User name(s), comma-separated; trailing * matches a name prefix" })
    .option("list-users", { alias: "lu", type: "boolean", default: false, describe: "List configured users" })
    .option("check", { alias: "ck", type: "boolean", default: false, describe: "Check account state only" })
    .option("stats", { alias: "st", type: "boolean", default: false, describe: "Print saved statistics" })
    .option("status", { alias: "s", type: "boolean", default: false, describe: "Print account state and local statistics" })
    .option("mask", {
      type: "boolean",
      default: false,
      describe: "Mask account names and mobile numbers in the status table",
    })
    .option("dry-run", { alias: "dr", type: "boolean", default: false, describe: "Probe spawns but do not discover" })
    .option("browser-mode", { type: "boolean", default: false, describe: "Browse pages with Playwright and click visible golden-hunt actors" })
    .option("headed", { type: "boolean", default: false, describe: "Open a visible browser in browser mode" })
    .option("browser-slow-mo", { type: "number", default: 0, describe: "Slow Playwright actions by milliseconds" })
    .option("max-rounds", { type: "number", default: 0, describe: "Maximum rounds to play (0 = unlimited)" })
    .option("round-gap", {
      type: "number",
      default: CONFIG.ROUND_GAP_SECONDS,
      describe: "Countdown seconds between completed rounds",
    })
    .option("turn-gap", {
      type: "number",
      default: CONFIG.TURN_GAP_SECONDS,
      describe: "Delay seconds between turns in the same round",
    })
    .option("stage-delay-min-ms", {
      type: "number",
      default: CONFIG.STAGE_DELAY_MIN_MS,
      describe: "Minimum delay in milliseconds between API calls",
    })
    .option("stage-delay-max-ms", {
      type: "number",
      default: CONFIG.STAGE_DELAY_MAX_MS,
      describe: "Maximum delay in milliseconds between API calls",
    })
    .option("watch", { alias: "w", type: "boolean", default: true, describe: "Keep polling (default)" })
    .option("verbose", { alias: "v", type: "boolean", default: false, describe: "Save detailed API logs" })
    .check((args) => {
      if (!Number.isSafeInteger(args.maxRounds) || args.maxRounds < 0) {
        throw new Error("--max-rounds must be a non-negative integer.");
      }
      if (!Number.isSafeInteger(args.roundGap) || args.roundGap < 0 || args.roundGap > 3600) {
        throw new Error("--round-gap must be an integer from 0 to 3600.");
      }
      if (!Number.isSafeInteger(args.turnGap) || args.turnGap < 0 || args.turnGap > 3600) {
        throw new Error("--turn-gap must be an integer from 0 to 3600.");
      }
      if (!Number.isSafeInteger(args.stageDelayMinMs) || args.stageDelayMinMs < 0 || args.stageDelayMinMs > 3_600_000) {
        throw new Error("--stage-delay-min-ms must be an integer from 0 to 3600000.");
      }
      if (!Number.isSafeInteger(args.stageDelayMaxMs) || args.stageDelayMaxMs < 0 || args.stageDelayMaxMs > 3_600_000) {
        throw new Error("--stage-delay-max-ms must be an integer from 0 to 3600000.");
      }
      if (args.stageDelayMinMs > args.stageDelayMaxMs) {
        throw new Error("--stage-delay-min-ms must not exceed --stage-delay-max-ms.");
      }
      if (!Number.isSafeInteger(args.browserSlowMo) || args.browserSlowMo < 0 || args.browserSlowMo > 3600000) {
        throw new Error("--browser-slow-mo must be an integer from 0 to 3600000.");
      }
      return true;
    })
    .strict()
    .exitProcess(false)
    .fail((message, error) => {
      throw error || new Error(message);
    })
    .help()
    .alias("help", "h")
    .version("1.0.0")
    .alias("version", "V")
    .parseSync();
}

function progressSummary(progress) {
  const discovered = Array.isArray(progress?.discoveredIds) ? progress.discoveredIds.length : 0;
  const total = Number(progress?.total ?? 0);
  const earned = Number(progress?.earnedGoldMg ?? 0);
  const pending = Number(progress?.pendingGoldMg ?? 0);
  const maxGold = Number(progress?.maxGoldMg ?? 0);
  return {
    discovered,
    total,
    earned,
    pending,
    maxGold,
    status: progress?.status ?? "UNKNOWN",
    dailyLimitReached: Boolean(progress?.dailyLimitReached),
    nextDailyResetAt: progress?.nextDailyResetAt ?? null,
  };
}

async function playUser(user, args) {
  let progress;
  try {
    progress = await readProgress(user, args.verbose);
  } catch (error) {
    throw error;
  }
  if (shutdownRequested) return { stopped: false, interrupted: true };

  const summary = progressSummary(progress);
  runLog(
    user.name,
    `${chalk.gray("discovered=")}${chalk.bold.cyan(`${summary.discovered}/${summary.total}`)} ${chalk.gray("earned=")}${chalk.bold.green(`${summary.earned}mg`)} ${chalk.gray("pending=")}${chalk.bold.yellow(`${summary.pending}mg`)} ${chalk.gray("max=")}${chalk.bold.green(`${summary.maxGold}mg`)} ${chalk.gray("status=")}${chalk.bold.magenta(summary.status)}`
  );

  if (summary.dailyLimitReached) {
    runLog(user.name, `daily limit reached; next reset at ${summary.nextDailyResetAt}`, "warn");
  }

  if (args.check) return { stopped: false, remaining: summary.total - summary.discovered };

  let roundsCompleted = 0;
  let consecutiveErrors = 0;
  let nextResetAt = null;

  while (true) {
    if (shutdownRequested) return { stopped: false, interrupted: true };
    if (args.maxRounds > 0 && roundsCompleted >= args.maxRounds) break;

    progress = await readProgress(user, args.verbose);
    if (shutdownRequested) return { stopped: false, interrupted: true };
    const current = progressSummary(progress);

    if (current.dailyLimitReached) {
      nextResetAt = current.nextDailyResetAt;
      runLog(user.name, `daily limit reached; next reset at ${current.nextDailyResetAt}`, "warn");
      break;
    }
    if (current.discovered >= current.total) {
      runLog(user.name, `all ${current.total} characters discovered; nothing left to do`, "success");
      break;
    }

    let foundAny = false;
    for (const gamePath of CONFIG.SPAWN_PATHS) {
      if (shutdownRequested) return { stopped: false, interrupted: true };

      let spawnJson;
      try {
        spawnJson = await apiPost(user, "customer/spawnGoldenHunt", { path: gamePath }, args.verbose);
      } catch (error) {
        consecutiveErrors++;
        runLog(user.name, `spawn error on ${gamePath} (${consecutiveErrors}/${CONFIG.MAX_CONSECUTIVE_ERRORS}): ${error.message}`, "error");
        if (consecutiveErrors >= CONFIG.MAX_CONSECUTIVE_ERRORS) return { stopped: true };
        if (await waitForShutdownOrTimeout(CONFIG.ERROR_COOLDOWN_MS)) {
          return { stopped: false, interrupted: true };
        }
        continue;
      }
      consecutiveErrors = 0;

      const actors = Array.isArray(spawnJson?.actors) ? spawnJson.actors : [];
      if (actors.length === 0) {
        runLog(user.name, `${chalk.gray("path=")}${chalk.blue(gamePath)} ${chalk.gray("→")} ${chalk.yellow("no character spawned")}`);
        await sleep(randomBetween(args.stageDelayMinMs, args.stageDelayMaxMs));
        continue;
      }

      for (const actor of actors) {
        if (shutdownRequested) return { stopped: false, interrupted: true };
        const characterId = actor.characterId ?? "unknown";
        const anchorId = actor.anchorId ?? "unknown";
        const surface = actor.surface ?? "unknown";
        const spawnToken = actor.spawnToken;

        runLog(
          user.name,
          `${chalk.gray("path=")}${chalk.blue(gamePath)} ${chalk.gray("→")} ${chalk.bold.green("character spawned")} ${chalk.gray("character=")}${chalk.bold.cyan(characterId)} ${chalk.gray("anchor=")}${chalk.gray(anchorId)} ${chalk.gray("surface=")}${chalk.gray(surface)}`
        );

        if (args.dryRun) {
          runLog(user.name, "dry run: discovery skipped", "warn");
          continue;
        }

        await sleep(randomBetween(args.stageDelayMinMs, args.stageDelayMaxMs));
        let discoverJson;
        try {
          discoverJson = await apiPost(user, "customer/discoverGoldenHunt", { spawnToken }, args.verbose);
        } catch (error) {
          consecutiveErrors++;
          runLog(user.name, `discover error for ${characterId} (${consecutiveErrors}/${CONFIG.MAX_CONSECUTIVE_ERRORS}): ${error.message}`, "error");
          if (consecutiveErrors >= CONFIG.MAX_CONSECUTIVE_ERRORS) return { stopped: true };
          if (await waitForShutdownOrTimeout(CONFIG.ERROR_COOLDOWN_MS)) {
            return { stopped: false, interrupted: true };
          }
          continue;
        }
        consecutiveErrors = 0;

        const after = progressSummary(discoverJson);
        const newlyDiscovered = after.discovered > current.discovered;
        const goldDelta = after.earned - current.earned;

        if (newlyDiscovered) {
          try {
            await updateStats(user.name, {
              runDelta: 1,
              discoveredDelta: 1,
              goldDelta: Math.max(0, goldDelta),
              bestTotal: after.discovered,
            });
          } catch (error) {
            runLog(user.name, `statistics update failed; continuing: ${error.message}`, "warn");
          }
          runLog(
            user.name,
            `${chalk.bgGreen.black.bold(" ✓ DISCOVERED ")} ${chalk.gray("character=")}${chalk.bold.green(characterId)} ${chalk.gray("progress=")}${chalk.bold.cyan(`${after.discovered}/${after.total}`)} ${chalk.gray("earned=")}${chalk.bold.green(`+${goldDelta}mg`)}`,
            "success"
          );
        } else {
          runLog(
            user.name,
            `${chalk.bgYellow.black.bold(" ⚠ ALREADY ")} ${chalk.gray("character=")}${chalk.bold.yellow(characterId)} ${chalk.gray("progress=")}${chalk.bold.cyan(`${after.discovered}/${after.total}`)}`,
            "warn"
          );
        }
        foundAny = true;
        await sleep(randomBetween(args.stageDelayMinMs, args.stageDelayMaxMs));
      }
    }

    if (shutdownRequested) return { stopped: false, interrupted: true };

    if (!foundAny) {
      runLog(user.name, "no characters spawned on any probed path this round", "warn");
    }

    roundsCompleted++;
    const maxReached = args.maxRounds > 0 && roundsCompleted >= args.maxRounds;
    if (maxReached) break;

    progress = await readProgress(user, args.verbose);
    const final = progressSummary(progress);
    if (final.discovered >= final.total) {
      runLog(user.name, `all ${final.total} characters discovered; done`, "success");
      break;
    }
    if (final.dailyLimitReached) {
      nextResetAt = final.nextDailyResetAt;
      runLog(user.name, `daily limit reached; next reset at ${final.nextDailyResetAt}`, "warn");
      break;
    }

    runLog(user.name, `round ${roundsCompleted} complete; next round in ${args.roundGap}s`, "warn");
    await roundCountdown(user.name, args.roundGap);
  }

  return { stopped: false, interrupted: shutdownRequested, nextResetAt };
}

async function playUserResumable(user, args) {
  let consecutiveErrors = 0;

  while (consecutiveErrors < CONFIG.MAX_CONSECUTIVE_ERRORS) {
    if (shutdownRequested) return { stopped: false, interrupted: true };
    try {
      const result = await playUser(user, args);
      if (result.interrupted || shutdownRequested) return { ...result, interrupted: true };
      if (!result.stopped) return result;
      consecutiveErrors++;
      if (result.nextResetAt) {
        runLog(user.name, `daily limit reached; waiting until next reset at ${result.nextResetAt}`, "warn");
        return { stopped: false, interrupted: false, nextResetAt: result.nextResetAt };
      }
      runLog(
        user.name,
        `run interrupted; resuming from current server state (${consecutiveErrors}/${CONFIG.MAX_CONSECUTIVE_ERRORS})`,
        "warn"
      );
    } catch (error) {
      if (shutdownRequested) {
        runLog(user.name, `exiting after interrupted request: ${error.message}`, "warn");
        return { stopped: false, interrupted: true };
      }
      consecutiveErrors++;
      runLog(
        user.name,
        `run error; resuming from current server state (${consecutiveErrors}/${CONFIG.MAX_CONSECUTIVE_ERRORS}): ${error.message}`,
        "warn"
      );
    }

    if (consecutiveErrors < CONFIG.MAX_CONSECUTIVE_ERRORS) {
      if (await waitForShutdownOrTimeout(Math.min(CONFIG.ERROR_COOLDOWN_MS, 1000))) {
        return { stopped: false, interrupted: true };
      }
    }
  }

  return { stopped: true, interrupted: false };
}

async function main() {
  printBanner();
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    runLog(null, error.message, "error", "system");
    process.exitCode = 1;
    return;
  }
  if (args.help || args.version) {
    return;
  }
  if (args.verbose) {
    ensureDir(LOG_DIR);
  }
  if (args.listUsers) {
    printUsers();
    return;
  }
  if (args.stats) {
    printStats();
    return;
  }

  if (!USERS.length) {
    runLog(null, "No users configured. Copy users.example.mjs to users.mjs.", "error", "system");
    process.exitCode = 1;
    return;
  }

  let users;
  try {
    users = selectedUsers(args);
  } catch (error) {
    runLog(null, error.message, "error", "system");
    process.exitCode = 1;
    return;
  }

  if (args.status) {
    const rows = [];
    for (const user of users) {
      if (shutdownRequested) return;
      let progress;
      let profile;
      try {
        progress = await readProgress(user, args.verbose);
        profile = await readUserProfile(user, args.verbose);
      } catch (error) {
        runLog(user.name, error.message, "error");
        continue;
      }
      if (shutdownRequested) return;

      const summary = progressSummary(progress);
      const phone = profile?.auth?.phoneNumber ?? profile?.phoneNumber ?? profile?.phone ?? null;
      rows.push({
        name: user.name,
        mobile: phone,
        discovered: summary.discovered,
        total: summary.total,
        earned: summary.earned,
        pending: summary.pending,
        maxGold: summary.maxGold,
        remaining: summary.total - summary.discovered,
        dailyLimitReached: summary.dailyLimitReached,
        status: summary.status,
      });
    }

    if (rows.length === 0) {
      runLog(null, "No users available", "warn", "system");
      return;
    }

    const table = new Table({
      head: [
        chalk.bold.cyan("ردیف"),
        chalk.bold.cyan("حساب"),
        chalk.bold.cyan("موبایل"),
        chalk.bold.cyan("کشف"),
        chalk.bold.cyan("طلا(mg)"),
        chalk.bold.cyan("در انتظار"),
        chalk.bold.cyan("حداکثر"),
        chalk.bold.cyan("باقیمانده"),
        chalk.bold.cyan("سقف روزانه"),
        chalk.bold.cyan("وضعیت"),
      ],
      colWidths: [7, 16, 14, 9, 10, 11, 10, 11, 12, 18],
      style: { head: ["cyan"], border: ["gray"] },
    });

    rows.forEach((row, index) => {
      const accountName = args.mask ? maskAccountName(row.name) : row.name;
      const mobile = row.mobile == null
        ? "—"
        : args.mask
          ? maskMobileNumber(row.mobile)
          : String(row.mobile);
      const statusDisplay =
        row.status === "VERIFICATION_REQUIRED"
          ? chalk.bold.yellow("نیاز به تأیید")
          : row.status === "AVAILABLE"
            ? chalk.bold.green("فعال")
            : chalk.bold.gray(row.status);
      const limitDisplay = row.dailyLimitReached
        ? chalk.bold.red("رسیده")
        : chalk.bold.green("—");
      table.push([
        chalk.gray(String(index + 1)),
        chalk.bold(accountName),
        chalk.bold.hex("#55DDE0")(mobile),
        chalk.bold.cyan(`${row.discovered}/${row.total}`),
        chalk.bold.green(`${row.earned}mg`),
        chalk.bold.yellow(`${row.pending}mg`),
        chalk.bold.green(`${row.maxGold}mg`),
        chalk.bold.magenta(String(row.remaining)),
        limitDisplay,
        statusDisplay,
      ]);
    });

    console.log(table.toString());
    return;
  }

  let allUsersExhausted = true;
  const failedUsers = new Set();
  for (let index = 0; index < users.length; index++) {
    if (shutdownRequested) break;
    const user = users[index];
    try {
      const result = args.browserMode
        ? await playBrowserMode(user, args)
        : await playUserResumable(user, args);
      if (result.interrupted || shutdownRequested) break;
      if (result.stopped) failedUsers.add(user.name);
      if (!result.stopped) allUsersExhausted = false;
    } catch (error) {
      if (shutdownRequested) break;
      runLog(user.name, `fatal error: ${error.message}`, "error");
      failedUsers.add(user.name);
      allUsersExhausted = false;
    }
    if (index < users.length - 1) {
      if (await waitForShutdownOrTimeout(randomBetween(CONFIG.USER_SWITCH_DELAY_MIN_MS, CONFIG.USER_SWITCH_DELAY_MAX_MS))) {
        break;
      }
    }
  }

  if (shutdownRequested) return;
  if (args.check) return;
  if (!args.watch) return;

  let nextResetAt = null;
  while (true) {
    if (nextResetAt && Date.now() >= nextResetAt) nextResetAt = null;
    const recovering = failedUsers.size > 0;
    const fallbackTarget = nextIranMidnight();
    const target = recovering
      ? Date.now() + 1000
      : nextResetAt
        ? Math.max(Date.now() + 1000, nextResetAt)
        : fallbackTarget;
    const countdownMessage = recovering
      ? "ادامه از وضعیت فعلی پس از خطا"
      : nextResetAt
        ? "زمان تا بررسی مجدد (سقف روزانه)"
        : "زمان تا بررسی مجدد (ریست روزانه)";
    await watchCountdown(target, countdownMessage);
    if (shutdownRequested) return;
    const usersToRun = recovering
      ? users.filter((user) => failedUsers.has(user.name))
      : users;
    failedUsers.clear();
    allUsersExhausted = true;
    runLog(null, recovering ? "resuming interrupted users" : "rechecking users", "info", "watch");
    for (const user of usersToRun) {
      if (shutdownRequested) return;
      try {
        const result = args.browserMode
          ? await playBrowserMode(user, { ...args, maxRounds: 0 })
          : await playUserResumable(user, { ...args, maxRounds: 0 });
        if (result.interrupted || shutdownRequested) return;
        if (result.stopped) failedUsers.add(user.name);
        if (!result.stopped) allUsersExhausted = false;
        if (result.nextResetAt) nextResetAt = result.nextResetAt;
      } catch (error) {
        if (shutdownRequested) return;
        runLog(user.name, `watch error: ${error.message}`, "warn");
        failedUsers.add(user.name);
        allUsersExhausted = false;
      }
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  process.on("SIGINT", requestGracefulShutdown);
  await main();
}
