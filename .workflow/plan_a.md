# Implementation Plan — Cook with AI

## Overview

Single-process Bun + TypeScript web app: REST API + static file server, SQLite recipe history, OpenRouter AI integration, vanilla HTML/CSS/JS frontend.

---

## Toolchain

| Tool | Purpose | Detection |
|------|---------|-----------|
| `bun` | Runtime, package manager, test runner | `./package.json` |
| `tsc` (via bun) | TypeScript type checking | `./tsconfig.json` |
| SQLite | Recipe persistence | Built into Bun (`bun:sqlite`) |
| OpenRouter API | AI recipe generation | `OPENROUTER_API_KEY` env var |

**Commands (all run from `.`):**
```bash
bun install          # install deps
bun test             # run tests
bun run typecheck    # tsc --noEmit
bun run build        # bundle server (bun build)
bun run dev          # dev server with --watch
```

---

## Project Directory Layout

All files go inside `.` (repo root of the implementation):

```
.
├── package.json              # Bun project + scripts
├── tsconfig.json             # TypeScript config
├── .env.example              # Documents OPENROUTER_API_KEY
├── src/
│   ├── db.ts                 # SQLite init, schema, typed query helpers
│   ├── openrouter.ts         # OpenRouter API client + prompt engineering
│   ├── types.ts              # Shared TypeScript types (Recipe, RecipeSummary)
│   ├── routes/
│   │   └── recipes.ts        # Route handlers for all /api/recipes/* endpoints
│   └── server.ts             # Bun HTTP server, router, static file serving
├── public/
│   ├── index.html            # Single-page app shell
│   ├── style.css             # Warm cooking theme, mobile-friendly
│   └── app.js                # Vanilla JS: form, recipe render, history sidebar
└── tests/
    └── api.test.ts           # Bun test: all API endpoints integration tests
```

---

## Dependency Order

```
1. package.json + tsconfig.json   (project scaffold)
        ↓
2. src/types.ts                    (shared types used everywhere)
        ↓
3. src/db.ts                       (database — needed by routes)
        ↓
4. src/openrouter.ts               (AI client — needed by generate route)
        ↓
5. src/routes/recipes.ts           (all API handlers — needs db + openrouter)
        ↓
6. src/server.ts                   (wires routes + static serving)
        ↓
7. public/index.html               (HTML shell)
   public/style.css                (styling)
   public/app.js                   (frontend logic)
        ↓
8. tests/api.test.ts               (tests exercise the full stack)
```

---

## Capability → Files Mapping

### `recipe-input` (frontend)
- **`public/index.html`**: `<textarea id="query">`, "Cook" button, example prompt chips
- **`public/app.js`**: 
  - Input validation (empty check, 500-char limit)
  - Example chip click → populate input
  - Form submit → `POST /api/recipes/generate` → show loading spinner
  - Error UI for API failures

### `recipe-generation` (backend)
- **`src/types.ts`**: `Recipe`, `RecipeStep`, `RecipeIngredient` interfaces
- **`src/openrouter.ts`**:
  - System prompt instructing JSON output with exact schema
  - `generateRecipe(query: string): Promise<Recipe>` function
  - JSON parse with fallback for malformed responses
  - Uses model `meta-llama/llama-3.1-8b-instruct:free`
- **`src/routes/recipes.ts`**: `POST /api/recipes/generate`
  - Validates `query` not empty → 400
  - Calls `generateRecipe()` → on failure returns 502
  - Saves to SQLite
  - Returns 201 + full recipe JSON
- **`src/db.ts`**: `saveRecipe()` helper

### `recipe-display` (frontend)
- **`public/app.js`**:
  - `renderRecipe(recipe)`: title, description, metadata badges (servings, prepTime, cookTime, difficulty)
  - Ingredient checklist with checkboxes
  - Numbered steps with optional duration badge + tip callout
  - Step click → dim/check, update "Step X of Y complete" indicator
  - All-complete → show "You did it! Enjoy your meal." message
  - "Try a different recipe" button → re-POST same query
- **`public/style.css`**: Step completion styling, tip callout box, difficulty badge colors

### `recipe-history` (backend + frontend)
- **`src/db.ts`**: 
  - Schema: `recipes (id, title, description, difficulty, query, recipeJson TEXT, createdAt TEXT)`
  - `listRecipes()` → summary rows sorted by `createdAt DESC`
  - `getRecipe(id)` → full row or null
  - `deleteRecipe(id)` → void
- **`src/routes/recipes.ts`**:
  - `GET /api/recipes` → 200 + array (id, title, description, difficulty, createdAt)
  - `GET /api/recipes/:id` → 200 + full recipe or 404
  - `DELETE /api/recipes/:id` → 204 or 404
- **`public/app.js`**:
  - History sidebar: `GET /api/recipes` → render compact list (title, difficulty badge, relative date)
  - Click history item → load full recipe from `GET /api/recipes/:id` → `renderRecipe()`
  - Delete button on each history item → `DELETE /api/recipes/:id` → refresh list

---

## Key Implementation Details

### Database Schema (`src/db.ts`)
```sql
CREATE TABLE IF NOT EXISTS recipes (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  title     TEXT NOT NULL,
  description TEXT,
  difficulty  TEXT,
  query     TEXT NOT NULL,
  recipeJson TEXT NOT NULL,
  createdAt TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
```

### OpenRouter Prompt (`src/openrouter.ts`)
System prompt enforces strict JSON output:
```
You are a professional chef and cooking instructor. When given an ingredient list or dish name,
respond ONLY with a valid JSON object matching this exact schema (no markdown, no explanation):
{
  "title": string,
  "description": string (1-2 sentences),
  "servings": number,
  "prepTime": string (e.g. "15 min"),
  "cookTime": string (e.g. "30 min"),
  "difficulty": "beginner" | "intermediate" | "advanced",
  "ingredients": [{ "item": string, "amount": string }],
  "steps": [{ "instruction": string, "duration": string|null, "tip": string|null }]
}
```

### HTTP Server (`src/server.ts`)
- Bun.serve() with `fetch` handler
- Route dispatch: `/api/recipes/*` → recipe handlers
- Static files: serve `./public/` for all other paths, default to `index.html`
- CORS headers on all responses
- JSON body parsing via `req.json()`
- Rate limiting on generate endpoint: in-memory token bucket (5 req/min per IP)

### Recipe JSON structure (`src/types.ts`)
```typescript
export interface RecipeIngredient { item: string; amount: string; }
export interface RecipeStep { instruction: string; duration?: string; tip?: string; }
export interface Recipe {
  title: string; description: string; servings: number;
  prepTime: string; cookTime: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  ingredients: RecipeIngredient[]; steps: RecipeStep[];
}
export interface RecipeSummary {
  id: number; title: string; description: string;
  difficulty: string; createdAt: string;
}
export interface SavedRecipe extends RecipeSummary {
  query: string; recipe: Recipe;
}
```

---

## Integration Points

| From | To | How |
|------|----|-----|
| `app.js` POST form | `POST /api/recipes/generate` | `fetch()` with JSON body |
| Generate route | `src/openrouter.ts` | direct function call |
| Generate route | `src/db.ts` | `saveRecipe()` |
| History sidebar | `GET /api/recipes` | `fetch()` on load + after generate |
| History item click | `GET /api/recipes/:id` | `fetch()` then `renderRecipe()` |
| Delete button | `DELETE /api/recipes/:id` | `fetch()` then refresh sidebar |
| Server | `./public/` | static file serving |

---

## Tests (`tests/api.test.ts`)

Uses Bun's built-in test runner (`bun:test`). Tests use a separate in-memory SQLite DB (no real OpenRouter calls — mock `generateRecipe`).

| Test | Endpoint | Assertion |
|------|---------|-----------|
| Empty query rejected | POST /api/recipes/generate | 400 |
| Generate saves recipe | POST /api/recipes/generate | 201, valid recipe JSON, appears in GET list |
| List empty history | GET /api/recipes | 200 + [] |
| List with recipes | GET /api/recipes | 200 + array of summaries |
| Get existing recipe | GET /api/recipes/:id | 200 + full recipe |
| Get nonexistent | GET /api/recipes/9999 | 404 |
| Delete existing | DELETE /api/recipes/:id | 204, gone from list |
| Delete nonexistent | DELETE /api/recipes/9999 | 404 |
| E2E: generate → list → get → delete | all | full flow |

---

## Step-by-Step Build Sequence

```bash
# 1. Scaffold
# Create ./package.json, ./tsconfig.json, ./.env.example

# 2. Install deps (none needed beyond bun built-ins for runtime;
#    dev: typescript for tsc)
cd . && bun install

# 3. Core modules
# Create ./src/types.ts
# Create ./src/db.ts
# Create ./src/openrouter.ts

# 4. API routes + server
# Create ./src/routes/recipes.ts
# Create ./src/server.ts

# 5. Frontend
# Create ./public/index.html
# Create ./public/style.css
# Create ./public/app.js

# 6. Tests
# Create ./tests/api.test.ts

# 7. Verify
bun run typecheck   # tsc --noEmit
bun test            # run all tests
bun run build       # bundle check
```

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `OPENROUTER_API_KEY` | Yes (runtime) | OpenRouter API key for AI generation |
| `PORT` | No (default 3000) | HTTP server port |
| `DB_PATH` | No (default `./recipes.db`) | SQLite database file path |

---

## Acceptance Criteria Traceability

| Spec Requirement | Implementation |
|-----------------|----------------|
| Freeform text input ≤500 chars | `public/app.js` input validation |
| Example prompt chips | `public/index.html` chip elements + `app.js` click handler |
| Empty input rejected (no API call) | `app.js` pre-submit validation |
| POST /api/recipes/generate → 201 | `src/routes/recipes.ts` |
| Empty query → 400 | route handler guard |
| AI failure → 502 | try/catch in generate route |
| Recipe saved on generation | `db.saveRecipe()` called before 201 response |
| GET /api/recipes → sorted list | `db.listRecipes()` ORDER BY createdAt DESC |
| GET /api/recipes/:id → full recipe or 404 | `db.getRecipe()` null check |
| DELETE /api/recipes/:id → 204 or 404 | route handler |
| Recipe card: title, meta, ingredients, steps | `app.js renderRecipe()` |
| Duration badge + tip callout per step | `app.js` step render |
| Step click → dimmed + progress counter | `app.js` step completion tracking |
| All steps done → completion message | `app.js` completion check |
| "Try a different recipe" button | `app.js` re-POST with same query |
| History sidebar with relative dates | `app.js` history render |
| Click history item → load recipe | `app.js` `GET /api/recipes/:id` |
| Delete from history | `app.js` delete button + `DELETE /api/recipes/:id` |
