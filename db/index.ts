import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export async function getDb() {
  // Kept lazy so the built Worker can be validated in Node while the binding
  // still resolves from the Cloudflare runtime when a request is handled.
  const { env } = await import("cloudflare:workers") as { env: { DB?: D1Database } };
  if (!env.DB) {
    throw new Error(
      "Cloudflare D1 binding `DB` is unavailable. Set the `d1` field in .openai/hosting.json to `DB` or let your control plane inject the real binding values before using the database."
    );
  }

  // Migrations remain the deployment source of truth. These idempotent
  // statements also make a fresh local preview immediately usable.
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      source_type TEXT NOT NULL,
      title TEXT NOT NULL,
      source_url TEXT,
      raw_content TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      item_id INTEGER NOT NULL,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      embedding TEXT NOT NULL,
      token_estimate INTEGER NOT NULL,
      FOREIGN KEY (item_id) REFERENCES items(id) ON UPDATE no action ON DELETE cascade
    )`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS chunks_item_id_idx ON chunks(item_id)"),
  ]);

  return drizzle(env.DB, { schema });
}
