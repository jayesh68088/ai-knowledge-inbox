import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "../../db";
import { chunks, items } from "../../db/schema";
import { errorResponse, requestId } from "../../lib/http";

export async function GET() {
  const id = requestId();
  try {
    const db = await getDb();
    const rows = await db.select({ id: items.id, sourceType: items.sourceType, title: items.title, sourceUrl: items.sourceUrl, rawContent: items.rawContent, createdAt: items.createdAt, chunkCount: sql<number>`count(${chunks.id})` })
      .from(items).leftJoin(chunks, eq(items.id, chunks.itemId)).groupBy(items.id).orderBy(desc(items.createdAt)).limit(100);
    return Response.json({ items: rows, requestId: id });
  } catch (error) { return errorResponse(error, id); }
}
