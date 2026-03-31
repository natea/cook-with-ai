# Final Implementation Plan — Cook with AI

> Synthesized from plan_a.md and plan_b.md. No postmortem exists (first run).
> Design doc at `openspec/changes/cook-with-ai/design.md` is authoritative and takes precedence.

---

## 1. Architecture Overview

Single-process **Bun + TypeScript** web app (per design doc Decision #1):
- **Backend**: `Bun.serve()` HTTP server, REST API, SQLite via `bun:sqlite` (built-in, zero deps)
- **AI**: OpenRouter free model `meta-llama/llama-3.1-8b-instruct:free` (per design doc Decision #3)
- **Frontend**: Vanilla HTML/CSS/JS served as static files (per design doc Decision #5)
- **Persistence**: SQLite with full recipe JSON blobs (per design doc Decision #4)
- **Tests**: `bun:test` (built-in), in-memory SQLite, mocked `generateRecipe`

All code lives in `.` (repo root = app root, `APP_DIR=.`).

---

## 2. Project Structure

```
.
├── package.json              # Bun project + scripts
├── tsconfig.json             # TypeScript strict config
├── .env.example              # Documents env vars
├── src/
│   ├── types.ts              # Shared TS interfaces (Recipe, SavedRecipe, RecipeSummary)
│   ├── db.ts                 # SQLite init + typed CRUD helpers (accept db param for testability)
│   ├── openrouter.ts         # OpenRouter API client, system prompt, JSON parse + fallback
│   ├── ratelimit.ts          # In-memory per-IP sliding-window rate limiter
│   ├── routes/
│   │   └── recipes.ts        # All /api/recipes/* handlers (named exports)
│   └── server.ts             # Bun.serve() entry point + createServer() export for tests
├── public/
│   ├── index.html            # SPA shell — input section, recipe area, history sidebar
│   ├── style.css             # Warm cooking theme, mobile-first, CSS custom properties
│   └── app.js                # Vanilla JS — form, recipe render, progress tracking, history
└── tests/
    ├── parser.test.ts        # Unit: recipe JSON parsing and fallback logic
    └── api.test.ts           # Integration: all API endpoints via fetch to test server
```

---

## 3. Dependency Order

```
1. package.json + tsconfig.json      ← scaffold (needed before anything)
         ↓
2. src/types.ts                      ← interfaces used by db, openrouter, routes
         ↓
3. src/db.ts                         ← database helpers (needed by route handlers)
4. src/openrouter.ts                 ← AI client (needed by generate handler)
5. src/ratelimit.ts                  ← rate limiter (needed by generate handler)
         ↓
6. src/routes/recipes.ts             ← handlers (use db + openrouter + ratelimit)
         ↓
7. src/server.ts                     ← wires everything together
         ↓
8. public/index.html                 ← HTML skeleton
   public/style.css                  ← styles
   public/app.js                     ← frontend logic
         ↓
9. tests/parser.test.ts              ← unit tests (depends on openrouter parse logic)
   tests/api.test.ts                 ← integration tests (depends on server.ts)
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

> **Build note**: `bun run build` runs `tsc --noEmit` — validates types and satisfies `build.sh`.
> No bundling step is needed; Bun runs TypeScript directly in production.
>
> **Test note**: The workflow `test.sh` only auto-runs tests when `$APP_DIR/frontend/package.json`
> exists. Since `package.json` is at root (not in `frontend/`), the workflow will skip auto-tests.
> Tests are correct and runnable manually via `bun test`.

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

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `OPENROUTER_API_KEY` | Yes (runtime) | — | OpenRouter API key |
| `PORT` | No | `3000` | HTTP server port |
| `DB_PATH` | No | `./recipes.db` | SQLite database file path |

---

## 5. TypeScript Types (`src/types.ts`)

```typescript
export interface RecipeIngredient {
  item: string;
  amount: string;
}

export interface RecipeStep {
  instruction: string;
  duration?: string;  // e.g. "5 min"
  tip?: string;       // technique callout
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

// DB row returned for list view (no recipeJson — keeps list responses small)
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
export function initDB(path?: string): Database
export function saveRecipe(db: Database, query: string, recipe: Recipe): SavedRecipe
export function listRecipes(db: Database): RecipeSummary[]
export function getRecipe(db: Database, id: number): SavedRecipe | null
export function deleteRecipe(db: Database, id: number): boolean  // true = existed + deleted
```

**Key patterns:**
- All helpers accept `db` explicitly — enables test injection of in-memory DB
- `initDB(path?)` opens/creates SQLite file, runs `CREATE TABLE IF NOT EXISTS`, returns `Database`
- `initDB(":memory:")` for tests (pass `new Database(":memory:")` directly or call `initDB(":memory:")`)
- `listRecipes()` returns only `(id, title, description, difficulty, createdAt)` — no recipeJson
- `getRecipe()` parses `recipeJson` back to `Recipe` via `JSON.parse`, returns null if not found
- `deleteRecipe()` returns `true` if row existed and was deleted, `false` if not found

---

## 7. OpenRouter Client (`src/openrouter.ts`)

### System Prompt (per design doc Decision #2)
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

### Model
`meta-llama/llama-3.1-8b-instruct:free` — specified in request body, easy to swap.

### Parsing Strategy (per design doc Decision #2 — JSON from prompt, fallback to markdown parsing)
1. POST to `https://openrouter.ai/api/v1/chat/completions`
2. Extract `choices[0].message.content`
3. Attempt `JSON.parse(content)` → success → validate required fields present
4. If parse fails: strip non-JSON using regex `/{[\s\S]*}/` → retry parse
5. If still fails: throw `Error("AI_PARSE_FAILED")` → route handler returns 502

### Parse logic extraction
The parse/fallback logic MUST be exported separately (e.g., `export function parseRecipeJson(content: string): Recipe | null`) so `tests/parser.test.ts` can unit test it directly without mocking HTTP.

---

## 8. Rate Limiter (`src/ratelimit.ts`)

Extracted to its own module (not inline in server) for clarity and testability.

```typescript
// 5 requests per 60 seconds per IP
export function checkRateLimit(ip: string): boolean  // true = allowed, false = blocked
```

Implementation — in-memory sliding window:
- `Map<string, number[]>` of timestamps per IP
- On each call: get timestamps array (or `[]`), filter entries older than 60s
- If `length >= 5` → return `false` (blocked)
- Else push `Date.now()`, update map, return `true` (allowed)

---

## 9. Route Handlers (`src/routes/recipes.ts`)

All handlers: `(req: Request, db: Database, ...params) => Promise<Response>`

### `POST /api/recipes/generate`
```
1. Parse body JSON → extract query (string)
2. If !query or query.trim() === "" → 400 { error: "query is required" }
3. If query.length > 500 → 400 { error: "query too long" }
4. Check rate limit (IP from req headers) → if blocked → 429 { error: "rate limit exceeded" }
5. try { recipe = await generateRecipe(query) } catch → 502 { error: "AI generation failed, please try again" }
6. saved = saveRecipe(db, query, recipe)
7. return 201 JSON: { id: saved.id, ...recipe }
```

### `GET /api/recipes`
```
1. summaries = listRecipes(db)
2. return 200 JSON: summaries
```

### `GET /api/recipes/:id`
```
1. id = parseInt(idParam) → if NaN → 400
2. saved = getRecipe(db, id) → if null → 404
3. return 200 JSON: { id, title, description, difficulty, query, createdAt, ...saved.recipe }
```

### `DELETE /api/recipes/:id`
```
1. id = parseInt(idParam) → if NaN → 400
2. deleted = deleteRecipe(db, id) → if false → 404
3. return 204 (no body)
```

**Exports**: `{ generate, list, get, del }` — named exports.

---

## 10. HTTP Server (`src/server.ts`)

### Pattern: `createServer()` export for test injection

```typescript
// Exported for test injection
export function createServer(db: Database, port: number): ReturnType<typeof Bun.serve>

// Module-level entry point (runs when executed directly)
const db = initDB(process.env.DB_PATH ?? "./recipes.db");
export default createServer(db, Number(process.env.PORT ?? 3000));
```

### Routing Logic
```
CORS headers: Access-Control-Allow-Origin: *, Allow-Methods: GET, POST, DELETE, OPTIONS
OPTIONS → 204

/api/recipes/generate  POST  → handlers.generate(req, db)
/api/recipes           GET   → handlers.list(req, db)
/api/recipes/:id       GET   → handlers.get(req, db, id)
/api/recipes/:id       DELETE → handlers.del(req, db, id)

Static: ./public/<pathname> → serve file if exists; fallback → ./public/index.html
```

All API responses include `Content-Type: application/json` and CORS headers.
Static file responses include CORS headers.
Preflight (OPTIONS) returns 204 with CORS headers.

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
      <!-- Section 1: Input -->
      <section id="input-section">
        <h1>Cook with AI</h1>
        <textarea id="query-input" maxlength="500"
          placeholder="Enter ingredients or a dish name..."></textarea>
        <div id="example-chips">
          <!-- 4 clickable chip buttons -->
          <!-- e.g.: "Quick weeknight pasta", "I have eggs, cheese, and spinach",
                    "Beginner-friendly stir fry", "Something with chicken and garlic" -->
        </div>
        <button id="cook-btn">Cook</button>
        <p id="input-error" hidden></p>
      </section>

      <!-- Section 2: Loading -->
      <section id="loading-section" hidden>
        <div class="spinner"></div>
        <p>Generating your recipe...</p>
      </section>

      <!-- Section 3: Recipe display -->
      <section id="recipe-section" hidden>
        <div id="recipe-card"><!-- Rendered by app.js --></div>
        <button id="regenerate-btn">Try a different recipe</button>
      </section>
    </main>
  </div>
  <footer>
    <p>AI-generated recipes — verify food safety practices before cooking.</p>
  </footer>
</body>
```

### `public/style.css` Key Design Rules
- CSS custom properties for warm palette (orange/amber/cream)
- Mobile-first layout: `max-width: 900px` centered, grid/flex sidebar+main (stacked on mobile)
- `.step` → clickable, cursor pointer
- `.step.completed` → `opacity: 0.4`, `text-decoration: line-through`
- `.tip-callout` → highlighted box with left border accent (amber)
- `.difficulty-badge` → color-coded chips (green=beginner, yellow=intermediate, red=advanced)
- CSS `@keyframes` spinner for loading state
- Ingredient checkbox items with custom checkbox styling
- Step number circles (e.g., `::before` with counter or inline number)

### `public/app.js` Functions

```javascript
// State
let currentQuery = "";  // saved for regeneration

// Entry point
document.addEventListener("DOMContentLoaded", () => {
  setupExampleChips();
  setupCookButton();
  loadHistory();
});

function setupExampleChips()
// Attach click handlers to all .chip elements
// On click: set textarea value, focus textarea

function setupCookButton()
// On #cook-btn click: validate input (empty → showError), call generateRecipeFlow(query)

async function generateRecipeFlow(query)
// 1. currentQuery = query
// 2. showSection("loading")
// 3. POST /api/recipes/generate → parse JSON
// 4. On success: renderRecipe(data, data.id), showSection("recipe"), loadHistory()
// 5. On error: showSection("input"), showError(msg)

function renderRecipe(recipe, id)
// Build and insert recipe card DOM into #recipe-card:
// - Header: title, description
// - Meta badges: servings, prepTime, cookTime, difficulty
// - Ingredients: <ul> with <input type="checkbox"> per ingredient
// - Steps: <ol> with numbered items, optional duration badge, optional tip callout
// - Progress indicator: "Step 0 of N complete"
// - Completion message (hidden initially)
// Wire step click handlers via setupStepTracking()

function setupStepTracking(totalSteps)
// Click any .step → toggle .completed, recount, update "Step X of Y complete"
// If X === totalSteps → show "You did it! Enjoy your meal." completion message

async function loadHistory()
// GET /api/recipes → clear + re-render #history-list
// Each item: title, difficulty badge, relativeDate(createdAt), delete button

function renderHistoryItem(summary)
// Return <li> with title, badge, date, delete btn
// Delete btn: on click call deleteHistoryItem(id)
// Title click: call loadFromHistory(id)

async function loadFromHistory(id)
// GET /api/recipes/:id → renderRecipe(data.recipe extended with id), showSection("recipe")

async function deleteHistoryItem(id)
// DELETE /api/recipes/:id → loadHistory()

function showSection(name)  // "input" | "loading" | "recipe"
// Show only the matching section, hide others

function showError(msg)
// Set #input-error text, remove hidden attr, auto-hide after 3 seconds

function relativeDate(isoStr)
// Returns "just now", "X minutes ago", "X hours ago", "yesterday", "X days ago"
```

---

## 12. Tests

### Test Infrastructure

Both files use `bun:test` (`describe`, `test`, `expect`, `beforeAll`, `afterAll`, `mock`).

**DB injection pattern:**
```typescript
// In tests:
import { Database } from "bun:sqlite";
import { initDB } from "../src/db.ts";
const testDb = new Database(":memory:");
initDB(":memory:");  // or pass testDb directly — run schema on it
const server = createServer(testDb, 3099);
const BASE = "http://localhost:3099";
```

**OpenRouter mock pattern:**
```typescript
import { mock } from "bun:test";
mock.module("../src/openrouter.ts", () => ({
  generateRecipe: async (_query: string) => MOCK_RECIPE,
  parseRecipeJson: (content: string) => /* real logic or mock */,
}));
```

`MOCK_RECIPE` is a complete valid `Recipe` object defined as a constant in the test file.

### `tests/parser.test.ts` — Unit Tests

Tests for `parseRecipeJson(content: string): Recipe | null` exported from `openrouter.ts`:

| Test | Input | Expected |
|------|-------|----------|
| Valid clean JSON | `'{"title":"Pasta",...}'` | Returns complete `Recipe` |
| JSON wrapped in markdown fences | `` ```json\n{...}\n``` `` | Extracts and parses JSON |
| JSON prefixed with prose | `"Here is your recipe:\n{...}"` | Regex extracts JSON block |
| Missing optional step fields | Recipe without `tip`/`duration` | Parses successfully |
| Completely invalid content | `"Sorry, I can't help with that"` | Returns `null` |

### `tests/api.test.ts` — Integration Tests

| Test | Method | Path | Input | Expected |
|------|--------|------|-------|----------|
| Empty query | POST | /api/recipes/generate | `{query:""}` | 400 |
| Whitespace-only query | POST | /api/recipes/generate | `{query:"   "}` | 400 |
| Query too long | POST | /api/recipes/generate | `{query:"a".repeat(501)}` | 400 |
| Generate OK | POST | /api/recipes/generate | `{query:"pasta"}` | 201 + recipe JSON with `id` |
| Generated recipe in list | GET | /api/recipes | — (after generate) | 200, contains generated title |
| List empty | GET | /api/recipes | — (fresh DB) | 200 + `[]` |
| Get existing | GET | /api/recipes/:id | valid id | 200 + full recipe |
| Get nonexistent | GET | /api/recipes/9999 | — | 404 |
| Delete existing | DELETE | /api/recipes/:id | valid id | 204 |
| Delete nonexistent | DELETE | /api/recipes/9999 | — | 404 |
| E2E: generate → list → get → delete | all | all | full lifecycle | all assertions pass |

---

## 13. API Contract

| Method | Path | Request Body | Success | Error Codes |
|--------|------|-------------|---------|-------------|
| POST | `/api/recipes/generate` | `{ query: string }` | 201 `{ id, title, description, servings, prepTime, cookTime, difficulty, ingredients, steps }` | 400 (bad input), 429 (rate limit), 502 (AI failure) |
| GET | `/api/recipes` | — | 200 `[{ id, title, description, difficulty, createdAt }]` | — |
| GET | `/api/recipes/:id` | — | 200 `{ id, title, description, difficulty, query, createdAt, ingredients, steps, ... }` | 404 |
| DELETE | `/api/recipes/:id` | — | 204 (no body) | 404 |

All responses include `Content-Type: application/json` (except 204) and CORS headers.

---

## 14. Capability → Files Mapping

### `recipe-input`
- `public/index.html`: `<textarea maxlength="500">`, "Cook" button, 4 example chip buttons
- `public/app.js`: `setupExampleChips()`, `setupCookButton()`, `showError()`, pre-submit empty validation

### `recipe-generation`
- `src/types.ts`: `Recipe`, `RecipeStep`, `RecipeIngredient`, `SavedRecipe`, `RecipeSummary`
- `src/openrouter.ts`: System prompt, `generateRecipe()`, `parseRecipeJson()`, fallback parsing
- `src/routes/recipes.ts`: `POST /api/recipes/generate` handler
- `src/db.ts`: `saveRecipe()`

### `recipe-display`
- `public/app.js`: `renderRecipe()`, `setupStepTracking()`, progress counter, completion message, regenerate button
- `public/style.css`: `.step.completed`, `.tip-callout`, `.difficulty-badge`, ingredient checkboxes

### `recipe-history`
- `src/db.ts`: Schema, `listRecipes()`, `getRecipe()`, `deleteRecipe()`
- `src/routes/recipes.ts`: `GET /api/recipes`, `GET /api/recipes/:id`, `DELETE /api/recipes/:id`
- `public/app.js`: `loadHistory()`, `renderHistoryItem()`, `loadFromHistory()`, `deleteHistoryItem()`, `relativeDate()`

---

## 15. Acceptance Criteria Traceability

| Spec | Requirement | File | Implementation Note |
|------|------------|------|---------------------|
| recipe-input | Freeform text ≤500 chars | `index.html` + `app.js` | `maxlength="500"` + JS guard |
| recipe-input | Empty input rejected, no API call | `app.js` | Pre-submit validation |
| recipe-input | 3-4 example prompt chips | `index.html` + `app.js` | Chip click populates textarea |
| recipe-generation | POST → 201 with full recipe | `routes/recipes.ts` | Returns recipe + `id` |
| recipe-generation | Empty query → 400 | `routes/recipes.ts` | Guard before AI call |
| recipe-generation | AI failure → 502 | `routes/recipes.ts` | try/catch around `generateRecipe()` |
| recipe-generation | Recipe saved on generation | `db.ts` + `routes/recipes.ts` | `saveRecipe()` before 201 |
| recipe-display | Title, description, metadata badges | `app.js renderRecipe()` | servings, prepTime, cookTime, difficulty |
| recipe-display | Ingredient checklist with checkboxes | `app.js` | `<input type="checkbox">` per ingredient |
| recipe-display | Steps with duration badge + tip callout | `app.js` | Conditional render per step fields |
| recipe-display | Step click → dimmed + "Step X of Y" | `app.js setupStepTracking()` | Adds `.completed` class, updates counter |
| recipe-display | All steps → completion message | `app.js` | Count check against total |
| recipe-display | "Try a different recipe" button | `app.js` | Re-POST with saved `currentQuery` |
| recipe-history | GET /api/recipes → sorted list | `db.ts listRecipes()` | `ORDER BY createdAt DESC` |
| recipe-history | GET /api/recipes/:id → 200 or 404 | `routes/recipes.ts` | `getRecipe()` null check |
| recipe-history | DELETE /api/recipes/:id → 204 or 404 | `routes/recipes.ts` | `deleteRecipe()` bool return |
| recipe-history | History sidebar with relative dates | `app.js` | `relativeDate()` helper |
| recipe-history | Click history item → load full recipe | `app.js loadFromHistory()` | GET + `renderRecipe()` |
| recipe-history | Delete from history sidebar | `app.js deleteHistoryItem()` | DELETE + `loadHistory()` |

---

## 16. Build & Verification Sequence

```bash
# All commands run from . (APP_DIR=.)

# 1. Install deps
bun install

# 2. Type check (satisfies workflow build.sh which runs "bun run build")
bun run typecheck        # tsc --noEmit — must pass with 0 errors

# 3. Run tests (manual — workflow test.sh skips root-level package.json)
bun test                 # parser.test.ts + api.test.ts — all must pass

# 4. Start server (requires OPENROUTER_API_KEY)
OPENROUTER_API_KEY=xxx bun run start
# → http://localhost:3000
```

---

## 17. Risks and Mitigations

| Risk | Mitigation |
|------|-----------|
| Free model returns non-JSON | Two-pass parsing (direct parse → regex extraction); 502 if both fail |
| AI hallucination | "AI-generated recipes — verify food safety" disclaimer in footer |
| Rate limit bypass | In-memory limiter is best-effort; acceptable for personal-use scale |
| SQLite concurrent writes | Single-process server, sequential; no concurrency issue |
| Large recipe JSON in DB | SQLite TEXT blobs handle this trivially at personal-use scale |
| `bun:test` mock path resolution | Use relative `../src/` paths in `mock.module()` calls |
| Test port conflicts | Use non-standard port (e.g., 3099) in tests; `afterAll` closes server |
