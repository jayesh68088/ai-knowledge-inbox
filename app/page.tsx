"use client";

import { FormEvent, useEffect, useState } from "react";

type Item = {
  id: number;
  sourceType: "note" | "url";
  title: string;
  sourceUrl: string | null;
  rawContent: string;
  createdAt: string;
  chunkCount: number;
};

type Citation = {
  itemId: number;
  chunkId: number;
  title: string;
  sourceType: "note" | "url";
  sourceUrl: string | null;
  snippet: string;
  score: number;
};

type QueryResult = { answer: string; citations: Citation[]; mode: string };
type ApiErrorBody = { error?: { message?: string } };

function SourceIcon({ type }: { type: "note" | "url" }) {
  return <span className="source-icon" aria-hidden="true">{type === "url" ? "URL" : "TXT"}</span>;
}

export default function Home() {
  const [items, setItems] = useState<Item[]>([]);
  const [sourceType, setSourceType] = useState<"note" | "url">("note");
  const [content, setContent] = useState("");
  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<QueryResult | null>(null);
  const [loadingItems, setLoadingItems] = useState(true);
  const [ingesting, setIngesting] = useState(false);
  const [querying, setQuerying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/items")
      .then(async (response) => {
        const data = await response.json() as { items: Item[] } & ApiErrorBody;
        if (!response.ok) throw new Error(data.error?.message ?? "Could not load items");
        if (active) setItems(data.items);
      })
      .catch((error: unknown) => { if (active) setNotice(error instanceof Error ? error.message : "Could not load items"); })
      .finally(() => { if (active) setLoadingItems(false); });
    return () => { active = false; };
  }, []);

  async function ingest(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    setIngesting(true);
    try {
      const response = await fetch("/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sourceType === "note"
          ? { sourceType, title: title.trim() || undefined, content: content.trim() }
          : { sourceType, url: content.trim() }),
      });
      const data = await response.json() as { item: Item } & ApiErrorBody;
      if (!response.ok) throw new Error(data.error?.message ?? "Could not save item");
      setItems((current) => [data.item, ...current]);
      setContent("");
      setTitle("");
      setNotice(`Saved and indexed ${data.item.chunkCount} chunk${data.item.chunkCount === 1 ? "" : "s"}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save item");
    } finally {
      setIngesting(false);
    }
  }

  async function ask(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    setQuerying(true);
    setResult(null);
    try {
      const response = await fetch("/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: question.trim(), topK: 4 }),
      });
      const data = await response.json() as QueryResult & ApiErrorBody;
      if (!response.ok) throw new Error(data.error?.message ?? "Could not answer question");
      setResult(data);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not answer question");
    } finally {
      setQuerying(false);
    }
  }

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="#top" aria-label="AI Knowledge Inbox home">
          <span className="brand-mark">k</span><span>knowledge inbox</span>
        </a>
        <span className="status-pill"><i /> Local-first RAG</span>
      </header>

      <div className="app-shell" id="top">
        <aside className="library-panel" aria-label="Saved knowledge">
          <div className="panel-heading">
            <div><p className="eyebrow">Your library</p><h2>Saved knowledge</h2></div>
            <span className="count">{items.length}</span>
          </div>

          <div className="item-list">
            {loadingItems && <p className="empty-copy">Opening your inbox...</p>}
            {!loadingItems && items.length === 0 && (
              <div className="empty-state"><span>*</span><p>Your saved notes and links will collect here.</p></div>
            )}
            {items.map((item) => (
              <article className="item-card" key={item.id}>
                <SourceIcon type={item.sourceType} />
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.rawContent.slice(0, 105)}{item.rawContent.length > 105 ? "..." : ""}</p>
                  <small>{new Date(item.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })} - {item.chunkCount} chunks</small>
                </div>
              </article>
            ))}
          </div>
        </aside>

        <section className="workspace">
          <div className="hero-copy">
            <p className="eyebrow">Think with what you save</p>
            <h1>Your scattered ideas,<br /><em>finally in conversation.</em></h1>
            <p>Drop in a note or an article. Ask a question. Get a grounded answer with the receipts attached.</p>
          </div>

          <section className="composer-card" aria-labelledby="save-heading">
            <div className="card-title-row"><span className="step">01</span><div><h2 id="save-heading">Add to your knowledge</h2><p>We will chunk and index it automatically.</p></div></div>
            <div className="tabs" role="tablist" aria-label="Source type">
              <button type="button" role="tab" aria-selected={sourceType === "note"} onClick={() => { setSourceType("note"); setContent(""); }}>Note</button>
              <button type="button" role="tab" aria-selected={sourceType === "url"} onClick={() => { setSourceType("url"); setContent(""); }}>URL</button>
            </div>
            <form onSubmit={ingest}>
              {sourceType === "note" && <input aria-label="Note title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional title" maxLength={120} />}
              {sourceType === "note" ? (
                <textarea aria-label="Note content" value={content} onChange={(e) => setContent(e.target.value)} placeholder="Paste a thought, meeting takeaway, or anything worth remembering..." required minLength={3} maxLength={50000} />
              ) : (
                <input type="url" aria-label="Page URL" value={content} onChange={(e) => setContent(e.target.value)} placeholder="https://example.com/article" required />
              )}
              <div className="form-footer"><span>{sourceType === "note" ? `${content.length.toLocaleString()} / 50,000` : "Fetched securely on the server"}</span><button className="primary-button" disabled={ingesting || !content.trim()}>{ingesting ? "Indexing..." : "Save & index"} <b>-&gt;</b></button></div>
            </form>
          </section>

          <section className="ask-card" aria-labelledby="ask-heading">
            <div className="card-title-row"><span className="step dark">02</span><div><h2 id="ask-heading">Ask your knowledge</h2><p>Answers stay grounded in your saved sources.</p></div></div>
            <form className="ask-form" onSubmit={ask}>
              <input aria-label="Question" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What connects these ideas?" required minLength={3} maxLength={1000} />
              <button aria-label="Ask question" disabled={querying || !question.trim()}>{querying ? "..." : "Ask"}</button>
            </form>

            {!result && !querying && <p className="ask-hint">Try asking for a summary, comparison, key decision, or recurring theme.</p>}
            {querying && <div className="thinking"><i /><i /><i /><span>Finding the most relevant passages...</span></div>}
            {result && (
              <div className="answer" aria-live="polite">
                <div className="answer-label"><span>*</span> Answer <small>{result.mode === "openai" ? "AI generated" : "Local extractive mode"}</small></div>
                <p>{result.answer}</p>
                <h3>Sources</h3>
                <div className="citations">
                  {result.citations.map((citation, index) => (
                    <article key={citation.chunkId}>
                      <span className="citation-number">{index + 1}</span>
                      <div><strong>{citation.title}</strong><p>{citation.snippet}</p><small>{Math.round(citation.score * 100)}% relevance</small></div>
                    </article>
                  ))}
                </div>
              </div>
            )}
          </section>

          {notice && <div className="notice" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice(null)}>x</button></div>}
        </section>
      </div>
    </main>
  );
}
