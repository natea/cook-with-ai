// State
let currentQuery = "";

// ===== Entry Point =====
document.addEventListener("DOMContentLoaded", () => {
  setupExampleChips();
  setupCookButton();
  setupRegenerateButton();
  setupCharCount();
  setupErrorDismiss();
  loadHistory();
});

// ===== Example Chips =====
function setupExampleChips() {
  const chips = document.querySelectorAll(".chip");
  const input = document.getElementById("query-input");
  chips.forEach((chip) => {
    chip.addEventListener("click", () => {
      input.value = chip.textContent;
      input.dispatchEvent(new Event("input"));
      input.focus();
    });
  });
}

// ===== Cook Button =====
function setCookButtonLoading(isLoading) {
  const btn = document.getElementById("cook-btn");
  btn.disabled = isLoading;
  btn.textContent = isLoading ? "Cooking…" : "Cook";
}

function setupCookButton() {
  const btn = document.getElementById("cook-btn");
  btn.addEventListener("click", () => {
    const query = document.getElementById("query-input").value.trim();
    if (!query) {
      showError("Please enter ingredients or a dish name.");
      return;
    }
    generateRecipeFlow(query);
  });
}

// ===== Regenerate Button =====
function setupRegenerateButton() {
  const btn = document.getElementById("regenerate-btn");
  btn.addEventListener("click", () => {
    if (currentQuery) {
      generateRecipeFlow(currentQuery);
    }
  });
}

// ===== Char Count =====
function setupCharCount() {
  const input = document.getElementById("query-input");
  const counter = document.getElementById("char-count");
  input.addEventListener("input", () => {
    const len = input.value.length;
    counter.textContent = `${len} / 500`;
    counter.classList.toggle("warn", len > 400);
  });
}

// ===== Loading Messages =====
const LOADING_MESSAGES = [
  "Generating your recipe…",
  "Picking the best ingredients…",
  "Writing step-by-step instructions…",
  "Adding technique tips…",
  "Almost ready…",
];

let loadingMsgTimer = null;

function startLoadingMessages() {
  const p = document.querySelector("#loading-section p");
  let i = 0;
  p.textContent = LOADING_MESSAGES[0];
  loadingMsgTimer = setInterval(() => {
    i = (i + 1) % LOADING_MESSAGES.length;
    p.textContent = LOADING_MESSAGES[i];
  }, 2200);
}

function stopLoadingMessages() {
  clearInterval(loadingMsgTimer);
  loadingMsgTimer = null;
}

// ===== Recipe Generation Flow =====
async function generateRecipeFlow(query) {
  currentQuery = query;
  clearError();
  setCookButtonLoading(true);
  startLoadingMessages();
  showSection("loading");

  try {
    const res = await fetch("/api/recipes/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });

    const data = await res.json();

    if (!res.ok) {
      showSection("input");
      showError(data.error ?? "Something went wrong. Please try again.");
      return;
    }

    renderRecipe(data, data.id);
    showSection("recipe");
    loadHistory();
  } catch {
    showSection("input");
    showError("Network error. Please check your connection and try again.");
  } finally {
    stopLoadingMessages();
    setCookButtonLoading(false);
  }
}

// ===== Recipe Rendering =====
function renderRecipe(recipe, id) {
  const card = document.getElementById("recipe-card");

  const totalSteps = recipe.steps.length;

  card.innerHTML = `
    <h2 class="recipe-title">${escapeHtml(recipe.title)}</h2>
    <p class="recipe-description">${escapeHtml(recipe.description)}</p>

    <div class="recipe-meta">
      <span class="meta-badge">🍽️ ${recipe.servings} servings</span>
      <span class="meta-badge">⏱️ Prep: ${escapeHtml(recipe.prepTime)}</span>
      <span class="meta-badge">🔥 Cook: ${escapeHtml(recipe.cookTime)}</span>
      <span class="difficulty-badge ${escapeHtml(recipe.difficulty)}">${escapeHtml(recipe.difficulty)}</span>
    </div>

    <h3 class="recipe-section-title">Ingredients</h3>
    <ul class="ingredients-list">
      ${recipe.ingredients.map((ing, i) => `
        <li class="ingredient-item">
          <input type="checkbox" id="ing-${id}-${i}" />
          <label for="ing-${id}-${i}">${escapeHtml(ing.amount)} ${escapeHtml(ing.item)}</label>
        </li>
      `).join("")}
    </ul>

    <h3 class="recipe-section-title">Steps</h3>

    <div class="progress-bar-wrap">
      <p class="progress-indicator" id="progress-text">Step 0 of ${totalSteps} complete</p>
      <div class="progress-bar">
        <div class="progress-bar-fill" id="progress-fill" style="width: 0%"></div>
      </div>
    </div>

    <ol class="steps-list">
      ${recipe.steps.map((step, i) => `
        <li class="step" data-step="${i}">
          <span class="step-number" data-num="${i + 1}">${i + 1}</span>
          <div class="step-content">
            <p class="step-instruction">${escapeHtml(step.instruction)}</p>
            ${step.duration ? `<span class="step-duration">⏱ ${escapeHtml(step.duration)}</span>` : ""}
            ${step.tip ? `<div class="tip-callout">${escapeHtml(step.tip)}</div>` : ""}
          </div>
        </li>
      `).join("")}
    </ol>

    <div class="completion-message" id="completion-msg" hidden>
      🎉 You did it! Enjoy your meal.
    </div>
  `;

  setupStepTracking(totalSteps);
}

// ===== Step Progress Tracking =====
function setupStepTracking(totalSteps) {
  const steps = document.querySelectorAll(".step");
  const progressText = document.getElementById("progress-text");
  const progressFill = document.getElementById("progress-fill");
  const completionMsg = document.getElementById("completion-msg");

  function updateProgress() {
    const completed = document.querySelectorAll(".step.completed").length;
    progressText.textContent = `Step ${completed} of ${totalSteps} complete`;
    progressFill.style.width = totalSteps > 0 ? `${(completed / totalSteps) * 100}%` : "0%";

    if (completed === totalSteps && totalSteps > 0) {
      completionMsg.removeAttribute("hidden");
    } else {
      completionMsg.setAttribute("hidden", "");
    }
  }

  steps.forEach((step) => {
    step.addEventListener("click", () => {
      step.classList.toggle("completed");
      const numEl = step.querySelector(".step-number");
      numEl.textContent = step.classList.contains("completed") ? "✓" : numEl.dataset.num;
      updateProgress();
    });
  });
}

// ===== History =====
async function loadHistory() {
  const list = document.getElementById("history-list");
  list.innerHTML = `<li class="history-empty">Loading…</li>`;

  try {
    const res = await fetch("/api/recipes");
    const summaries = await res.json();

    list.innerHTML = "";

    if (!summaries.length) {
      list.innerHTML = `<li class="history-empty">Generate your first recipe above!</li>`;
      return;
    }

    summaries.forEach((summary) => {
      list.appendChild(renderHistoryItem(summary));
    });
  } catch {
    list.innerHTML = `<li class="history-empty">Failed to load history</li>`;
  }
}

function renderHistoryItem(summary) {
  const li = document.createElement("li");

  const difficultyClass = summary.difficulty ?? "beginner";

  li.innerHTML = `
    <span class="history-item-title">${escapeHtml(summary.title)}</span>
    <div class="history-item-meta">
      <span class="difficulty-badge ${escapeHtml(difficultyClass)}" style="font-size:0.7rem;padding:0.15rem 0.5rem;">${escapeHtml(difficultyClass)}</span>
      <span class="history-item-date">${relativeDate(summary.createdAt)}</span>
      <button class="history-delete-btn" title="Delete">✕</button>
    </div>
  `;

  li.querySelector(".history-item-title").addEventListener("click", () => {
    loadFromHistory(summary.id);
  });

  li.querySelector(".history-delete-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    deleteHistoryItem(summary.id);
  });

  return li;
}

async function loadFromHistory(id) {
  try {
    const res = await fetch(`/api/recipes/${id}`);
    if (!res.ok) {
      showError("Could not load recipe.");
      return;
    }
    const data = await res.json();
    currentQuery = data.query ?? "";
    renderRecipe(data, data.id);
    showSection("recipe");
  } catch {
    showError("Network error loading recipe.");
  }
}

async function deleteHistoryItem(id) {
  try {
    await fetch(`/api/recipes/${id}`, { method: "DELETE" });
    loadHistory();
  } catch {
    showError("Failed to delete recipe.");
  }
}

// ===== Section Visibility =====
function showSection(name) {
  const sections = {
    input: document.getElementById("input-section"),
    loading: document.getElementById("loading-section"),
    recipe: document.getElementById("recipe-section"),
  };

  for (const [key, el] of Object.entries(sections)) {
    el.classList.toggle("active", key === name);
  }
}

// ===== Error Display =====
let errorTimer = null;

function showError(msg) {
  const el = document.getElementById("input-error");
  el.querySelector(".error-text").textContent = msg;
  el.classList.add("visible");
  clearTimeout(errorTimer);
  errorTimer = setTimeout(clearError, 8000);
}

function clearError() {
  clearTimeout(errorTimer);
  document.getElementById("input-error").classList.remove("visible");
}

function setupErrorDismiss() {
  document.getElementById("error-dismiss").addEventListener("click", clearError);
}

// ===== Relative Date =====
function relativeDate(isoStr) {
  const now = Date.now();
  const then = new Date(isoStr).getTime();
  const diff = Math.floor((now - then) / 1000);

  if (diff < 60) return "just now";
  if (diff < 3600) {
    const m = Math.floor(diff / 60);
    return `${m} minute${m !== 1 ? "s" : ""} ago`;
  }
  if (diff < 86400) {
    const h = Math.floor(diff / 3600);
    return `${h} hour${h !== 1 ? "s" : ""} ago`;
  }
  if (diff < 172800) return "yesterday";
  const d = Math.floor(diff / 86400);
  return `${d} days ago`;
}

// ===== HTML Escape =====
function escapeHtml(str) {
  if (typeof str !== "string") return String(str ?? "");
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}