export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export function errorResponse(error: unknown, requestId: string) {
  const known = error instanceof ApiError;
  const status = known ? error.status : 500;
  const code = known ? error.code : "INTERNAL_ERROR";
  const message = known ? error.message : "An unexpected error occurred.";
  console.error(JSON.stringify({ level: "error", requestId, code, message: error instanceof Error ? error.message : String(error) }));
  return Response.json({ error: { code, message }, requestId }, { status });
}

export function requestId() { return crypto.randomUUID(); }

export async function readJson<T>(request: Request): Promise<T> {
  try { return await request.json() as T; }
  catch { throw new ApiError(400, "INVALID_JSON", "Request body must be valid JSON."); }
}
