# AI Knowledge Inbox

A minimal production-style full-stack app for saving short notes or URLs, indexing the saved content, and asking grounded questions over that personal knowledge base.

The app demonstrates the core pieces of a small RAG system without adding auth or heavy infrastructure:

1. Save a plain-text note or URL.
2. Fetch URL content server-side.
3. Store raw content and metadata.
4. Chunk and embed the content.
5. Retrieve the most relevant chunks for a question.
6. Generate or extract an answer with source citations.

## Features

- Text-note ingestion.
- Server-side URL fetching and text extraction.
- Saved-items list with source type, timestamp, preview text, and chunk count.
- Intentional paragraph-aware chunking with overlap.
- OpenAI embeddings and answers when `OPENAI_API_KEY` is configured.
- Local deterministic embedding and extractive answer fallback when no OpenAI key is present.
- SQLite/D1 persistence through Drizzle ORM.
- JSON API with validation, request IDs, structured logs, and clear error responses.
- Responsive React UI with loading, empty, success, and error states.

## Architecture and stack

- Frontend: React 19, Next.js app router, TypeScript, CSS.
- Backend: Next.js route handlers running through Vinext on a Cloudflare Worker-style runtime.
- Database: Cloudflare D1 locally backed by SQLite, accessed with Drizzle ORM.
- AI/RAG: OpenAI embeddings and Responses API when configured; local deterministic fallback otherwise.
- Build/runtime tooling: Vite, Vinext, Wrangler/Miniflare-style local bindings.

Important files:

- `app/page.tsx` - React UI.
- `app/ingest/route.ts` - `POST /ingest`.
- `app/items/route.ts` - `GET /items`.
- `app/query/route.ts` - `POST /query`.
- `lib/content.ts` - URL fetching and extraction.
- `lib/rag.ts` - chunking, embeddings, cosine similarity, answer generation.
- `db/schema.ts` - persisted items and chunks.
- `drizzle/` - generated database migration files.

## Prerequisites

- Node.js 22.13 or newer.
- npm.
- Optional: an OpenAI API key for OpenAI-powered embeddings and generated answers.

The app can run without an OpenAI key. In that mode it uses deterministic 384-dimensional feature-hashed embeddings and local extractive answers, which keeps setup and tests deterministic.

## Windows CMD setup

Run these commands from a fresh clone in Windows Command Prompt:

```cmd
git clone https://github.com/jayesh68088/ai-knowledge-inbox.git
cd ai-knowledge-inbox
npm install
npm run db:generate
npm run dev
```

Open:

```text
http://127.0.0.1:5173/
```

Optional OpenAI setup in Windows CMD:

```cmd
copy .env.example .env.local
notepad .env.local
npm run dev
```

Set `OPENAI_API_KEY` in `.env.local`, or set it only for the current CMD session:

```cmd
set OPENAI_API_KEY=your_key
npm run dev
```

Optional model overrides:

```cmd
set OPENAI_EMBEDDING_MODEL=text-embedding-3-small
set OPENAI_CHAT_MODEL=gpt-4.1-mini
```

## macOS, Linux, or WSL setup

```bash
git clone https://github.com/jayesh68088/ai-knowledge-inbox.git
cd ai-knowledge-inbox
npm install
npm run db:generate
npm run dev
```

Optional OpenAI setup:

```bash
cp .env.example .env.local
# edit .env.local and set OPENAI_API_KEY
npm run dev
```

## Database setup

The database schema is defined in `db/schema.ts`, and the generated migration is committed in `drizzle/`.

Run this after installing dependencies:

```cmd
npm run db:generate
```

Local preview uses the D1 binding named `DB` from `.openai/hosting.json`. `db/index.ts` also creates the required tables idempotently when the binding is first used, so a fresh local preview can start without a separate manual database file.

## Running frontend and backend

The frontend and backend run together through one dev server:

```cmd
npm run dev
```

Routes:

- UI: `http://127.0.0.1:5173/`
- API: same origin under `/ingest`, `/items`, and `/query`

## API examples

### `POST /ingest` with a note

Request:

```json
{
  "sourceType": "note",
  "title": "RAG notes",
  "content": "Retrieval augmented generation combines search over saved documents with an answer model."
}
```

Response:

```json
{
  "item": {
    "id": 1,
    "sourceType": "note",
    "title": "RAG notes",
    "sourceUrl": null,
    "rawContent": "Retrieval augmented generation combines search over saved documents with an answer model.",
    "createdAt": "2026-07-15T18:00:00.000Z",
    "chunkCount": 1
  },
  "requestId": "..."
}
```

### `POST /ingest` with a URL

Request:

```json
{
  "sourceType": "url",
  "url": "https://example.com/"
}
```

### `GET /items`

Response:

```json
{
  "items": [
    {
      "id": 1,
      "sourceType": "note",
      "title": "RAG notes",
      "sourceUrl": null,
      "rawContent": "...",
      "createdAt": "2026-07-15T18:00:00.000Z",
      "chunkCount": 1
    }
  ],
  "requestId": "..."
}
```

### `POST /query`

Request:

```json
{
  "question": "What does RAG combine?",
  "topK": 4
}
```

Response:

```json
{
  "answer": "Retrieval augmented generation combines search over saved documents with an answer model.",
  "citations": [
    {
      "itemId": 1,
      "chunkId": 1,
      "title": "RAG notes",
      "sourceType": "note",
      "sourceUrl": null,
      "snippet": "Retrieval augmented generation combines search over saved documents with an answer model.",
      "score": 0.42
    }
  ],
  "mode": "local",
  "requestId": "..."
}
```

Error responses use this shape:

```json
{
  "error": {
    "code": "QUESTION_TOO_SHORT",
    "message": "question must contain at least 3 characters."
  },
  "requestId": "..."
}
```

## RAG design decisions

Chunking splits content on paragraph boundaries toward 180 words with a 35-word overlap. This keeps each chunk large enough to preserve an idea while staying small enough for precise retrieval.

Embeddings are stored as JSON arrays in the `chunks` table beside each chunk. This is intentionally simple and transparent for a small assessment project. Query vectors are compared against stored vectors with cosine similarity, and the top results are passed as grounded context.

D1/SQLite keeps the app easy to run locally and deploy in a lightweight environment. For a small single-user project, scanning vectors in application memory is acceptable and easy to reason about.

## Current limitations

- No authentication or multi-user isolation.
- URL extraction is simple HTML/plain-text cleanup, not a full article parser.
- Vector search scans every stored chunk in application memory.
- Embeddings are stored as JSON instead of a specialized vector index.
- Ingestion runs during the request instead of in a background queue.
- Local fallback answers are extractive, not generative.
- The optional OpenAI path requires outbound network access and a valid API key.

## What breaks at scale

As content volume grows, full-table vector scans will become slow and memory-heavy. URL ingestion can also become unreliable if pages are large, slow, blocked, or require JavaScript rendering. OpenAI calls need retry, backoff, batching, cost tracking, and rate-limit handling.

## Production improvements

- Add auth, user IDs, and tenant-aware database filters.
- Move ingestion and embedding to a queue.
- Use a managed vector index with metadata filters.
- Batch embeddings and add retry/backoff for model calls.
- Add stronger article extraction.
- Add deeper SSRF protections, including DNS/IP resolution checks.
- Deduplicate by content hash.
- Paginate saved items.
- Cache repeated queries.
- Track model, token, latency, and error metrics.
- Add integration tests for ingestion/query behavior.

## Security notes

URL ingestion only accepts HTTP/HTTPS, rejects obvious private/local hosts, validates redirect targets, limits redirects, enforces a timeout, rejects unsupported content types, and limits fetched content size. A production-grade service should still add DNS resolution checks before fetching remote URLs.

## Testing and verification

Run all checks:

```cmd
npm run verify
```

Or run them individually:

```cmd
npm run typecheck
npm run lint
npm test
npm run build
npm run db:generate
```

Manual smoke test:

1. Start the app with `npm run dev`.
2. Add a plain-text note.
3. Confirm it appears in the saved item list.
4. Add `https://example.com/` as a URL.
5. Ask a related question.
6. Confirm the answer includes source snippets.

## Demo and screenshots

No deployed demo link or screenshots are included in this repository. The app is intended to be run locally with the commands above.
