import { mkdir } from "node:fs/promises"
import { dirname } from "node:path"
import { randomUUID } from "node:crypto"
import * as sqlite from "node:sqlite"

const SqliteDatabase = sqlite.Database ?? sqlite.DatabaseSync
const COLUMNS = `product_key, appid, package_id, product_type, name, name_folded,
  header_image, steam_url, currency, price_initial_cents, price_final_cents,
  discount_percent, review_percent, review_count, metacritic_score, metacritic_checked_at, release_year,
  platforms, genres, tags, steam_tag_weights, tag_source, categories, is_free, first_seen_at, last_verified_at`

export async function openCatalogDatabase(path) {
  await mkdir(dirname(path), { recursive: true })
  const db = new SqliteDatabase(path, { timeout: 5000 })
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS catalog (
      product_key TEXT PRIMARY KEY,
      appid INTEGER,
      package_id INTEGER,
      product_type TEXT NOT NULL,
      name TEXT NOT NULL,
      name_folded TEXT NOT NULL,
      header_image TEXT,
      steam_url TEXT NOT NULL,
      currency TEXT,
      price_initial_cents INTEGER,
      price_final_cents INTEGER,
      discount_percent INTEGER NOT NULL,
      review_percent INTEGER,
      review_count INTEGER,
      metacritic_score INTEGER,
      metacritic_checked_at INTEGER,
      release_year INTEGER,
      platforms TEXT NOT NULL,
      genres TEXT NOT NULL,
      tags TEXT NOT NULL,
      steam_tag_weights TEXT NOT NULL,
      tag_source TEXT,
      categories TEXT NOT NULL,
      is_free INTEGER NOT NULL DEFAULT 0,
      first_seen_at INTEGER NOT NULL,
      last_verified_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS catalog_staging (
      product_key TEXT PRIMARY KEY, appid INTEGER, package_id INTEGER, product_type TEXT NOT NULL,
      name TEXT NOT NULL, name_folded TEXT NOT NULL, header_image TEXT, steam_url TEXT NOT NULL,
      currency TEXT, price_initial_cents INTEGER, price_final_cents INTEGER, discount_percent INTEGER NOT NULL,
      review_percent INTEGER, review_count INTEGER, metacritic_score INTEGER, metacritic_checked_at INTEGER, release_year INTEGER,
      platforms TEXT NOT NULL, genres TEXT NOT NULL, tags TEXT NOT NULL, steam_tag_weights TEXT NOT NULL,
      tag_source TEXT, categories TEXT NOT NULL, is_free INTEGER NOT NULL DEFAULT 0,
      first_seen_at INTEGER NOT NULL, last_verified_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS catalog_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS import_lock (
      id INTEGER PRIMARY KEY CHECK (id=1), token TEXT NOT NULL, started_at INTEGER NOT NULL, heartbeat_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS catalog_type_discount ON catalog(product_type, discount_percent DESC);
    CREATE INDEX IF NOT EXISTS catalog_price ON catalog(price_final_cents);
    CREATE INDEX IF NOT EXISTS catalog_reviews ON catalog(review_percent, review_count);
    CREATE INDEX IF NOT EXISTS catalog_year ON catalog(release_year);
    CREATE INDEX IF NOT EXISTS catalog_appid ON catalog(appid);
    CREATE INDEX IF NOT EXISTS staging_type_discount ON catalog_staging(product_type, discount_percent DESC);
  `)
  // Existing Synology databases predate the enrichment cache. Keep this additive
  // so opening the current catalog does not require a rebuild or data reset.
  for (const table of ["catalog", "catalog_staging"]) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all()
    if (!columns.some((column) => column.name === "metacritic_checked_at")) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN metacritic_checked_at INTEGER`)
    }
  }
  return db
}

export function createCatalogStore(db) {
  const insertStaging = db.prepare(`INSERT INTO catalog_staging (${COLUMNS}) VALUES (
    @product_key, @appid, @package_id, @product_type, @name, @name_folded,
    @header_image, @steam_url, @currency, @price_initial_cents, @price_final_cents,
    @discount_percent, @review_percent, @review_count, @metacritic_score, @metacritic_checked_at, @release_year,
    @platforms, @genres, @tags, @steam_tag_weights, @tag_source, @categories, @is_free, @first_seen_at, @last_verified_at
  ) ON CONFLICT(product_key) DO UPDATE SET
    appid=excluded.appid, package_id=excluded.package_id, product_type=excluded.product_type,
    name=excluded.name, name_folded=excluded.name_folded, header_image=excluded.header_image,
    steam_url=excluded.steam_url, currency=excluded.currency,
    price_initial_cents=excluded.price_initial_cents, price_final_cents=excluded.price_final_cents,
    discount_percent=excluded.discount_percent, review_percent=excluded.review_percent,
    review_count=excluded.review_count, metacritic_score=excluded.metacritic_score,
    metacritic_checked_at=excluded.metacritic_checked_at,
    release_year=excluded.release_year, platforms=excluded.platforms, genres=excluded.genres,
    tags=excluded.tags, steam_tag_weights=excluded.steam_tag_weights,
    tag_source=excluded.tag_source, categories=excluded.categories, is_free=excluded.is_free,
    first_seen_at=excluded.first_seen_at, last_verified_at=excluded.last_verified_at`)
  const setMeta = db.prepare("INSERT INTO catalog_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
  const getMeta = db.prepare("SELECT value FROM catalog_meta WHERE key=?")
  const acquireLock = db.prepare(`INSERT INTO import_lock(id,token,started_at,heartbeat_at) VALUES(1,?,?,?)
    ON CONFLICT(id) DO UPDATE SET token=excluded.token,started_at=excluded.started_at,heartbeat_at=excluded.heartbeat_at
    WHERE import_lock.heartbeat_at < ?`)
  const heartbeatLock = db.prepare("UPDATE import_lock SET heartbeat_at=? WHERE id=1 AND token=?")
  const releaseLock = db.prepare("DELETE FROM import_lock WHERE id=1 AND token=?")

  function encodeRow(row) {
    return {
      product_key: row.productKey,
      appid: row.appid ?? null,
      package_id: row.packageId ?? null,
      product_type: row.productType ?? row.appType ?? "unknown",
      name: row.name,
      name_folded: normalizeSearch(row.name),
      header_image: row.headerImage ?? null,
      steam_url: row.steamUrl,
      currency: row.currency ?? null,
      price_initial_cents: row.priceInitialCents ?? row.priceInitial ?? null,
      price_final_cents: row.priceFinalCents ?? row.priceFinal ?? null,
      discount_percent: row.discountPercent ?? 0,
      review_percent: row.reviewPercent ?? null,
      review_count: row.reviewCount ?? null,
      metacritic_score: row.metacriticScore ?? null,
      metacritic_checked_at: row.metacriticCheckedAt ?? null,
      release_year: row.releaseYear ?? null,
      platforms: JSON.stringify(row.platforms ?? []),
      genres: JSON.stringify(row.genres ?? []),
      tags: JSON.stringify(row.tags ?? []),
      steam_tag_weights: JSON.stringify(row.steamTagWeights ?? []),
      tag_source: row.steamTagWeights?.length ? "steam-store-browse" : null,
      categories: JSON.stringify(row.categories ?? []),
      is_free: row.isFree ? 1 : 0,
      first_seen_at: row.firstSeenAt ?? row.lastVerifiedAt ?? Date.now(),
      last_verified_at: row.lastVerifiedAt ?? Date.now(),
    }
  }

  function insertPage(rows) {
    db.exec("BEGIN IMMEDIATE")
    try {
      for (const item of rows) insertStaging.run(encodeRow(item))
      db.exec("COMMIT")
    } catch (error) {
      db.exec("ROLLBACK")
      throw error
    }
  }

  function publish({ completedAt, stats, requests, durationMs }) {
    db.exec("BEGIN IMMEDIATE")
    try {
      db.exec(`UPDATE catalog_staging SET first_seen_at=(SELECT first_seen_at FROM catalog WHERE catalog.product_key=catalog_staging.product_key)
          WHERE EXISTS (SELECT 1 FROM catalog WHERE catalog.product_key=catalog_staging.product_key);
        UPDATE catalog_staging SET
          metacritic_score=COALESCE((SELECT metacritic_score FROM catalog WHERE catalog.product_key=catalog_staging.product_key), metacritic_score),
          metacritic_checked_at=(SELECT metacritic_checked_at FROM catalog WHERE catalog.product_key=catalog_staging.product_key)
          WHERE EXISTS (SELECT 1 FROM catalog WHERE catalog.product_key=catalog_staging.product_key);
        DELETE FROM catalog;
        INSERT INTO catalog (${COLUMNS}) SELECT s.product_key,s.appid,s.package_id,s.product_type,s.name,s.name_folded,
          s.header_image,s.steam_url,s.currency,s.price_initial_cents,s.price_final_cents,s.discount_percent,
          s.review_percent,s.review_count,s.metacritic_score,s.metacritic_checked_at,s.release_year,s.platforms,s.genres,s.tags,
          s.steam_tag_weights,s.tag_source,s.categories,s.is_free,s.first_seen_at,s.last_verified_at
          FROM catalog_staging s;
        DELETE FROM catalog_staging;`)
      setMeta.run("lastSuccessAt", String(completedAt))
      setMeta.run("lastAttemptAt", String(completedAt))
      setMeta.run("state", "complete")
      setMeta.run("stale", "false")
      setMeta.run("error", "")
      setMeta.run("stats", JSON.stringify(stats))
      setMeta.run("apiRequests", String(requests))
      setMeta.run("durationMs", String(durationMs))
      db.exec("COMMIT")
      compact()
    } catch (error) {
      db.exec("ROLLBACK")
      throw error
    }
  }

  function failImport(error, attemptedAt, requests, durationMs) {
    db.exec("DELETE FROM catalog_staging")
    setMeta.run("lastAttemptAt", String(attemptedAt))
    setMeta.run("state", "stale")
    setMeta.run("stale", "true")
    setMeta.run("error", safeError(error))
    setMeta.run("apiRequests", String(requests))
    setMeta.run("durationMs", String(durationMs))
    compact()
  }

  function compact() {
    try {
      db.exec("PRAGMA wal_checkpoint(TRUNCATE); VACUUM")
    } catch {
      // Compaction is optional; it must never change whether a catalog was published.
    }
  }

  function lockIsHeld(now = Date.now(), leaseMs = 10 * 60 * 1000) {
    return Boolean(db.prepare("SELECT 1 FROM import_lock WHERE id=1 AND heartbeat_at >= ?").get(now - leaseMs))
  }

  function readMeta(key, fallback = null) {
    const row = getMeta.get(key)
    return row ? row.value : fallback
  }

  function status(now = Date.now(), ttlMs = 24 * 60 * 60 * 1000) {
    const lastSuccessAt = Number(readMeta("lastSuccessAt", 0)) || null
    const stats = JSON.parse(readMeta("stats", "{}"))
    const counts = db.prepare(`SELECT COUNT(*) AS products,
      SUM(product_type='game') AS games, SUM(product_type='dlc') AS dlc,
      SUM(product_type='hardware') AS hardware,
      SUM(product_type IN ('package','bundle')) AS packages,
      SUM(product_type='unknown') AS unknown FROM catalog`).get()
    const coverage = db.prepare(`SELECT COUNT(*) AS games,
      SUM(json_array_length(tags)>0) AS taggedGames,
      SUM(json_array_length(genres)>0) AS genreGames,
      SUM(json_array_length(tags)>0 OR json_array_length(genres)>0) AS matchMetadataGames,
      SUM(review_percent IS NOT NULL) AS reviewedGames,
      SUM(metacritic_score IS NOT NULL) AS metacriticGames
      FROM catalog WHERE product_type='game'`).get()
    const expired = !lastSuccessAt || now - lastSuccessAt >= ttlMs
    return {
      state: readMeta("state", "empty"),
      stale: readMeta("stale", expired ? "true" : "false") === "true" || expired,
      lastSuccessAt,
      lastAttemptAt: Number(readMeta("lastAttemptAt", 0)) || null,
      error: readMeta("error", "") || null,
      stats,
      sampleStats: JSON.parse(readMeta("sampleStats", "{}")),
      sampleError: readMeta("sampleError", "") || null,
      steamItems: stats.steamItems ?? 0,
      totalAvailable: stats.totalAvailable ?? null,
      pages: stats.pages ?? 0,
      apiRequests: Number(readMeta("apiRequests", 0)),
      durationMs: Number(readMeta("durationMs", 0)),
      coverage: Object.fromEntries(Object.entries(coverage).map(([key, value]) => [key, Number(value ?? 0)])),
      ...counts,
    }
  }

  function metacriticCandidates(now = Date.now(), recheckAfterMs = 30 * 24 * 60 * 60 * 1000, limit = 24) {
    return db.prepare(`SELECT appid FROM catalog
      WHERE product_type='game' AND appid IS NOT NULL AND discount_percent > 0
        AND COALESCE(review_count, 0) >= 1000
        AND (metacritic_checked_at IS NULL OR metacritic_checked_at <= ?)
      ORDER BY COALESCE(review_count, 0) DESC LIMIT ?`)
      .all(now - recheckAfterMs, limit).map((row) => row.appid)
  }

  function storeMetacriticScore(appid, score, checkedAt) {
    if (score !== null && (!Number.isInteger(score) || score < 0 || score > 100)) {
      throw new Error("Invalid Metacritic score")
    }
    return db.prepare(`UPDATE catalog SET metacritic_score=?, metacritic_checked_at=?
      WHERE appid=? AND product_type='game'`).run(score, checkedAt, appid).changes > 0
  }

  function queryCatalog(options) {
    const { where, params, orderBy, limit, offset = 0 } = options
    const total = db.prepare(`SELECT COUNT(*) AS count FROM catalog WHERE ${where}`).get(...params).count
    const rows = limit === null || limit === undefined
      ? db.prepare(`SELECT ${COLUMNS} FROM catalog WHERE ${where} ORDER BY ${orderBy}`)
        .all(...params).map(decodeRow)
      : db.prepare(`SELECT ${COLUMNS} FROM catalog WHERE ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
        .all(...params, limit, offset).map(decodeRow)
    return { total, rows }
  }

  return {
    insertPage, publish, failImport, status, queryCatalog, metacriticCandidates, storeMetacriticScore,
    clearStaging: () => db.exec("DELETE FROM catalog_staging"),
    acquireImportLock(token, now = Date.now(), leaseMs = 10 * 60 * 1000) {
      return acquireLock.run(token, now, now, now - leaseMs).changes === 1
    },
    heartbeatImportLock(token, now = Date.now()) { heartbeatLock.run(now, token) },
    releaseImportLock(token) { releaseLock.run(token) },
    lockIsHeld,
    stagingUnknowns(limit = 20) {
      return db.prepare("SELECT appid,name,steam_url FROM catalog_staging WHERE product_type='unknown' LIMIT ?")
        .all(limit).map((row) => ({ appid: row.appid, name: row.name, steamUrl: row.steam_url }))
    },
    close() { db.close() },
    getMeta: readMeta,
    setMeta: (key, value) => setMeta.run(key, String(value)),
  }
}

export function decodeRow(row) {
  const { platforms, genres, tags, steam_tag_weights, categories, is_free, name_folded, ...game } = row
  return {
    ...game,
    headerImage: game.header_image,
    steamUrl: game.steam_url,
    currency: game.currency,
    priceInitial: game.price_initial_cents,
    priceFinal: game.price_final_cents,
    discountPercent: game.discount_percent,
    reviewPercent: game.review_percent,
    reviewCount: game.review_count,
    metacriticScore: game.metacritic_score,
    metacriticCheckedAt: game.metacritic_checked_at,
    releaseYear: game.release_year,
    platforms: JSON.parse(platforms),
    genres: JSON.parse(genres),
    tags: JSON.parse(tags),
    steamTagWeights: JSON.parse(steam_tag_weights),
    tagSource: game.tag_source,
    categories: JSON.parse(categories),
    appType: game.product_type,
    isFree: Boolean(is_free),
    lastVerifiedAt: game.last_verified_at,
    firstSeenAt: game.first_seen_at,
    discountFirstObservedAt: game.first_seen_at,
  }
}

export function normalizeSearch(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
}

function safeError(error) {
  const message = error instanceof Error ? error.message : "Unknown error"
  return message.replace(/[\r\n\t]/g, " ").slice(0, 240)
}
