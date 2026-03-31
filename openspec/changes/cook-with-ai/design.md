## Context

A greenfield cooking assistant app. Users input ingredients or dish names, AI generates structured recipes, and the UI walks them through each step. No existing system to integrate with.

## Goals / Non-Goals

**Goals:**
- Fast, mobile-friendly single-page app
- AI generates real, structured recipes (not just chat responses)
- Step-by-step interactive cooking mode with progress tracking
- Recipe history persisted in SQLite
- Works with OpenRouter free models (no paid API required)

**Non-Goals:**
- Meal planning or weekly menu generation
- Nutritional analysis or calorie counting
- Image generation for dishes
- User accounts or auth (localStorage-based identity)
- Shopping list export
- Video or animation guides

## Decisions

### 1. Bun + TypeScript monolith
**Decision:** Single Bun server for API + static files.
**Alternatives:** Next.js (heavy for a single-page flow), Python/FastAPI (user prefers Bun/TS).
**Rationale:** Bun has built-in SQLite, fast HTTP server, minimal deps. One deploy target.

### 2. Structured recipe output via system prompt engineering
**Decision:** Use a detailed system prompt that instructs the AI to return JSON-structured recipes (title, servings, times, ingredients array, steps array with timing/tips).
**Alternatives:** Parse unstructured text (fragile), use function calling (not all free models support it).
**Rationale:** JSON output from a well-crafted prompt is the most reliable approach across free models. Fallback to markdown parsing if JSON fails.

### 3. OpenRouter free models
**Decision:** Use OpenRouter's free tier models (e.g., `meta-llama/llama-3.1-8b-instruct:free`).
**Alternatives:** Direct provider APIs (require individual signups), paid models (cost).
**Rationale:** Single API key, multiple free model options, easy model switching.

### 4. SQLite for recipe history
**Decision:** Store generated recipes in SQLite with full recipe JSON.
**Alternatives:** localStorage only (limited size, no server-side backup), external DB (overkill).
**Rationale:** Recipes can be large JSON. SQLite handles this well, persists across browsers, zero external deps.

### 5. Vanilla HTML/CSS/JS frontend
**Decision:** No framework. Server-rendered HTML with vanilla JS for interactivity.
**Alternatives:** React/Vue (unnecessary for form + recipe display).
**Rationale:** The UI is: input form → loading state → recipe display → history list. No complex state management needed.

## Risks / Trade-offs

- **Free model quality varies** → Mitigation: Structured prompt with examples; fallback parsing; allow user to regenerate.
- **AI may hallucinate recipes** → Acceptable for a learning tool; add disclaimer "AI-generated — verify food safety practices".
- **No streaming** → Simpler implementation. Loading spinner while AI generates. Can add streaming later.
- **Large recipe JSON in SQLite** → Fine for hundreds of recipes. Not a concern at personal-use scale.
