## 1. Project Setup

- [ ] 1.1 Initialize Bun project with package.json and tsconfig.json
- [ ] 1.2 Create SQLite database schema (recipes table: id, title, description, difficulty, query, recipeJson, createdAt)
- [ ] 1.3 Create database initialization module
- [ ] 1.4 Set up environment variable loading for OPENROUTER_API_KEY

## 2. AI Integration

- [ ] 2.1 Create OpenRouter client module with system prompt for structured recipe JSON output
- [ ] 2.2 Implement recipe JSON parsing with fallback for malformed AI responses
- [ ] 2.3 Implement `POST /api/recipes/generate` — validate input, call AI, parse response, save to DB, return recipe

## 3. Recipe History API

- [ ] 3.1 Implement `GET /api/recipes` — list all saved recipes sorted by createdAt desc
- [ ] 3.2 Implement `GET /api/recipes/:id` — return full recipe JSON or 404
- [ ] 3.3 Implement `DELETE /api/recipes/:id` — remove recipe or 404

## 4. HTTP Server

- [ ] 4.1 Create Bun HTTP server with routing for API endpoints and static file serving
- [ ] 4.2 Add CORS headers and JSON body parsing
- [ ] 4.3 Add basic rate limiting on the generate endpoint

## 5. Frontend

- [ ] 5.1 Create index.html with input section, recipe display area, and history sidebar
- [ ] 5.2 Style with CSS — warm cooking-themed design, mobile-friendly, clean typography
- [ ] 5.3 Implement input form with example prompt chips that populate the input on click
- [ ] 5.4 Implement recipe display — render title, metadata badges, ingredient checklist, numbered steps with timing/tips
- [ ] 5.5 Implement step progress tracking — click to mark complete, show progress indicator, completion message
- [ ] 5.6 Implement "Try a different recipe" button
- [ ] 5.7 Implement recipe history sidebar — fetch from API, render compact list, click to load
- [ ] 5.8 Implement delete button on history items
- [ ] 5.9 Add loading state (spinner/animation) during AI generation
- [ ] 5.10 Add error handling UI for API failures

## 6. Integration Testing

- [ ] 6.1 Write API tests for generate, list, get, delete endpoints
- [ ] 6.2 End-to-end test: generate recipe from query, verify in history, load from history, delete
