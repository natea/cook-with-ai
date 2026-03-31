# Review Log

**Reviewer:** claude-sonnet-4-6  
**Date:** 2026-03-30  
**Tests at start:** 17 pass / 0 fail  
**Tests at end:** 17 pass / 0 fail

---

## Files Reviewed

| File | Reviewed Against |
|---|---|
| `src/server.ts` | design.md, tasks.md §4 |
| `src/routes/recipes.ts` | recipe-generation/spec.md, recipe-history/spec.md |
| `src/db.ts` | design.md (SQLite schema), recipe-history/spec.md |
| `src/openrouter.ts` | recipe-generation/spec.md, design.md §2–3 |
| `src/ratelimit.ts` | tasks.md §4.3 |
| `src/types.ts` | recipe-generation/spec.md (schema) |
| `public/index.html` | recipe-input/spec.md, recipe-display/spec.md |
| `public/app.js` | recipe-input/spec.md, recipe-display/spec.md, recipe-history/spec.md |
| `public/style.css` | design.md §5 (warm cooking theme, mobile-friendly) |
| `tests/api.test.ts` | tasks.md §6.1–6.2 |
| `tests/parser.test.ts` | recipe-generation/spec.md (fallback parsing) |

---

## Findings

### 1. CORRECTNESS ✅

All API routes match the specs:
- `POST /api/recipes/generate` — accepts `{ query: string }`, returns 201 with recipe JSON + `id`, 400 on empty/long query, 502 on AI failure. ✅
- `GET /api/recipes` — returns array with `id, title, description, difficulty, createdAt` sorted newest-first. ✅
- `GET /api/recipes/:id` — returns full recipe or 404. ✅
- `DELETE /api/recipes/:id` — returns 204 or 404. ✅

All frontend features match specs:
- Input with 500-char limit, 4 example chips, loading state, empty-input validation. ✅
- Recipe card: title, description, meta badges (servings/prep/cook), difficulty badge, ingredient checklist, numbered steps with duration badge and tip callout. ✅
- Step progress tracking: click to toggle completed, progress bar, "Step X of Y complete", completion message. ✅
- "Try a different recipe" re-sends the same `currentQuery`. ✅
- History sidebar: compact list with title, difficulty badge, relative date, click to load, delete button. ✅

SQLite schema matches `tasks.md §1.2`: `id, title, description, difficulty, query, recipeJson, createdAt`. ✅

---

### 2. SECURITY ✅

- **No hardcoded secrets.** API key read exclusively from `process.env.OPENROUTER_API_KEY`. Throws at runtime if missing. ✅
- **No auth required** (design explicitly rules it out: "No user accounts or auth"). ✅
- **CORS configured.** `CORS_HEADERS` applied to every response via `addCorsHeaders()` in `server.ts`; OPTIONS preflight handled with 204. ✅
- **Input validated.** Query: must be non-empty string, ≤500 chars (both frontend `maxlength` and backend `query.length > 500`). ✅
- **Rate limiting.** Sliding-window limiter (5 req / 60 s per IP) on `/api/recipes/generate`. ✅
- **HTML escaping.** All user-supplied content rendered through `escapeHtml()` in `app.js`. ✅

---

### 3. SIMPLICITY ✅

No over-engineering found. Code stays close to the spec's stated decisions:
- Manual routing in `server.ts` instead of a router library — appropriate for the small route count.
- `parseRecipeJson` does only what's needed: direct parse, then regex extraction fallback.
- Rate limiter is a simple in-memory Map — fine for single-process personal-use scale (as the design acknowledges).

---

### 4. COMPLETENESS ✅

All acceptance criteria from all four capability specs are satisfied. All tasks.md items (1.1–6.2) are implemented.

---

### 5. CONSISTENCY ✅

- `Recipe` type matches the schema in `recipe-generation/spec.md` exactly.
- `RecipeSummary` type matches the `GET /api/recipes` response contract in `recipe-history/spec.md`.
- Frontend `renderRecipe(data, data.id)` consumes the fields emitted by both `POST /generate` and `GET /:id` responses.
- `currentQuery` is correctly populated both from the input field (generate flow) and `data.query` (load from history), enabling "Try a different recipe" in both cases.

---

## Changes Made

### Bug Fix: error message invisible when not on input screen

**File:** `public/index.html`  
**Problem:** `<p id="input-error">` was a child of `#input-section`. When the user is on the recipe or loading screen, `#input-section` has the `hidden` attribute, which causes `display: none` on the entire subtree. Errors triggered by `showError()` inside `loadFromHistory()` and `deleteHistoryItem()` were silently swallowed — the element existed in the DOM but was inside a hidden parent.  
**Fix:** Moved `<p id="input-error" hidden></p>` out of `#input-section` to a sibling position inside `<main>`, between the loading and recipe sections. It is now always in the render tree regardless of which section is active.

**File:** `public/style.css`  
**Change:** Added `margin-top: 0.75rem` to `#input-error` to give appropriate spacing when the error appears below the loading spinner or recipe card.

**Impact:** No behaviour change for the happy path. Error messages from history load failures and delete failures are now visible to the user regardless of which section is shown. All 17 tests continue to pass.
