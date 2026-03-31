## ADDED Requirements

### Requirement: List saved recipes
The system SHALL expose `GET /api/recipes` returning a JSON array of saved recipes, sorted by creation date (newest first). Each entry SHALL include `id`, `title`, `description`, `difficulty`, `createdAt`.

#### Scenario: Fetch recipe history
- **WHEN** a GET request is sent to `/api/recipes`
- **THEN** the system SHALL return HTTP 200 with an array of recipe summaries

#### Scenario: Empty history
- **WHEN** no recipes have been generated yet
- **THEN** the system SHALL return HTTP 200 with an empty array

### Requirement: View a saved recipe
The system SHALL expose `GET /api/recipes/:id` returning the full recipe JSON for a specific saved recipe.

#### Scenario: Fetch existing recipe
- **WHEN** a GET request is sent to `/api/recipes/1` and recipe 1 exists
- **THEN** the system SHALL return HTTP 200 with the full recipe object

#### Scenario: Fetch nonexistent recipe
- **WHEN** a GET request is sent to `/api/recipes/9999` which does not exist
- **THEN** the system SHALL return HTTP 404

### Requirement: Recipe history sidebar
The system SHALL display a history section showing previously generated recipes as a compact list with title, difficulty badge, and relative date. Clicking a history item SHALL load that recipe into the main display.

#### Scenario: Load recipe from history
- **WHEN** user clicks on "Mushroom Risotto" in the history list
- **THEN** the main view SHALL display the full saved recipe with all steps and ingredients

### Requirement: Delete a saved recipe
The system SHALL expose `DELETE /api/recipes/:id` to remove a recipe from history.

#### Scenario: Delete existing recipe
- **WHEN** a DELETE request is sent to `/api/recipes/1`
- **THEN** the system SHALL return HTTP 204 and the recipe SHALL no longer appear in history
