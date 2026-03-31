import { describe, test, expect } from "bun:test";
import { parseRecipeJson } from "../src/openrouter.ts";
import type { Recipe } from "../src/types.ts";

const VALID_RECIPE: Recipe = {
  title: "Classic Pasta",
  description: "A simple and delicious pasta dish.",
  servings: 2,
  prepTime: "10 min",
  cookTime: "20 min",
  difficulty: "beginner",
  ingredients: [
    { item: "spaghetti", amount: "200g" },
    { item: "tomato sauce", amount: "1 cup" },
  ],
  steps: [
    { instruction: "Boil water in a large pot.", duration: "5 min" },
    { instruction: "Cook pasta until al dente.", duration: "10 min", tip: "Salt the water generously." },
    { instruction: "Mix with sauce and serve." },
  ],
};

describe("parseRecipeJson", () => {
  test("parses valid clean JSON", () => {
    const content = JSON.stringify(VALID_RECIPE);
    const result = parseRecipeJson(content);
    expect(result).not.toBeNull();
    expect(result!.title).toBe("Classic Pasta");
    expect(result!.ingredients).toHaveLength(2);
    expect(result!.steps).toHaveLength(3);
  });

  test("extracts JSON wrapped in markdown code fences", () => {
    const content = "```json\n" + JSON.stringify(VALID_RECIPE) + "\n```";
    const result = parseRecipeJson(content);
    expect(result).not.toBeNull();
    expect(result!.title).toBe("Classic Pasta");
  });

  test("extracts JSON prefixed with prose", () => {
    const content = "Here is your recipe:\n" + JSON.stringify(VALID_RECIPE);
    const result = parseRecipeJson(content);
    expect(result).not.toBeNull();
    expect(result!.title).toBe("Classic Pasta");
  });

  test("parses recipe without optional step fields", () => {
    const minimalRecipe: Recipe = {
      title: "Simple Salad",
      description: "A fresh salad.",
      servings: 1,
      prepTime: "5 min",
      cookTime: "0 min",
      difficulty: "beginner",
      ingredients: [{ item: "lettuce", amount: "1 head" }],
      steps: [{ instruction: "Wash and chop lettuce." }],
    };
    const content = JSON.stringify(minimalRecipe);
    const result = parseRecipeJson(content);
    expect(result).not.toBeNull();
    expect(result!.steps[0].duration).toBeUndefined();
    expect(result!.steps[0].tip).toBeUndefined();
  });

  test("returns null for completely invalid content", () => {
    const result = parseRecipeJson("Sorry, I can't help with that.");
    expect(result).toBeNull();
  });

  test("returns null for empty string", () => {
    const result = parseRecipeJson("");
    expect(result).toBeNull();
  });
});
