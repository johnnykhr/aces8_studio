import { Pool } from "pg";
let pool: Pool;
export const schema = [
  "CREATE TABLE IF NOT EXISTS studio_preview_state(run text PRIMARY KEY,state text NOT NULL,rev int NOT NULL,note text)",
  "CREATE TABLE IF NOT EXISTS studio_references(person text,fileid text,url text NOT NULL,created timestamptz DEFAULT now(),PRIMARY KEY(person,fileid))",
  "CREATE TABLE IF NOT EXISTS studio_previews(run text PRIMARY KEY,context jsonb NOT NULL,copy jsonb)",
  "CREATE TABLE IF NOT EXISTS creative_rules(id int primary key,version int default 0,settings jsonb)",
  "INSERT INTO creative_rules(id) VALUES(1) ON CONFLICT DO NOTHING",
  "CREATE TABLE IF NOT EXISTS creative_jobs(id text primary key,day text,slot int,brief jsonb,rev int default 0,state text,issue text default '',postid bigint,run text,unique(day,slot))",
  "IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='creative_jobs'::regclass AND attname='created_at' AND NOT attisdropped) THEN ALTER TABLE creative_jobs ADD COLUMN IF NOT EXISTS created_at timestamptz; ALTER TABLE creative_jobs ALTER COLUMN created_at SET DEFAULT now(); END IF",
  "UPDATE creative_jobs SET state='Draft',rev=rev+1 WHERE state='Reserve'",
  "CREATE TABLE IF NOT EXISTS creative_runs(id text primary key,job text,day text,model text,cost int,status text,prediction text,started timestamptz default now())",
  "CREATE TABLE IF NOT EXISTS creative_test_runs(run text primary key, person text not null)",
  "CREATE TABLE IF NOT EXISTS studio_users(id text primary key,email text unique not null,name text not null,role text not null,pass text,invite text,deadline timestamptz,active boolean default true)",
  "CREATE TABLE IF NOT EXISTS studio_push_keys(id int primary key,public text not null,secret text not null)",
  "CREATE TABLE IF NOT EXISTS studio_push(endpoint text primary key,person text references studio_users(id),subscription jsonb not null,session_hash text not null)",
  "CREATE TABLE IF NOT EXISTS studio_sessions(token text primary key,person text references studio_users(id),expires timestamptz)",
  "CREATE TABLE IF NOT EXISTS studio_rate(bucket text primary key,count int,until_time timestamptz)",
  "CREATE TABLE IF NOT EXISTS studio_board(id int primary key,version int default 0,content jsonb)",
  "CREATE TABLE IF NOT EXISTS studio_folders(path text primary key)",
  "CREATE TABLE IF NOT EXISTS studio_files(id text primary key,person text references studio_users(id),path text unique,name text,folder text,bytes int,ready boolean default false)",
  "CREATE TABLE IF NOT EXISTS studio_events(id bigserial primary key,person text,message text,created timestamptz default now())",
  "IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='studio_events'::regclass AND attname='deleted_at' AND NOT attisdropped) THEN ALTER TABLE studio_events ADD COLUMN IF NOT EXISTS deleted_at timestamptz; END IF",
  `INSERT INTO studio_board(id,content) VALUES(1,'{"posts":[],"tasks":[]}') ON CONFLICT DO NOTHING`,
];
export type Query = (sql: string, params?: any[]) => Promise<{ rows: any[] }>;
let init: Promise<void> | undefined;
export const query: Query = async (sql, args) => {
  if (!process.env.DATABASE_URL) throw Error("Database unavailable");
  pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
  });
  await (init ??= (async () => {
    // One atomic round trip on a cold instance. Only static schema SQL belongs here.
    await pool.query(
      "DO $setup$ BEGIN " + schema.join(";\n") + "; END; $setup$",
    );
  })().catch((e) => {
    init = undefined;
    throw e;
  }));
  return pool.query(sql, args);
};
export async function transaction<T>(fn: (db: Query) => Promise<T>) {
  await query("SELECT 1");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const data = await fn((sql, args) => c.query(sql, args));
    await c.query("COMMIT");
    return data;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
