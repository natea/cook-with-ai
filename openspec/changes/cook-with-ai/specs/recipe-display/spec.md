## ADDED Requirements

### Requirement: Recipe card display
The system SHALL render a generated recipe as a card showing:
- Title and description
- Servings, prep time, cook time, and difficulty badge
- Ingredient checklist (users can check off ingredients they have)
- Numbered steps with instruction text, optional duration badge, and optional tip callout

#### Scenario: Full recipe rendered
- **WHEN** a recipe with 3 ingredients and 5 steps is generated
- **THEN** the system SHALL display the title, metadata, 3 ingredient items with checkboxes, and 5 numbered steps

#### Scenario: Step with timing and tip
- **WHEN** a step has `duration: "5 min"` and `tip: "Don't stir too often — let it develop a crust"`
- **THEN** the step SHALL display the duration as a badge and the tip in a highlighted callout box

### Requirement: Step progress tracking
The system SHALL allow users to mark steps as completed by clicking on them. Completed steps SHALL be visually dimmed. A progress indicator SHALL show "Step X of Y".

#### Scenario: Marking a step complete
- **WHEN** user clicks on step 2 of a 5-step recipe
- **THEN** step 2 SHALL appear dimmed/checked and the progress SHALL show "Step 2 of 5 complete"

#### Scenario: All steps completed
- **WHEN** all steps are marked complete
- **THEN** the system SHALL display a completion message (e.g., "You did it! Enjoy your meal.")

### Requirement: Regenerate recipe
The system SHALL provide a "Try a different recipe" button that re-sends the same query to generate an alternative recipe.

#### Scenario: Regenerate with same input
- **WHEN** user clicks "Try a different recipe"
- **THEN** the system SHALL show a loading state and generate a new recipe using the same original query
