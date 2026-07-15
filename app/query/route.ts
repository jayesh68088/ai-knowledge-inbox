import { eq } from "drizzle-orm";
import { getDb } from "../../db";
import { chunks, items } from "../../db/schema";
import { ApiError, errorResponse, readJson, requestId } from "../../lib/http";
import { answerQuestion, cosine, embed } from "../../lib/rag";

type Payload = { question?: string; topK?: number };

export async function POST(request: Request) {
  const id = requestId();
  try {
    const body = await readJson<Payload | null>(request);
    if (!body || typeof body !== "object") throw new ApiError(400, "INVALID_JSON", "Request body must be a JSON object.");
    if (body.question !== undefined && typeof body.question !== "string") throw new ApiError(422, "INVALID_QUESTION", "question must be a string.");
    if (body.topK !== undefined && (typeof body.topK !== "number" || !Number.isFinite(body.topK))) throw new ApiError(422, "INVALID_TOP_K", "topK must be a number.");
    const question = body.question?.trim() ?? "";
    if (question.length < 3) throw new ApiError(422, "QUESTION_TOO_SHORT", "question must contain at least 3 characters.");
    if (question.length > 1000) throw new ApiError(413, "QUESTION_TOO_LARGE", "question is limited to 1,000 characters.");
    const topK = Math.min(8, Math.max(1, Math.round(body.topK ?? 4)));
    const db = await getDb();
    const rows = await db.select({ chunkId: chunks.id, content: chunks.content, embedding: chunks.embedding, itemId: items.id, title: items.title, sourceType: items.sourceType, sourceUrl: items.sourceUrl })
      .from(chunks).innerJoin(items, eq(chunks.itemId, items.id));
    if (!rows.length) throw new ApiError(409, "EMPTY_LIBRARY", "Save at least one note or URL before asking a question.");
    const [questionVector] = await embed([question]);
    const ranked = rows.map((row) => ({ ...row, score: cosine(questionVector, JSON.parse(row.embedding) as number[]) })).sort((a, b) => b.score - a.score).slice(0, topK);
    const generated = await answerQuestion(question, ranked.map((row, index) => ({ index: index + 1, title: row.title, content: row.content })));
    const citations = ranked.map((row) => ({ itemId: row.itemId, chunkId: row.chunkId, title: row.title, sourceType: row.sourceType, sourceUrl: row.sourceUrl, snippet: row.content.slice(0, 240) + (row.content.length > 240 ? "..." : ""), score: Math.max(0, row.score) }));
    console.info(JSON.stringify({ level: "info", event: "query.completed", requestId: id, topK, mode: generated.mode, candidates: rows.length }));
    return Response.json({ answer: generated.answer, citations, mode: generated.mode, requestId: id });
  } catch (error) { return errorResponse(error, id); }
}
