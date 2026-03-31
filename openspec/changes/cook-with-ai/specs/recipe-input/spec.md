## ADDED Requirements

### Requirement: Freeform cooking query input
The system SHALL provide a text input where users can enter either:
- A list of ingredients they have (e.g., "chicken, rice, garlic, soy sauce")
- A dish name they want to cook (e.g., "beef stew")
- A freeform cooking question (e.g., "something quick with pasta and tomatoes")

The input SHALL accept up to 500 characters.

#### Scenario: User enters ingredients
- **WHEN** user types "chicken thighs, garlic, lemon, olive oil" and clicks "Cook"
- **THEN** the system SHALL send the query to the recipe generation API and show a loading state

#### Scenario: User enters a dish name
- **WHEN** user types "pad thai" and clicks "Cook"
- **THEN** the system SHALL send the query to the recipe generation API

#### Scenario: Empty input rejected
- **WHEN** user clicks "Cook" with an empty input field
- **THEN** the system SHALL display a validation error and NOT call the API

### Requirement: Example prompts
The system SHALL display 3-4 clickable example prompts below the input to help users get started (e.g., "Quick weeknight pasta", "I have eggs, cheese, and spinach", "Beginner-friendly stir fry").

#### Scenario: Clicking an example fills the input
- **WHEN** user clicks an example prompt
- **THEN** the input field SHALL be populated with that text and the user can edit or submit it
