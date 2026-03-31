## Why

Learning to cook is intimidating — recipes assume existing knowledge, grocery lists don't match what's in your fridge, and technique tips are scattered across blogs and videos. An AI cooking assistant that adapts to what you have on hand and walks you through each step with timing and technique can make cooking accessible to anyone.

## What Changes

- Add an ingredient/dish input interface where users describe what they have or want to cook
- Add AI-powered recipe generation using OpenRouter free models that produces structured recipes
- Add step-by-step instruction view with per-step timing, technique tips, and progress tracking
- Add recipe history so users can revisit past generations
- Add a simple REST API + server-side AI integration

## Capabilities

### New Capabilities
- `recipe-input`: Interface for entering ingredients on hand or naming a dish. Supports freeform text input with example prompts. Sends query to backend for AI generation.
- `recipe-generation`: Backend AI integration via OpenRouter. Takes user input, constructs a cooking-focused prompt, returns a structured recipe (title, servings, prep/cook time, ingredients list, numbered steps with timing and tips).
- `recipe-display`: Renders the generated recipe in a readable, interactive format. Shows ingredient checklist, step-by-step instructions with timers, and technique callouts. Tracks which steps are completed.
- `recipe-history`: Saves generated recipes to SQLite. Users can browse and reload past recipes from a history sidebar/list.

### Modified Capabilities
<!-- Greenfield app — no existing capabilities -->

## Impact

- New Bun + TypeScript web application
- OpenRouter API integration for AI (free models, API key required)
- SQLite for recipe history persistence
- Single-process deployment serving API + static assets
