import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const items = sqliteTable("items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sourceType: text("source_type", { enum: ["note", "url"] }).notNull(),
  title: text("title").notNull(),
  sourceUrl: text("source_url"),
  rawContent: text("raw_content").notNull(),
  createdAt: text("created_at").notNull(),
});

export const chunks = sqliteTable("chunks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  itemId: integer("item_id").notNull().references(() => items.id, { onDelete: "cascade" }),
  chunkIndex: integer("chunk_index").notNull(),
  content: text("content").notNull(),
  embedding: text("embedding").notNull(),
  tokenEstimate: integer("token_estimate").notNull(),
});
