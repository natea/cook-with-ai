import { Database } from "bun:sqlite";
import type { Recipe, RecipeSummary, SavedRecipe } from "./types.ts";

export function initDB(path: string = "./recipes.db"): Database {
  const db = new Database(path);
  db.run(`
    CREATE TABLE IF NOT EXISTS recipes (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      title       TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      difficulty  TEXT NOT NULL DEFAULT 'beginner',
      query       TEXT NOT NULL,
      recipeJson  TEXT NOT NULL,
      createdAt   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
    )
  `);
  return db;
}

export function saveRecipe(db: Database, query: string, recipe: Recipe): SavedRecipe {
  const stmt = db.prepare(`
    INSERT INTO recipes (title, description, difficulty, query, recipeJson)
    VALUES (?1, ?2, ?3, ?4, ?5)
  `);
  const result = stmt.run(
    recipe.title,
    recipe.description,
    recipe.difficulty,
    query,
    JSON.stringify(recipe)
  );
  const id = result.lastInsertRowid as number;

  const row = db.prepare(`SELECT createdAt FROM recipes WHERE id = ?1`).get(id) as { createdAt: string };

  return {
    id,
    title: recipe.title,
    description: recipe.description,
    difficulty: recipe.difficulty,
    createdAt: row.createdAt,
    query,
    recipe,
  };
}

export function listRecipes(db: Database): RecipeSummary[] {
  const rows = db.prepare(`
    SELECT id, title, description, difficulty, createdAt
    FROM recipes
    ORDER BY createdAt DESC
  `).all() as RecipeSummary[];
  return rows;
}

export function getRecipe(db: Database, id: number): SavedRecipe | null {
  const row = db.prepare(`
    SELECT id, title, description, difficulty, query, recipeJson, createdAt
    FROM recipes
    WHERE id = ?1
  `).get(id) as { id: number; title: string; description: string; difficulty: string; query: string; recipeJson: string; createdAt: string } | null;

  if (!row) return null;

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    difficulty: row.difficulty,
    createdAt: row.createdAt,
    query: row.query,
    recipe: JSON.parse(row.recipeJson) as Recipe,
  };
}

export function deleteRecipe(db: Database, id: number): boolean {
  const result = db.prepare(`DELETE FROM recipes WHERE id = ?1`).run(id);
  return (result.changes as number) > 0;
}
