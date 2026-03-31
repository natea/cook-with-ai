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
