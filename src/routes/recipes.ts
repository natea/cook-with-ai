import type { Database } from "bun:sqlite";
import { generateRecipe } from "../openrouter.ts";
import { saveRecipe, listRecipes, getRecipe, deleteRecipe } from "../db.ts";
import { checkRateLimit } from "../ratelimit.ts";

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
};

function getIP(req: Request): string {
  return req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip") ?? "unknown";
}

export async function generate(req: Request, db: Database): Promise<Response> {
  let body: { query?: unknown };
  try {
    body = await req.json() as { query?: unknown };
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), { status: 400, headers: JSON_HEADERS });
  }

  const query = body.query;

  if (typeof query !== "string" || query.trim() === "") {
    return new Response(JSON.stringify({ error: "query is required" }), { status: 400, headers: JSON_HEADERS });
  }

  if (query.length > 500) {
    return new Response(JSON.stringify({ error: "query too long" }), { status: 400, headers: JSON_HEADERS });
  }

  const ip = getIP(req);
  if (!checkRateLimit(ip)) {
    return new Response(JSON.stringify({ error: "rate limit exceeded" }), { status: 429, headers: JSON_HEADERS });
  }

  let recipe;
  try {
    recipe = await generateRecipe(query);
  } catch {
    return new Response(JSON.stringify({ error: "AI generation failed, please try again" }), { status: 502, headers: JSON_HEADERS });
  }

  const saved = saveRecipe(db, query, recipe);

  return new Response(
    JSON.stringify({ id: saved.id, ...recipe }),
    { status: 201, headers: JSON_HEADERS }
  );
}

export function list(_req: Request, db: Database): Response {
  const summaries = listRecipes(db);
  return new Response(JSON.stringify(summaries), { status: 200, headers: JSON_HEADERS });
}

export function get(_req: Request, db: Database, idParam: string): Response {
  const id = parseInt(idParam, 10);
  if (isNaN(id)) {
    return new Response(JSON.stringify({ error: "Invalid id" }), { status: 400, headers: JSON_HEADERS });
  }

  const saved = getRecipe(db, id);
  if (!saved) {
    return new Response(JSON.stringify({ error: "Not found" }), { status: 404, headers: JSON_HEADERS });
  }

  return new Response(
    JSON.stringify({
      id: saved.id,
      query: saved.query,
      createdAt: saved.createdAt,
      ...saved.recipe,
    }),
    { status: 200, headers: JSON_HEADERS }
  );
}

export function del(_req: Request, db: Database, idParam: string): Response {
  const id = parseInt(idParam, 10);
  if (isNaN(id)) {
    return new Response(JSON.stringify({ error: "Invalid id" }), { status: 400, headers: JSON_HEADERS });
  }

  const deleted = deleteRecipe(db, id);
  if (!deleted) {
    return new Response(JSON.stringify({ error: "Not found" }), { status: 404, headers: JSON_HEADERS });
  }

  return new Response(null, { status: 204 });
}