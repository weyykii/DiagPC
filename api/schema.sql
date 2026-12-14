-- diagPC — schéma de la base D1
-- Appliqué par : npx wrangler d1 execute diagpc --remote --file=schema.sql

-- Compteurs publics (rapports publiés, téléchargements)
CREATE TABLE IF NOT EXISTS counters (
  key   TEXT PRIMARY KEY,
  value INTEGER NOT NULL DEFAULT 0
);

-- Limitation de débit des dépôts, par adresse IP et par heure
CREATE TABLE IF NOT EXISTS rate (
  key  TEXT PRIMARY KEY,   -- "<ip>:<heure>"
  hits INTEGER NOT NULL DEFAULT 0,
  hour INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS rate_hour ON rate (hour);

-- Métadonnées publiques des rapports publiés : alimente le fil « derniers
-- diagnostics » du site. Aucune donnée identifiante (déjà expurgée côté app).
CREATE TABLE IF NOT EXISTS reports_meta (
  id         TEXT PRIMARY KEY,
  model      TEXT,
  cpu        TEXT,
  ram        TEXT,
  kind       TEXT,
  value_now  INTEGER,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS reports_meta_created ON reports_meta (created_at);

INSERT OR IGNORE INTO counters (key, value) VALUES ('reports', 0);
INSERT OR IGNORE INTO counters (key, value) VALUES ('downloads', 0);
