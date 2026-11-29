function initDb(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS organizer (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      pin_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS session (
      id TEXT PRIMARY KEY,
      organizer_id TEXT NOT NULL,
      title TEXT NOT NULL,
      food TEXT NOT NULL,
      address TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      status TEXT NOT NULL,
      total_portions INTEGER NOT NULL,
      qr_quota INTEGER NOT NULL,
      walkin_quota INTEGER NOT NULL,
      qr_claimed INTEGER NOT NULL DEFAULT 0,
      qr_redeemed INTEGER NOT NULL DEFAULT 0,
      walkin_served INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ticket (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      payload TEXT,
      redeemed INTEGER NOT NULL DEFAULT 0,
      redeemed_at INTEGER,
      expires_at INTEGER NOT NULL,
      created_at INTEGER DEFAULT (strftime('%s','now')*1000)
    );
    CREATE TABLE IF NOT EXISTS session_device (
      session_id TEXT NOT NULL,
      device_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (session_id, device_hash)
    );
    CREATE TABLE IF NOT EXISTS claim_rate (
      rate_key TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL
    );
  `);
}
export { initDb }
