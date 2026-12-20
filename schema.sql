-- AI Front Desk schema (server also creates these on startup).
-- RLS enabled with no policies: Supabase public API has no access, only the server.
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, username TEXT UNIQUE, pass_hash TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT, expires TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS conversations(id TEXT PRIMARY KEY, channel TEXT, guest_name TEXT, phone TEXT, lang TEXT, status TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, conversation_id TEXT, role TEXT, text TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS leads(id TEXT PRIMARY KEY, name TEXT, phone TEXT, checkin TEXT, checkout TEXT, guests INT, room_type TEXT, amount NUMERIC, status TEXT, source TEXT, upsells JSONB DEFAULT '[]', created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS knowledge(topic TEXT PRIMARY KEY, answer_en TEXT);
CREATE TABLE IF NOT EXISTS activity(id TEXT PRIMARY KEY, text TEXT, created_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity ENABLE ROW LEVEL SECURITY;
