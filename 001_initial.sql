CREATE TABLE IF NOT EXISTS prospects (
 id BIGSERIAL PRIMARY KEY,
 platform TEXT NOT NULL CHECK (platform IN ('instagram','facebook','other')),
 handle TEXT, display_name TEXT NOT NULL, profile_url TEXT, niche TEXT, location TEXT,
 source TEXT NOT NULL DEFAULT 'manual',
 relevance_score SMALLINT NOT NULL DEFAULT 0 CHECK (relevance_score BETWEEN 0 AND 100),
 status TEXT NOT NULL DEFAULT 'pending_review'
   CHECK (status IN ('pending_review','qualified','not_relevant','contacted','converted','do_not_contact')),
 notes TEXT, dedupe_key TEXT NOT NULL UNIQUE, is_demo BOOLEAN NOT NULL DEFAULT FALSE,
 discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_prospects_status ON prospects(status);
CREATE INDEX IF NOT EXISTS idx_prospects_platform ON prospects(platform);
CREATE TABLE IF NOT EXISTS discovery_runs (
 id BIGSERIAL PRIMARY KEY, run_key TEXT NOT NULL UNIQUE,
 started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), finished_at TIMESTAMPTZ,
 status TEXT NOT NULL CHECK (status IN ('running','success','partial','failed','dry_run')),
 discovered_count INTEGER NOT NULL DEFAULT 0, inserted_count INTEGER NOT NULL DEFAULT 0,
 duplicate_count INTEGER NOT NULL DEFAULT 0, message TEXT
);
