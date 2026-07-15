const DIMENSIONS = 384;

export function chunkText(input: string, targetWords = 180, overlapWords = 35): string[] {
  const paragraphs = input.replace(/\r/g, "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let words: string[] = [];
  const flush = () => {
    if (!words.length) return;
    chunks.push(words.join(" "));
    words = words.slice(-overlapWords);
  };
  for (const paragraph of paragraphs) {
    const incoming = paragraph.split(/\s+/);
    if (words.length && words.length + incoming.length > targetWords) flush();
    while (incoming.length > targetWords) {
      words.push(...incoming.splice(0, targetWords - words.length));
      flush();
    }
    words.push(...incoming);
  }
  if (words.length && (!chunks.length || words.join(" ") !== chunks.at(-1))) chunks.push(words.join(" "));
  return chunks.filter((chunk) => chunk.split(/\s+/).length >= 3);
}

function tokens(text: string) { return text.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []; }

export function localEmbedding(text: string): number[] {
  const vector = Array<number>(DIMENSIONS).fill(0);
  for (const token of tokens(text)) {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i++) hash = Math.imul(hash ^ token.charCodeAt(i), 16777619);
    vector[Math.abs(hash) % DIMENSIONS] += (hash & 1) ? 1 : -1;
  }
  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => value / magnitude);
}

export async function embed(texts: string[]): Promise<number[][]> {
  const openaiAuth = process.env.OPENAI_API_KEY;
  if (!openaiAuth) return texts.map(localEmbedding);
  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST", headers: { Authorization: `Bearer ${openaiAuth}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: process.env.OPENAI_EMBEDDING_MODEL ?? "text-embedding-3-small", input: texts }),
  });
  if (!response.ok) throw new Error(`Embedding provider returned ${response.status}`);
  const data = await response.json() as { data: { embedding: number[]; index: number }[] };
  return data.data.sort((a, b) => a.index - b.index).map((row) => row.embedding);
}

export function cosine(a: number[], b: number[]) {
  if (a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; normA += a[i] ** 2; normB += b[i] ** 2; }
  return dot / ((Math.sqrt(normA) * Math.sqrt(normB)) || 1);
}

export async function answerQuestion(question: string, context: { index: number; title: string; content: string }[]) {
  const openaiAuth = process.env.OPENAI_API_KEY;
  if (!openaiAuth) {
    const sentences = context.flatMap((c) => c.content.split(/(?<=[.!?])\s+/).map((sentence) => ({ sentence, overlap: tokens(sentence).filter((t) => new Set(tokens(question)).has(t)).length })));
    const best = sentences.sort((a, b) => b.overlap - a.overlap).slice(0, 3).map((row) => row.sentence.trim()).filter(Boolean);
    return { answer: best.length ? best.join(" ") : "I found related material, but there is not enough direct evidence to answer confidently.", mode: "local" };
  }
  const passages = context.map((c) => `[${c.index}] ${c.title}\n${c.content}`).join("\n\n");
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST", headers: { Authorization: `Bearer ${openaiAuth}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_CHAT_MODEL ?? "gpt-4.1-mini",
      input: `You answer only from the supplied passages. If evidence is insufficient, say so. Cite factual claims inline like [1]. Be concise.\n\nPASSAGES\n${passages}\n\nQUESTION\n${question}`,
      max_output_tokens: 500,
    }),
  });
  if (!response.ok) throw new Error(`Answer provider returned ${response.status}`);
  const data = await response.json() as { output_text?: string; output?: { content?: { type: string; text?: string }[] }[] };
  const answer = data.output_text ?? data.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text;
  return { answer: answer || "No answer was generated.", mode: "openai" };
}
