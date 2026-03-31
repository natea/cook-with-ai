## ADDED Requirements

### Requirement: AI recipe generation via API
The system SHALL expose `POST /api/recipes/generate` accepting `{ query: string }`.
The endpoint SHALL call an OpenRouter free model with a system prompt that instructs it to return a JSON recipe object with the following structure:
- `title` (string): Name of the dish
- `servings` (number): Number of servings
- `prepTime` (string): Preparation time (e.g., "15 min")
- `cookTime` (string): Cooking time (e.g., "30 min")
- `difficulty` (string): "beginner" | "intermediate" | "advanced"
- `ingredients` (array of `{ item: string, amount: string }`): Ingredients with quantities
- `steps` (array of `{ instruction: string, duration?: string, tip?: string }`): Numbered steps with optional timing and technique tips
- `description` (string): 1-2 sentence description of the dish

The endpoint SHALL return the generated recipe as JSON with HTTP 201.

#### Scenario: Successful generation from ingredients
- **WHEN** a POST request is sent with `{ "query": "chicken, garlic, lemon" }`
- **THEN** the system SHALL return HTTP 201 with a valid recipe JSON containing title, ingredients, and steps

#### Scenario: Successful generation from dish name
- **WHEN** a POST request is sent with `{ "query": "mushroom risotto" }`
- **THEN** the system SHALL return HTTP 201 with a recipe for mushroom risotto

#### Scenario: Empty query rejected
- **WHEN** a POST request is sent with `{ "query": "" }`
- **THEN** the system SHALL return HTTP 400 with an error message

#### Scenario: AI model failure
- **WHEN** the OpenRouter API call fails or returns unparseable content
- **THEN** the system SHALL return HTTP 502 with a user-friendly error message suggesting to try again

### Requirement: Recipe saved on generation
The system SHALL automatically save every successfully generated recipe to the database with its full JSON content and a timestamp.

#### Scenario: Generated recipe persisted
- **WHEN** a recipe is successfully generated
- **THEN** the recipe SHALL be stored in SQLite and appear in the recipe history
