import { Database } from "bun:sqlite";
import { initDB } from "./db.ts";
import * as handlers from "./routes/recipes.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function createServer(db: Database, port: number): ReturnType<typeof Bun.serve> {
  return Bun.serve({
    port,
    async fetch(req) {
      const url = new URL(req.url);
      const { pathname } = url;

      // CORS preflight
      if (req.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      // API routes
      if (pathname === "/api/recipes/generate" && req.method === "POST") {
        const res = await handlers.generate(req, db);
        addCorsHeaders(res);
        return res;
      }

      if (pathname === "/api/recipes" && req.method === "GET") {
        const res = handlers.list(req, db);
        addCorsHeaders(res);
        return res;
      }

      const idMatch = pathname.match(/^\/api\/recipes\/(\d+)$/);
      if (idMatch) {
        const idParam = idMatch[1];

        if (req.method === "GET") {
          const res = handlers.get(req, db, idParam);
          addCorsHeaders(res);
          return res;
        }

        if (req.method === "DELETE") {
          const res = handlers.del(req, db, idParam);
          addCorsHeaders(res);
          return res;
        }
      }

      // Static files
      if (!pathname.startsWith("/api/")) {
        const filePath = pathname === "/" ? "/index.html" : pathname;
        const publicPath = `${import.meta.dir}/../public${filePath}`;

        const file = Bun.file(publicPath);
        if (await file.exists()) {
          return new Response(file, { headers: CORS_HEADERS });
        }

        // SPA fallback
        const indexFile = Bun.file(`${import.meta.dir}/../public/index.html`);
        return new Response(indexFile, { headers: CORS_HEADERS });
      }

      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json", ...CORS_HEADERS },
      });
    },
  });
}

function addCorsHeaders(res: Response): void {
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    res.headers.set(key, value);
  }
}

// Entry point when executed directly (not during tests/imports)
if (import.meta.main) {
  const db = initDB(process.env.DB_PATH ?? "./recipes.db");
  const port = Number(process.env.PORT ?? 3000);
  createServer(db, port);
  console.log(`Server running at http://localhost:${port}`);
}