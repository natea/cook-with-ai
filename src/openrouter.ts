import type { Recipe } from "./types.ts";

const SYSTEM_PROMPT = `You are a professional chef and cooking instructor.
When given an ingredient list, a dish name, or a cooking question,
respond ONLY with a valid JSON object — no markdown, no explanation, no code fences.
The JSON must match this exact schema:
{
  "title": string,
  "description": string (1-2 sentences),
  "servings": number,
  "prepTime": string (e.g. "15 min"),
  "cookTime": string (e.g. "30 min"),
  "difficulty": "beginner" | "intermediate" | "advanced",
  "ingredients": [{ "item": string, "amount": string }],
  "steps": [{ "instruction": string, "duration": string?, "tip": string? }]
}
"duration" and "tip" in steps are optional — omit if not applicable.`;

const MODEL = "meta-llama/llama-3.1-8b-instruct:free";
const API_URL = "https://openrouter.ai/api/v1/chat/completions";

export function parseRecipeJson(content: string): Recipe | null {
  // Try direct parse first
  try {
    const parsed = JSON.parse(content) as Recipe;
    if (parsed.title && parsed.ingredients && parsed.steps) {
      return parsed;
    }
  } catch {
    // fall through to regex extraction
  }

  // Try to extract JSON object via regex
  const match = content.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const parsed = JSON.parse(match[0]) as Recipe;
      if (parsed.title && parsed.ingredients && parsed.steps) {
        return parsed;
      }
    } catch {
      // fall through
    }
  }

  return null;
}

export async function generateRecipe(query: string): Promise<Recipe> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not set");
  }

  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: query },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenRouter API error: ${response.status}`);
  }

  const data = await response.json() as { choices: Array<{ message: { content: string } }> };
  const content = data.choices[0]?.message?.content ?? "";

  const recipe = parseRecipeJson(content);
  if (!recipe) {
    throw new Error("AI_PARSE_FAILED");
  }

  return recipe;
}
