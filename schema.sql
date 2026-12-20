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
-- v2 modules: notifications, Guest Link, Review Rescue, Ops Board, groups,
-- beach orders, parking, lost & found, broadcasts, unified inbox
ALTER TABLE activity ADD COLUMN IF NOT EXISTS kind TEXT DEFAULT 'info';
ALTER TABLE activity ADD COLUMN IF NOT EXISTS ref_id TEXT;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT false;
CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY, type TEXT, title TEXT, body TEXT, channel TEXT, status TEXT, detail TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS guest_sessions(id TEXT PRIMARY KEY, token TEXT UNIQUE, lead_id TEXT, checkin_data JSONB DEFAULT '{}', upsells JSONB DEFAULT '[]', total NUMERIC DEFAULT 0, status TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS reviews(id TEXT PRIMARY KEY, lead_id TEXT, guest_name TEXT, room TEXT, rating INT, comment TEXT, status TEXT, reply_draft TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS ops_tickets(id TEXT PRIMARY KEY, room TEXT, type TEXT, priority TEXT, status TEXT, assignee TEXT, photo_url TEXT, description TEXT, source TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS rooms_board(id TEXT PRIMARY KEY, room TEXT UNIQUE, room_type TEXT, status TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS group_inquiries(id TEXT PRIMARY KEY, name TEXT, phone TEXT, email TEXT, event_type TEXT, checkin TEXT, checkout TEXT, rooms_count INT, guests INT, estimate NUMERIC, status TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS beach_orders(id TEXT PRIMARY KEY, guest_name TEXT, location TEXT, items JSONB DEFAULT '[]', total NUMERIC, status TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS parking_passes(id TEXT PRIMARY KEY, guest_name TEXT, phone TEXT, date TEXT, plate TEXT, vehicle_type TEXT, nights INT, price NUMERIC, code TEXT, status TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS lost_found(id TEXT PRIMARY KEY, guest_name TEXT, contact TEXT, item TEXT, description TEXT, location TEXT, status TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS broadcasts(id TEXT PRIMARY KEY, title TEXT, body TEXT, channel TEXT, recipients INT, status TEXT, created_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE guest_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE ops_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms_board ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE beach_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE parking_passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE lost_found ENABLE ROW LEVEL SECURITY;
ALTER TABLE broadcasts ENABLE ROW LEVEL SECURITY;
