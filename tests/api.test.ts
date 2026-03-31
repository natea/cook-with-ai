import { describe, test, expect, beforeAll, afterAll, mock } from "bun:test";
import type { Recipe } from "../src/types.ts";

const MOCK_RECIPE: Recipe = {
  title: "Test Pasta",
  description: "A delicious test pasta.",
  servings: 2,
  prepTime: "10 min",
  cookTime: "20 min",
  difficulty: "beginner",
  ingredients: [
    { item: "spaghetti", amount: "200g" },
    { item: "tomato sauce", amount: "1 cup" },
  ],
  steps: [
    { instruction: "Boil water.", duration: "5 min" },
    { instruction: "Cook pasta.", tip: "Salt the water." },
    { instruction: "Serve hot." },
  ],
};

// Mock must be registered before any imports that depend on it
mock.module("../src/openrouter.ts", () => ({
  generateRecipe: async (_query: string) => MOCK_RECIPE,
  parseRecipeJson: (content: string) => {
    try {
      return JSON.parse(content) as Recipe;
    } catch {
      return null;
    }
  },
}));

const TEST_PORT = 3099;
const BASE = `http://localhost:${TEST_PORT}`;

let server: ReturnType<typeof Bun.serve>;

beforeAll(async () => {
  const { initDB } = await import("../src/db.ts");
  const { createServer } = await import("../src/server.ts");

  const testDb = initDB(":memory:");
  server = createServer(testDb, TEST_PORT);
  // Give server a moment to bind
  await new Promise((resolve) => setTimeout(resolve, 50));
});

afterAll(() => {
  server?.stop();
});

describe("POST /api/recipes/generate", () => {
  test("rejects empty query with 400", async () => {
    const res = await fetch(`${BASE}/api/recipes/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "" }),
    });
    expect(res.status).toBe(400);
    const body = await res.json() as { error: string };
    expect(body.error).toBeTruthy();
  });

  test("rejects whitespace-only query with 400", async () => {
    const res = await fetch(`${BASE}/api/recipes/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "   " }),
    });
    expect(res.status).toBe(400);
  });

  test("rejects query longer than 500 chars with 400", async () => {
    const res = await fetch(`${BASE}/api/recipes/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "a".repeat(501) }),
    });
    expect(res.status).toBe(400);
    const body = await res.json() as { error: string };
    expect(body.error).toMatch(/too long/i);
  });

  test("generates recipe and returns 201 with id", async () => {
    const res = await fetch(`${BASE}/api/recipes/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "pasta" }),
    });
    expect(res.status).toBe(201);
    const body = await res.json() as Recipe & { id: number };
    expect(body.id).toBeGreaterThan(0);
    expect(body.title).toBe("Test Pasta");
    expect(body.ingredients).toHaveLength(2);
    expect(body.steps).toHaveLength(3);
  });
});

describe("GET /api/recipes", () => {
  test("returns 200 with array", async () => {
    const res = await fetch(`${BASE}/api/recipes`);
    expect(res.status).toBe(200);
    const body = await res.json() as unknown[];
    expect(Array.isArray(body)).toBe(true);
  });

  test("contains generated recipe title after generate", async () => {
    // Generate a recipe first
    await fetch(`${BASE}/api/recipes/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "test dish for list" }),
    });

    const res = await fetch(`${BASE}/api/recipes`);
    expect(res.status).toBe(200);
    const body = await res.json() as Array<{ title: string }>;
    const titles = body.map((r) => r.title);
    expect(titles).toContain("Test Pasta");
  });
});

describe("GET /api/recipes/:id", () => {
  test("returns 200 with full recipe for existing id", async () => {
    const genRes = await fetch(`${BASE}/api/recipes/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "for get test" }),
    });
    const generated = await genRes.json() as { id: number };
    const id = generated.id;

    const res = await fetch(`${BASE}/api/recipes/${id}`);
    expect(res.status).toBe(200);
    const body = await res.json() as { id: number; title: string; ingredients: unknown[]; steps: unknown[] };
    expect(body.id).toBe(id);
    expect(body.title).toBe("Test Pasta");
    expect(Array.isArray(body.ingredients)).toBe(true);
    expect(Array.isArray(body.steps)).toBe(true);
  });

  test("returns 404 for nonexistent id", async () => {
    const res = await fetch(`${BASE}/api/recipes/9999`);
    expect(res.status).toBe(404);
  });
});

describe("DELETE /api/recipes/:id", () => {
  test("returns 204 for existing id", async () => {
    const genRes = await fetch(`${BASE}/api/recipes/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "to be deleted" }),
    });
    const generated = await genRes.json() as { id: number };
    const id = generated.id;

    const res = await fetch(`${BASE}/api/recipes/${id}`, { method: "DELETE" });
    expect(res.status).toBe(204);
  });

  test("returns 404 for nonexistent id", async () => {
    const res = await fetch(`${BASE}/api/recipes/9999`, { method: "DELETE" });
    expect(res.status).toBe(404);
  });
});

describe("E2E: generate → list → get → delete", () => {
  test("full lifecycle", async () => {
    // Generate
    const genRes = await fetch(`${BASE}/api/recipes/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "e2e lifecycle test" }),
    });
    expect(genRes.status).toBe(201);
    const generated = await genRes.json() as { id: number; title: string };
    const id = generated.id;
    expect(generated.title).toBe("Test Pasta");

    // List → contains it
    const listRes = await fetch(`${BASE}/api/recipes`);
    const list = await listRes.json() as Array<{ id: number }>;
    expect(list.some((r) => r.id === id)).toBe(true);

    // Get → full recipe
    const getRes = await fetch(`${BASE}/api/recipes/${id}`);
    expect(getRes.status).toBe(200);
    const got = await getRes.json() as { id: number; title: string };
    expect(got.id).toBe(id);
    expect(got.title).toBe("Test Pasta");

    // Delete
    const delRes = await fetch(`${BASE}/api/recipes/${id}`, { method: "DELETE" });
    expect(delRes.status).toBe(204);

    // Get → 404
    const afterDel = await fetch(`${BASE}/api/recipes/${id}`);
    expect(afterDel.status).toBe(404);

    // List → no longer contains it
    const listAfter = await fetch(`${BASE}/api/recipes`);
    const listAfterBody = await listAfter.json() as Array<{ id: number }>;
    expect(listAfterBody.some((r) => r.id === id)).toBe(false);
  });
});
