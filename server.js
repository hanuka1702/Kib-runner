import express from "express";
import Database from "better-sqlite3";
import crypto from "crypto";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN || "";
const DEMO_MODE = process.env.DEMO_MODE !== "false";

app.use(express.json({ limit: "64kb" }));
app.use(express.static(path.join(__dirname, "public")));

const db = new Database(path.join(__dirname, "game.db"));
db.pragma("journal_mode = WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_key TEXT UNIQUE NOT NULL,
  telegram_id TEXT,
  username TEXT NOT NULL,
  display_name TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS weekly_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_key TEXT NOT NULL,
  week_id TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  best_run INTEGER NOT NULL DEFAULT 0,
  leaves INTEGER NOT NULL DEFAULT 0,
  letters TEXT NOT NULL DEFAULT '[]',
  word_bonus_claimed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(player_key, week_id)
);

CREATE TABLE IF NOT EXISTS archived_weeks (
  week_id TEXT PRIMARY KEY,
  archived_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

function israelDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric", month: "2-digit", day: "2-digit",
    weekday: "short"
  }).formatToParts(date);
  return Object.fromEntries(parts.map(p => [p.type, p.value]));
}

function currentWeekId() {
  // Week starts Saturday 00:00 Israel time.
  const now = new Date();
  const parts = israelDateParts(now);
  const localNoonUtc = new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" }).format(localNoonUtc);
  const order = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  const idx = order.indexOf(weekday);
  const daysSinceSaturday = (idx + 1) % 7;
  localNoonUtc.setUTCDate(localNoonUtc.getUTCDate() - daysSinceSaturday);
  return localNoonUtc.toISOString().slice(0,10);
}

function validateTelegramInitData(initData) {
  if (!BOT_TOKEN || !initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k,v]) => `${k}=${v}`)
    .join("\n");

  const secretKey = crypto.createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
  const calculated = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  if (!crypto.timingSafeEqual(Buffer.from(calculated), Buffer.from(hash))) return null;

  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || Math.abs(Date.now()/1000 - authDate) > 86400) return null;

  try {
    return JSON.parse(params.get("user") || "null");
  } catch {
    return null;
  }
}

function resolvePlayer(req) {
  const initData = req.body?.initData || req.headers["x-telegram-init-data"] || "";
  const tgUser = validateTelegramInitData(initData);

  if (tgUser?.id) {
    const username = tgUser.username ? `@${tgUser.username}` : `tg_${tgUser.id}`;
    return {
      playerKey: `tg:${tgUser.id}`,
      telegramId: String(tgUser.id),
      username,
      displayName: [tgUser.first_name, tgUser.last_name].filter(Boolean).join(" ") || username,
      authenticated: true
    };
  }

  if (DEMO_MODE) {
    const raw = String(req.body?.username || "").trim().replace(/^@/, "");
    if (/^[A-Za-z0-9_]{3,32}$/.test(raw)) {
      return {
        playerKey: `demo:${raw.toLowerCase()}`,
        telegramId: null,
        username: `@${raw}`,
        displayName: raw,
        authenticated: false
      };
    }
  }
  return null;
}

function ensurePlayer(p) {
  db.prepare(`
    INSERT INTO players(player_key, telegram_id, username, display_name)
    VALUES (@playerKey, @telegramId, @username, @displayName)
    ON CONFLICT(player_key) DO UPDATE SET
      username=excluded.username,
      display_name=excluded.display_name,
      updated_at=CURRENT_TIMESTAMP
  `).run(p);

  const weekId = currentWeekId();
  db.prepare(`
    INSERT OR IGNORE INTO weekly_scores(player_key, week_id) VALUES (?, ?)
  `).run(p.playerKey, weekId);

  return weekId;
}

function getProgress(playerKey, weekId) {
  const row = db.prepare(`SELECT * FROM weekly_scores WHERE player_key=? AND week_id=?`).get(playerKey, weekId);
  if (!row) return null;
  return {
    weekId,
    score: row.score,
    bestRun: row.best_run,
    leaves: row.leaves,
    letters: JSON.parse(row.letters || "[]"),
    wordBonusClaimed: !!row.word_bonus_claimed
  };
}

app.post("/api/session", (req, res) => {
  const p = resolvePlayer(req);
  if (!p) return res.status(401).json({ error: "Telegram login required or invalid demo username." });
  const weekId = ensurePlayer(p);
  res.json({ player: p, progress: getProgress(p.playerKey, weekId) });
});

app.post("/api/save", (req, res) => {
  const p = resolvePlayer(req);
  if (!p) return res.status(401).json({ error: "Unauthorized" });
  const weekId = ensurePlayer(p);

  const runScore = Math.max(0, Math.min(200000, Math.floor(Number(req.body.runScore || 0))));
  const leaves = Math.max(0, Math.min(5000, Math.floor(Number(req.body.leaves || 0))));
  const collectedLetters = Array.isArray(req.body.letters) ? req.body.letters.map(String) : [];
  const allowedLetters = [..."קיבוצניק"];

  const row = db.prepare(`SELECT * FROM weekly_scores WHERE player_key=? AND week_id=?`).get(p.playerKey, weekId);
  const oldLetters = new Set(JSON.parse(row.letters || "[]"));
  for (const ch of collectedLetters) if (allowedLetters.includes(ch)) oldLetters.add(ch);

  const hasFullWord = allowedLetters.every(ch => oldLetters.has(ch));
  const bonus = hasFullWord && !row.word_bonus_claimed ? 50 : 0;

  // Score is cumulative across runs for the week; each completed run adds its run score.
  const total = row.score + runScore + bonus;
  db.prepare(`
    UPDATE weekly_scores
    SET score=?, best_run=MAX(best_run, ?), leaves=leaves+?, letters=?,
        word_bonus_claimed=CASE WHEN ? THEN 1 ELSE word_bonus_claimed END,
        updated_at=CURRENT_TIMESTAMP
    WHERE player_key=? AND week_id=?
  `).run(total, runScore, leaves, JSON.stringify([...oldLetters]), hasFullWord ? 1 : 0, p.playerKey, weekId);

  const rank = db.prepare(`
    SELECT 1 + COUNT(*) AS rank
    FROM weekly_scores
    WHERE week_id=? AND score > ?
  `).get(weekId, total).rank;

  res.json({ progress: getProgress(p.playerKey, weekId), rank, bonusAwarded: bonus });
});

app.get("/api/leaderboard", (req, res) => {
  const weekId = currentWeekId();
  const rows = db.prepare(`
    SELECT p.username, p.display_name, s.score, s.best_run, s.leaves
    FROM weekly_scores s
    JOIN players p ON p.player_key=s.player_key
    WHERE s.week_id=?
    ORDER BY s.score DESC, s.best_run DESC, s.updated_at ASC
    LIMIT 50
  `).all(weekId);
  res.json({ weekId, leaderboard: rows.map((r,i)=>({rank:i+1,...r})) });
});

app.get("/health", (_, res) => res.json({ ok: true, weekId: currentWeekId() }));

app.listen(PORT, () => {
  console.log(`Kibbutznik Runner running on http://localhost:${PORT}`);
  if (!BOT_TOKEN) console.log("BOT_TOKEN missing: Telegram auth disabled; demo mode may still work.");
});