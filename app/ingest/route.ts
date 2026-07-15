import { getDb } from "../../db";
import { chunks, items } from "../../db/schema";
import { fetchPage } from "../../lib/content";
import { ApiError, errorResponse, readJson, requestId } from "../../lib/http";
import { chunkText, embed } from "../../lib/rag";

type Payload = { sourceType?: "note" | "url"; title?: string; content?: string; url?: string };

export async function POST(request: Request) {
  const id = requestId();
  try {
    const body = await readJson<Payload | null>(request);
    if (!body || typeof body !== "object") throw new ApiError(400, "INVALID_JSON", "Request body must be a JSON object.");
    if (!body.sourceType || !["note", "url"].includes(body.sourceType)) throw new ApiError(422, "INVALID_SOURCE_TYPE", "sourceType must be 'note' or 'url'.");
    if (body.title !== undefined && typeof body.title !== "string") throw new ApiError(422, "INVALID_TITLE", "title must be a string.");
    if (body.content !== undefined && typeof body.content !== "string") throw new ApiError(422, "INVALID_CONTENT", "content must be a string.");
    if (body.url !== undefined && typeof body.url !== "string") throw new ApiError(422, "INVALID_URL", "url must be a string.");
    let title = body.title?.trim() || "Untitled note";
    let content = body.content?.trim() || "";
    let sourceUrl: string | null = null;
    if (body.sourceType === "url") {
      if (!body.url?.trim()) throw new ApiError(422, "URL_REQUIRED", "url is required for URL ingestion.");
      const page = await fetchPage(body.url.trim());
      ({ title, content, url: sourceUrl } = page);
    } else if (content.length < 3) throw new ApiError(422, "CONTENT_TOO_SHORT", "content must contain at least 3 characters.");
    if (content.length > 50_000) throw new ApiError(413, "CONTENT_TOO_LARGE", "Content is limited to 50,000 characters.");

    const pieces = chunkText(content);
    if (!pieces.length) throw new ApiError(422, "NO_INDEXABLE_CONTENT", "No indexable content was found.");
    const vectors = await embed(pieces);
    const db = await getDb();
    const createdAt = new Date().toISOString();
    const [item] = await db.insert(items).values({ sourceType: body.sourceType, title: title.slice(0, 120), sourceUrl, rawContent: content, createdAt }).returning();
    await db.insert(chunks).values(pieces.map((piece, index) => ({ itemId: item.id, chunkIndex: index, content: piece, embedding: JSON.stringify(vectors[index]), tokenEstimate: Math.ceil(piece.length / 4) })));
    console.info(JSON.stringify({ level: "info", event: "ingest.completed", requestId: id, itemId: item.id, sourceType: body.sourceType, chunks: pieces.length }));
    return Response.json({ item: { ...item, chunkCount: pieces.length }, requestId: id }, { status: 201 });
  } catch (error) { return errorResponse(error, id); }
}
