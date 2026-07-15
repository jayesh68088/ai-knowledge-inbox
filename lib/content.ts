import { ApiError } from "./http";

export async function fetchPage(urlText: string) {
  let url: URL;
  try { url = new URL(urlText); } catch { throw new ApiError(422, "INVALID_URL", "Enter a valid absolute URL."); }
  if (!["http:", "https:"].includes(url.protocol)) throw new ApiError(422, "INVALID_URL", "Only HTTP and HTTPS URLs are supported.");
  if (["localhost", "127.0.0.1", "0.0.0.0", "::1"].includes(url.hostname) || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname)) {
    throw new ApiError(422, "UNSAFE_URL", "Private network URLs cannot be fetched.");
  }
  const response = await fetch(url, { redirect: "follow", headers: { "User-Agent": "KnowledgeInbox/1.0" }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new ApiError(422, "FETCH_FAILED", `The page returned HTTP ${response.status}.`);
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html") && !contentType.includes("text/plain")) throw new ApiError(415, "UNSUPPORTED_CONTENT", "The URL must return HTML or plain text.");
  const html = (await response.text()).slice(0, 1_000_000);
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, " ").trim() || url.hostname;
  const content = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#39;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, " ").trim();
  if (content.length < 40) throw new ApiError(422, "EMPTY_PAGE", "No readable text was found on that page.");
  return { title: title.slice(0, 120), content, url: url.toString() };
}
