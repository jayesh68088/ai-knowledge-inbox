import { ApiError } from "./http";

const MAX_RESPONSE_BYTES = 1_000_000;
const MAX_REDIRECTS = 5;

function normalizedHostname(url: URL) {
  return url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
}

function isPrivateIPv4(hostname: string) {
  const parts = hostname.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a === 169 && b === 254 ||
    a === 172 && b >= 16 && b <= 31 ||
    a === 192 && b === 168 ||
    a === 100 && b >= 64 && b <= 127
  );
}

function isUnsafeHostname(url: URL) {
  const hostname = normalizedHostname(url);
  if (!hostname) return true;
  if (hostname === "localhost" || hostname.endsWith(".localhost")) return true;
  if (isPrivateIPv4(hostname)) return true;
  if (hostname === "::" || hostname === "::1") return true;
  if (hostname.startsWith("fc") || hostname.startsWith("fd") || hostname.startsWith("fe80:")) return true;
  return false;
}

function parsePublicHttpUrl(urlText: string) {
  let url: URL;
  try { url = new URL(urlText); } catch { throw new ApiError(422, "INVALID_URL", "Enter a valid absolute URL."); }
  if (!["http:", "https:"].includes(url.protocol)) throw new ApiError(422, "INVALID_URL", "Only HTTP and HTTPS URLs are supported.");
  if (isUnsafeHostname(url)) throw new ApiError(422, "UNSAFE_URL", "Private network URLs cannot be fetched.");
  return url;
}

export async function fetchPage(urlText: string) {
  let url = parsePublicHttpUrl(urlText);
  let response: Response | null = null;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    response = await fetch(url, { redirect: "manual", headers: { "User-Agent": "KnowledgeInbox/1.0" }, signal: AbortSignal.timeout(10000) });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const location = response.headers.get("location");
    if (!location) throw new ApiError(422, "FETCH_FAILED", "The page redirected without a location.");
    url = parsePublicHttpUrl(new URL(location, url).toString());
    response = null;
  }
  if (!response) throw new ApiError(422, "TOO_MANY_REDIRECTS", "The page redirected too many times.");
  parsePublicHttpUrl(response.url || url.toString());
  if (!response.ok) throw new ApiError(422, "FETCH_FAILED", `The page returned HTTP ${response.status}.`);
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html") && !contentType.includes("text/plain")) throw new ApiError(415, "UNSUPPORTED_CONTENT", "The URL must return HTML or plain text.");
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (contentLength > MAX_RESPONSE_BYTES) throw new ApiError(413, "CONTENT_TOO_LARGE", "Fetched content is limited to 1 MB.");
  const html = (await response.text()).slice(0, MAX_RESPONSE_BYTES);
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, " ").trim() || url.hostname;
  const content = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#39;/gi, "'").replace(/&quot;/gi, '"').replace(/\s+/g, " ").trim();
  if (content.length < 40) throw new ApiError(422, "EMPTY_PAGE", "No readable text was found on that page.");
  return { title: title.slice(0, 120), content, url: url.toString() };
}
