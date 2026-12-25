import { Pool } from "pg";
let pool: Pool;
export const schema = [
  "CREATE TABLE IF NOT EXISTS studio_users(id text primary key,email text unique not null,name text not null,role text not null,pass text,invite text,deadline timestamptz,active boolean default true)",
  "CREATE TABLE IF NOT EXISTS studio_sessions(token text primary key,person text references studio_users(id),expires timestamptz)",
  "CREATE TABLE IF NOT EXISTS studio_rate(bucket text primary key,count int,until_time timestamptz)",
  "CREATE TABLE IF NOT EXISTS studio_board(id int primary key,version int default 0,content jsonb)",
  "CREATE TABLE IF NOT EXISTS studio_files(id text primary key,person text references studio_users(id),path text unique,name text,folder text,bytes int,ready boolean default false)",
  "CREATE TABLE IF NOT EXISTS studio_events(id bigserial primary key,person text,message text,created timestamptz default now())",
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
    for (const ddl of schema) await pool.query(ddl);
  })().catch((e) => {
    init = undefined;
    throw e;
  }));
  return pool.query(sql, args);
};
