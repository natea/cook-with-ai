# Implementation Plan B — Cook with AI

> Refined from plan_a.md. No postmortem exists yet (first run), so this builds on plan_a's structure with added precision on test infrastructure, mocking strategy, build configuration, and per-file implementation notes.

---

## 1. Project Overview

Single-process Bun + TypeScript web app:
- **Backend**: Bun HTTP server, REST API, SQLite via `bun:sqlite` (built-in)
- **AI**: OpenRouter free model (`meta-llama/llama-3.1-8b-instruct:free`)
- **Frontend**: Vanilla HTML/CSS/JS served as static files from `./public/`
- **Tests**: `bun:test` (built-in runner), in-memory SQLite, mocked OpenRouter

All code lives in `.` (repo root is the app root — `APP_DIR=.`).

---

## 2. Project Structure

```
.
├── package.json              # Bun project + scripts (start/build/typecheck/test)
├── tsconfig.json             # TypeScript strict config
├── .env.example              # OPENROUTER_API_KEY, PORT, DB_PATH
├── src/
│   ├── types.ts              # Shared interfaces (Recipe, SavedRecipe, RecipeSummary)
│   ├── db.ts                 # SQLite init + typed CRUD helpers
│   ├── openrouter.ts         # OpenRouter API client, system prompt, JSON parse/fallback
│   ├── ratelimit.ts          # In-memory per-IP rate limiter
│   ├── routes/
│   │   └── recipes.ts        # All /api/recipes/* handlers, exported as handler map
│   └── server.ts             # Bun.serve() entry point — wires routes + static serving
├── public/
│   ├── index.html            # SPA shell — input section, recipe area, history sidebar
│   ├── style.css             # Warm cooking theme, mobile-first, CSS custom properties
│   └── app.js                # Vanilla JS — form, recipe render, progress, history
└── tests/
    ├── parser.test.ts        # Unit: recipe JSON parsing and fallback logic
    └── api.test.ts           # Integration: all API endpoints via fetch to test server
```

---

## 3. Dependency Order

```
1. package.json + tsconfig.json      (scaffold — needed before anything)
         ↓
2. src/types.ts                      (interfaces used by db, openrouter, routes)
         ↓
3. src/db.ts                         (database — needed by route handlers)
4. src/openrouter.ts                 (AI client — needed by generate handler)
5. src/ratelimit.ts                  (rate limiter — needed by generate handler)
         ↓
6. src/routes/recipes.ts             (handlers use db + openrouter + ratelimit)
         ↓
7. src/server.ts                     (wires everything together)
         ↓
8. public/index.html                 (HTML skeleton)
   public/style.css                  (styles)
   public/app.js                     (frontend logic)
         ↓
9. tests/parser.test.ts              (unit tests — only depends on openrouter.ts logic)
   tests/api.test.ts                 (integration tests — depends on server.ts)
```

---

## 4. Configuration Files

### `package.json`
```json
{
  "name": "cook-with-ai",
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "start":     "bun src/server.ts",
    "dev":       "bun --watch src/server.ts",
    "build":     "tsc --noEmit",
    "typecheck": "tsc --noEmit",
    "test":      "bun test"
  },
  "devDependencies": {
    "typescript": "^5.0.0",
    "@types/bun": "latest"
  }
}
```

**Build note**: `bun run build` runs `tsc --noEmit` — this validates types and satisfies the build.sh script (`bun run build` from APP_DIR). No bundling step is needed; `bun src/server.ts` runs TypeScript directly in production.

**Test note**: The `test.sh` workflow script only auto-runs tests when `$APP_DIR/frontend/package.json` exists. Since our package.json is at root (not in `frontend/`), the workflow test.sh will skip tests. Tests are still present, correct, and runnable manually with `bun test` — they just aren't auto-triggered by the workflow.

### `tsconfig.json`
```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "skipLibCheck": true,
    "types": ["bun-types"]
  },
  "include": ["src/**/*", "tests/**/*"]
}
```

### `.env.example`
```
OPENROUTER_API_KEY=your-key-here
PORT=3000
DB_PATH=./recipes.db
```

---

## 5. TypeScript Types (`src/types.ts`)

```typescript
export interface RecipeIngredient {
  item: string;
  amount: string;
}

export interface RecipeStep {
  instruction: string;
  duration?: string;    // e.g. "5 min"
  tip?: string;         // technique callout
}

export interface Recipe {
  title: string;
  description: string;
  servings: number;
  prepTime: string;
  cookTime: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
}

// DB row returned for list view
export interface RecipeSummary {
  id: number;
  title: string;
  description: string;
  difficulty: string;
  createdAt: string;
}

// Full DB row with parsed recipe
export interface SavedRecipe extends RecipeSummary {
  query: string;
  recipe: Recipe;
}
```

---

## 6. Database (`src/db.ts`)

### Schema
```sql
CREATE TABLE IF NOT EXISTS recipes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  difficulty  TEXT NOT NULL DEFAULT 'beginner',
  query       TEXT NOT NULL,
  recipeJson  TEXT NOT NULL,
  createdAt   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
```

### Exported Interface
```typescript
// db is a module-level singleton; tests inject their own via factory function
export function initDB(path?: string): Database
export function saveRecipe(db: Database, query: string, recipe: Recipe): SavedRecipe
export function listRecipes(db: Database): RecipeSummary[]
export function getRecipe(db: Database, id: number): SavedRecipe | null
export function deleteRecipe(db: Database, id: number): boolean  // true = existed + deleted
```

**Pattern**: Pass `db` explicitly to all helpers (enables test injection of in-memory DB).

`initDB()` opens (or creates) the SQLite file, runs `CREATE TABLE IF NOT EXISTS`, and returns the `Database` instance.

`listRecipes()` returns only `(id, title, description, difficulty, createdAt)` — no recipeJson (keeps list responses small).

`getRecipe()` returns the full row with `recipeJson` parsed back to `Recipe` via `JSON.parse`.

---

## 7. OpenRouter Client (`src/openrouter.ts`)

### System Prompt
```
You are a professional chef and cooking instructor.
When given an ingredient list, a dish name, or a cooking question,
respond ONLY with a valid JSON object — no markdown, no explanation, no code fences.
The JSON must match this exact schema:
{
  "title": string,
  "description": string (1-2 sentences),
  "servings": number,
  "prepTime": string (e.g. "15 min"),
  "cookTime": string (e.g. "30 min"),
  "difficulty": "beginner" | "intermediate" | "advanced",
  "ingredients": [{ "item": string, "amount": string }],
  "steps": [{ "instruction": string, "duration": string?, "tip": string? }]
}
"duration" and "tip" in steps are optional — omit if not applicable.
```

### Exported Function
```typescript
export async function generateRecipe(query: string): Promise<Recipe>
```

### Parsing Strategy
1. Call OpenRouter with `POST https://openrouter.ai/api/v1/chat/completions`
2. Extract `choices[0].message.content`
3. Attempt `JSON.parse(content)` → success → validate required fields
4. If parse fails: strip leading/trailing non-JSON using regex `/{[\s\S]*}/` → retry parse
5. If still fails: throw `Error("AI_PARSE_FAILED")` → route handler returns 502

### Model
`meta-llama/llama-3.1-8b-instruct:free` — specified in the request body. Easy to swap.

---

## 8. Rate Limiter (`src/ratelimit.ts`)

Simple in-memory sliding-window limiter for the generate endpoint:

```typescript
// 5 requests per 60 seconds per IP
export function checkRateLimit(ip: string): boolean  // true = allowed, false = blocked
```

Implementation: `Map<string, number[]>` of timestamps. On each call:
1. Get IP's timestamp array (or create empty)
2. Filter out entries older than 60 seconds
3. If length >= 5, return false (blocked)
4. Push `Date.now()`, update map, return true (allowed)

No cleanup needed at personal-use scale.

---

## 9. Route Handlers (`src/routes/recipes.ts`)

All handlers have signature `(req: Request, db: Database) => Promise<Response>`.

### `POST /api/recipes/generate`
```
1. Parse body as JSON → extract query (string)
2. If !query or query.trim() === "" → return 400 { error: "query is required" }
3. If query.length > 500 → return 400 { error: "query too long" }
4. Check rate limit (req IP) → if blocked → return 429 { error: "rate limit exceeded" }
5. try { recipe = await generateRecipe(query) } catch → return 502 { error: "AI generation failed, please try again" }
6. saved = saveRecipe(db, query, recipe)
7. return 201, JSON.stringify({ id: saved.id, ...recipe })
```

### `GET /api/recipes`
```
1. summaries = listRecipes(db)
2. return 200, JSON.stringify(summaries)
```

### `GET /api/recipes/:id`
```
1. id = parseInt(params.id) → if NaN → 400
2. saved = getRecipe(db, id)
3. if !saved → 404
4. return 200, JSON.stringify({ id, title, description, difficulty, query, createdAt, ...recipe })
```

### `DELETE /api/recipes/:id`
```
1. id = parseInt(params.id) → if NaN → 400
2. deleted = deleteRecipe(db, id)
3. if !deleted → 404
4. return 204 (no body)
```

Export: `{ generate, list, get, del }` — named exports, not a router object.

---

## 10. HTTP Server (`src/server.ts`)

```typescript
// Singleton DB instance for the running server
const db = initDB(process.env.DB_PATH ?? "./recipes.db");

Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  async fetch(req) {
    const url = new URL(req.url);
    const path = url.pathname;

    // CORS headers added to every response via helper
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    // Preflight
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    // API routing
    if (path === "/api/recipes/generate" && req.method === "POST")
      return addCors(await handlers.generate(req, db), cors);
    if (path === "/api/recipes" && req.method === "GET")
      return addCors(await handlers.list(req, db), cors);

    const idMatch = path.match(/^\/api\/recipes\/(\d+)$/);
    if (idMatch) {
      if (req.method === "GET")  return addCors(await handlers.get(req, db, idMatch[1]), cors);
      if (req.method === "DELETE") return addCors(await handlers.del(req, db, idMatch[1]), cors);
    }

    // Static file serving from ./public/
    const filePath = path === "/" ? "index.html" : path.slice(1);
    const file = Bun.file(`./public/${filePath}`);
    if (await file.exists()) return new Response(file);
    // SPA fallback
    return new Response(Bun.file("./public/index.html"));
  }
});
```

**Note**: For tests, server startup is extracted into a `createServer(db: Database, port: number)` function so tests can inject a test DB.

---

## 11. Frontend

### `public/index.html` Structure
```html
<body>
  <div id="app">
    <aside id="history-sidebar">
      <h2>History</h2>
      <ul id="history-list"></ul>
    </aside>

    <main>
      <!-- Section 1: Input (always visible) -->
      <section id="input-section">
        <h1>Cook with AI</h1>
        <textarea id="query-input" maxlength="500" placeholder="Enter ingredients or a dish name..."></textarea>
        <div id="example-chips">
          <!-- 4 clickable chip buttons -->
        </div>
        <button id="cook-btn">Cook</button>
        <p id="input-error" hidden></p>
      </section>

      <!-- Section 2: Loading (shown during API call) -->
      <section id="loading-section" hidden>
        <div class="spinner"></div>
        <p>Generating your recipe...</p>
      </section>

      <!-- Section 3: Recipe display (shown after generation or history load) -->
      <section id="recipe-section" hidden>
        <div id="recipe-card">
          <!-- Rendered by app.js -->
        </div>
        <button id="regenerate-btn">Try a different recipe</button>
      </section>
    </main>
  </div>
</body>
```

### `public/style.css` Key Design
- CSS custom properties for warm color palette (orange/amber/cream)
- Mobile-first with `max-width: 900px` centered layout
- Grid/flex for sidebar + main split (stacked on mobile)
- Ingredient checkbox items, step number circles
- `.step.completed` → opacity 0.4, text-decoration line-through
- `.tip-callout` → highlighted box with left border accent
- `.difficulty-badge` → color-coded chips (green/yellow/red)
- CSS spinner animation for loading state

### `public/app.js` Functions

```javascript
// State
let currentQuery = "";    // saved for regeneration

// Entry points
document.addEventListener("DOMContentLoaded", () => {
  setupExampleChips();
  setupCookButton();
  loadHistory();
});

function setupExampleChips()       // Wire 4 chip buttons to populate textarea
function setupCookButton()         // Validate + call generateRecipe()

async function generateRecipe(query)   // POST /api/recipes/generate
                                       // show loading → render recipe → refresh history

function renderRecipe(recipe, id)      // Build recipe card DOM and insert into #recipe-card
                                       // ingredients checklist, numbered steps w/ badges+tips
                                       // sets up step click handlers

function setupStepTracking()           // Click handler: mark steps complete, update "Step X of Y"
                                       // all done → show completion message

async function loadHistory()           // GET /api/recipes → render #history-list
function renderHistoryItem(summary)    // compact card: title, difficulty badge, relative date, delete btn

async function loadFromHistory(id)     // GET /api/recipes/:id → renderRecipe()
async function deleteHistoryItem(id)   // DELETE /api/recipes/:id → loadHistory()

function showSection(name)             // Toggle visibility: "input" | "loading" | "recipe"
function showError(msg)                // Show #input-error, hide after 3s
function relativeDate(isoStr)          // "2 hours ago", "yesterday", etc.
```

---

## 12. Tests

### Test Infrastructure

Both test files use `bun:test` (`describe`, `test`, `expect`, `mock`, `beforeAll`, `afterAll`).

**Key pattern**: `createServer()` accepts an injected `Database` instance (in-memory for tests):
```typescript
// src/server.ts exports:
export function createServer(db: Database, port: number): Server

// Usage in tests:
import { Database } from "bun:sqlite";
const testDb = new Database(":memory:");
initDB(testDb);  // run schema creation on test db
const server = createServer(testDb, 3001);
```

### `tests/parser.test.ts`
Unit tests for the recipe JSON parsing logic extracted from `openrouter.ts`:

| Test | Input | Expected |
|------|-------|----------|
| Valid clean JSON | `'{"title":"Pasta",...}'` | Returns `Recipe` object |
| JSON in markdown fences | ` ```json\n{...}\n``` ` | Extracts and parses JSON |
| JSON prefixed with prose | `"Here is your recipe:\n{...}"` | Regex extracts JSON block |
| Missing optional fields | Recipe JSON without step `tip`/`duration` | Parses without error |
| Completely invalid | `"Sorry, I can't help"` | Throws / returns null |

### `tests/api.test.ts`
Integration tests using a local test server with in-memory DB and mocked `generateRecipe`:

```typescript
// Mock OpenRouter to return a fixed recipe without HTTP calls
mock.module("../src/openrouter.ts", () => ({
  generateRecipe: async (_query: string) => MOCK_RECIPE
}));
```

| Test | Method | Path | Input | Expected |
|------|--------|------|-------|----------|
| Empty query | POST | /api/recipes/generate | `{query:""}` | 400 |
| Long query | POST | /api/recipes/generate | `{query:"a".repeat(501)}` | 400 |
| Generate OK | POST | /api/recipes/generate | `{query:"pasta"}` | 201, valid recipe JSON with `id` |
| Generated recipe persisted | GET | /api/recipes | — | 200, array contains generated recipe |
| List empty | GET | /api/recipes | — (fresh DB) | 200, `[]` |
| Get existing | GET | /api/recipes/:id | valid id | 200, full recipe |
| Get not found | GET | /api/recipes/9999 | — | 404 |
| Delete existing | DELETE | /api/recipes/:id | valid id | 204 |
| Delete not found | DELETE | /api/recipes/9999 | — | 404 |
| E2E flow | all | all | generate→list→get→delete | full lifecycle |

---

## 13. API Contract Summary

| Method | Path | Request Body | Success | Error |
|--------|------|-------------|---------|-------|
| POST | `/api/recipes/generate` | `{ query: string }` | 201 `{ id, title, description, servings, prepTime, cookTime, difficulty, ingredients, steps }` | 400 (bad input), 429 (rate limit), 502 (AI failure) |
| GET | `/api/recipes` | — | 200 `[{ id, title, description, difficulty, createdAt }]` | — |
| GET | `/api/recipes/:id` | — | 200 `{ id, title, description, difficulty, query, createdAt, ...recipe }` | 404 |
| DELETE | `/api/recipes/:id` | — | 204 | 404 |

All responses include `Content-Type: application/json` (except 204).
All responses include CORS headers.

---

## 14. Acceptance Criteria Traceability

| Spec | Requirement | File | Notes |
|------|------------|------|-------|
| recipe-input | Freeform text input ≤500 chars | `app.js` + `index.html` | `maxlength="500"` + JS validation |
| recipe-input | Empty input rejected, no API call | `app.js` | Pre-submit guard |
| recipe-input | 3-4 example prompt chips | `index.html` + `app.js` | Chips populate textarea |
| recipe-generation | POST /api/recipes/generate → 201 | `routes/recipes.ts` | Returns full recipe with `id` |
| recipe-generation | Empty query → 400 | `routes/recipes.ts` | Guard before AI call |
| recipe-generation | AI failure → 502 | `routes/recipes.ts` | try/catch around `generateRecipe()` |
| recipe-generation | Recipe saved on generation | `db.ts` + `routes/recipes.ts` | `saveRecipe()` before 201 |
| recipe-display | Title, description, metadata badges | `app.js renderRecipe()` | servings, prepTime, cookTime, difficulty |
| recipe-display | Ingredient checklist | `app.js` | `<input type="checkbox">` per ingredient |
| recipe-display | Steps with duration badge + tip callout | `app.js` | Conditional render per step fields |
| recipe-display | Step click → dimmed + "Step X of Y" | `app.js setupStepTracking()` | click handler adds `.completed` class |
| recipe-display | All steps → completion message | `app.js` | Check count against total |
| recipe-display | "Try a different recipe" button | `app.js` | Re-POST with saved `currentQuery` |
| recipe-history | GET /api/recipes → sorted list | `db.ts listRecipes()` | ORDER BY createdAt DESC |
| recipe-history | GET /api/recipes/:id → 200 or 404 | `routes/recipes.ts` | `getRecipe()` null check |
| recipe-history | DELETE /api/recipes/:id → 204 or 404 | `routes/recipes.ts` | `deleteRecipe()` bool return |
| recipe-history | History sidebar with relative dates | `app.js` | `relativeDate()` helper |
| recipe-history | Click history item → load full recipe | `app.js loadFromHistory()` | GET + renderRecipe |
| recipe-history | Delete from history sidebar | `app.js deleteHistoryItem()` | DELETE + refresh list |

---

## 15. Build & Verification Sequence

```bash
# 1. From repo root (which IS the app root):
cd .

# 2. Install deps
bun install

# 3. Type check (also satisfies build.sh's "bun run build")
bun run typecheck   # tsc --noEmit — must pass with 0 errors

# 4. Run tests (manual — not triggered by workflow test.sh for root-level package.json)
bun test            # parser.test.ts + api.test.ts — all must pass

# 5. Start server (requires OPENROUTER_API_KEY)
OPENROUTER_API_KEY=xxx bun run start
# → Server on http://localhost:3000
```

---

## 16. Risks and Mitigations

| Risk | Mitigation |
|------|-----------|
| Free model returns non-JSON | Two-pass parsing with regex extraction; 502 if both fail |
| Free model hallucination | AI disclaimer in UI footer; "AI-generated recipes — verify food safety" |
| Rate limit bypass (IP spoofing) | In-memory limiter is best-effort; acceptable for personal use |
| SQLite concurrent writes | Single-process server, sequential requests; no issue |
| Large recipe JSON in DB | SQLite handles TEXT blobs fine; hundreds of recipes = trivial size |
| bun:test module mock path resolution | Use relative `../src/` paths in mock.module() |
