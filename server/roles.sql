-- Run once by a superuser: psql -v owner_password=... -v web_password=...
-- music_owner owns everything (tracker, imports, migrations); the site signs in
-- as music_web_app, which can only do what music_web_reader is granted.
CREATE ROLE music_owner LOGIN PASSWORD :'owner_password';
CREATE ROLE music_web_reader NOLOGIN;
CREATE ROLE music_web_app LOGIN PASSWORD :'web_password' IN ROLE music_web_reader;
-- Named by older migrations; nothing signs in with them.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
GRANT CREATE ON DATABASE muzik TO music_owner;
ALTER SCHEMA public OWNER TO music_owner;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
