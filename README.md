# AI Knowledge Inbox

A small production-style knowledge app: save notes or URLs, retrieve semantically relevant chunks, and generate an answer with source citations.

## What it does

- Saves plain-text notes or server-fetched URLs.
- Stores raw content, source metadata, timestamps, and indexed chunks.
- Splits content into overlapping chunks and embeds each chunk.
- Retrieves the most relevant chunks for a question with cosine similarity.
- Answers from the retrieved context and returns source snippets as citations.

## Run locally

Prerequisites:

- Node.js 22.13 or newer
- npm
- Optional: `OPENAI_API_KEY` for OpenAI embeddings and generated answers

Install dependencies:

```powershell
npm install
```

Generate database migration files if needed:

```powershell
npm run db:generate
```

Start the development server:

```powershell
npm run dev
```

Open the app at:

```text
http://127.0.0.1:5173/
```

To enable OpenAI-powered embeddings and generated answers:

```powershell
$env:OPENAI_API_KEY="your_api_key_here"
npm run dev
```

The app also works without an AI key using deterministic 384-dimensional feature-hashed embeddings and extractive answers. Optional model overrides are `OPENAI_EMBEDDING_MODEL` and `OPENAI_CHAT_MODEL`.

If PowerShell blocks the npm shim on Windows, use `npm.cmd`:

```powershell
npm.cmd install
npm.cmd run dev
```

## API

- `POST /ingest` - `{ sourceType: "note", title?, content }` or `{ sourceType: "url", url }`
- `GET /items` - newest-first saved items with chunk counts
- `POST /query` - `{ question, topK? }`, returning `answer`, ranked `citations`, and execution `mode`

Errors use `{ error: { code, message }, requestId }` and sensible 4xx/5xx statuses. Logs are structured JSON and carry the same request ID.

## Design decisions

The app is intentionally single-user and has no auth. That keeps the implementation focused on the interview requirements: ingestion, indexing, retrieval, answer generation, API boundaries, and frontend state.

Content is split on paragraph boundaries toward 180 words with a 35-word overlap. That is large enough to retain an idea, small enough to retrieve precisely, and easy to explain.

Embeddings are stored as JSON beside each chunk in D1/SQLite. Query vectors are compared with cosine similarity, and the top chunks become grounded context for the answer.

D1 keeps this exercise deployable and operationally small. The local embedding fallback makes setup and tests deterministic; configured OpenAI models improve semantic recall and answer synthesis.

URL ingestion is deliberately basic. It supports HTTP/HTTPS, rejects obvious private network hosts, fetches content server-side, and strips simple HTML tags. A production system would need stronger article extraction and deeper SSRF protections.

## Tradeoffs and production changes

The current query path scans every vector in application memory. That is fine for a minimal project, but it will slow down as stored content grows.

At higher volume, I would:

- Move ingestion to a queue.
- Use a managed vector index with metadata filters.
- Batch and retry embedding calls.
- Add robust article extraction and SSRF/DNS protections.
- Deduplicate by content hash.
- Paginate saved items.
- Cache repeated queries.
- Track model, token, latency, and error metrics.
- Add authentication and tenant IDs before supporting multiple users.

## Verification

Run these checks before submitting:

```powershell
npx tsc --noEmit
npm run lint
npm test
npm run build
```

I also recommend a quick manual smoke test:

1. Start the app with `npm run dev`.
2. Add a plain-text note.
3. Confirm it appears in the saved item list.
4. Ask a question related to the note.
5. Confirm the answer includes source snippets.

## Structure

`app/*/route.ts` owns HTTP contracts, `lib/content.ts` owns URL extraction, `lib/rag.ts` owns chunking and AI helpers, and `db/schema.ts` owns persistence. The React UI is isolated in `app/page.tsx`.
