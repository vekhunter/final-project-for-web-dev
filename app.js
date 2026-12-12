import { genreWeights, rankGames } from "./recommendations.js";

const $ = id => document.getElementById(id);
const STORAGE_KEY = "game-discovery-selected";
const selected = new Map();

function loadSelected() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(saved)) return;
    for (const game of saved) {
      if (Number.isInteger(game?.id) && typeof game.name === "string") selected.set(game.id, game);
    }
  } catch {
    // Unreadable or unavailable storage: start with an empty list.
  }
}

function saveSelected() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...selected.values()]));
  } catch {
    // Storage may be full or blocked; the list still works for this visit.
  }
}

loadSelected();
let searchResults = [];
let searchQuery = "";
let searchPage = 1;
let searchHasNext = false;
let recommendations = [];
let shownRecommendations = 12;
let searchController;
let recommendationController;
const activeFilters = { platform: "", minRating: 0 };

// Returns an error message, or null when the values are acceptable.
function validateFilters(platform, ratingText) {
  const validPlatforms = [...$("platform").options].map(option => option.value);
  if (!validPlatforms.includes(platform)) return "Choose a platform from the list.";
  const text = ratingText.trim();
  if (text === "") return null;
  if (!/^\d+(\.\d+)?$/.test(text)) return "Minimum rating must be a number, like 4 or 3.5.";
  const rating = Number(text);
  if (rating > 5) return "Minimum rating must be between 0 and 5.";
  return null;
}

const RAWG_API_KEY = "af381e58e787457c812656191bbc1f46";
const RAWG_API_BASE = "https://api.rawg.io/api";
const CORS_PROXY = "https://cors-anywhere.herokuapp.com/";

function getImageUrl(url) {
  if (!url) return null;
  // Check if running on GitHub Pages (not localhost)
  if (window.location.hostname.includes("github.io")) {
    return CORS_PROXY + url;
  }
  return url;
}

async function getGames(path, signal) {
  // For GitHub Pages: call RAWG API directly instead of through server
  if (path.startsWith("/api/")) {
    if (path.startsWith("/api/search")) {
      const url = new URL(path, "http://localhost");
      const query = url.searchParams.get("q");
      const page = url.searchParams.get("page") ?? "1";
      const rawgUrl = `${RAWG_API_BASE}/games?search=${encodeURIComponent(query)}&page=${page}&page_size=20&key=${RAWG_API_KEY}`;
      const response = await fetch(rawgUrl, { signal, headers: { "User-Agent": "GameDiscovery/1.0" } });
      if (!response.ok) throw new Error("Could not load games from RAWG.");
      const data = await response.json();
      return { results: data.results, hasNext: Boolean(data.next) };
    } else if (path.startsWith("/api/genre")) {
      const url = new URL(path, "http://localhost");
      const genre = url.searchParams.get("id");
      const platform = url.searchParams.get("platform");
      const params = new URLSearchParams({ genres: genre, ordering: "-added", page_size: "40", key: RAWG_API_KEY });
      if (platform) params.set("parent_platforms", platform);
      const rawgUrl = `${RAWG_API_BASE}/games?${params}`;
      const response = await fetch(rawgUrl, { signal, headers: { "User-Agent": "GameDiscovery/1.0" } });
      if (!response.ok) throw new Error("Could not load games from RAWG.");
      const data = await response.json();
      return { results: data.results, hasNext: Boolean(data.next) };
    } else if (path.startsWith("/api/game")) {
      const url = new URL(path, "http://localhost");
      const id = url.searchParams.get("id");
      const rawgUrl = `${RAWG_API_BASE}/games/${id}?key=${RAWG_API_KEY}`;
      const response = await fetch(rawgUrl, { signal, headers: { "User-Agent": "GameDiscovery/1.0" } });
      if (response.status === 404) throw new Error("Game not found.");
      if (!response.ok) throw new Error("Could not load the game from RAWG.");
      const game = await response.json();
      return {
        id: game.id,
        name: game.name,
        description: game.description_raw ?? "",
        rating: game.rating,
        ratingsCount: game.ratings_count,
        metacritic: game.metacritic,
        released: game.released,
        background_image: game.background_image,
        genres: (game.genres ?? []).map(genre => genre.name),
        platforms: (game.platforms ?? []).map(item => item.platform?.name).filter(Boolean)
      };
    }
  }
  const response = await fetch(path, { signal });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not load games.");
  return data;
}

function card(game) {
  const article = document.createElement("article");
  article.className = "game-card";
  const cover = document.createElement("div");
  cover.className = "cover";
  if (game.background_image && /^https?:\/\//i.test(game.background_image)) {
    const image = document.createElement("img");
    image.src = getImageUrl(game.background_image);
    image.alt = `${game.name} cover`;
    image.loading = "lazy";
    image.addEventListener("error", () => {
      image.remove();
      cover.textContent = "No image";
    });
    cover.append(image);
  } else {
    cover.textContent = "No image";
  }
  const body = document.createElement("div");
  body.className = "card-body";
  const title = document.createElement("h3");
  const link = document.createElement("a");
  link.href = `details.html?id=${encodeURIComponent(game.id)}`;
  link.textContent = game.name || "Untitled game";
  title.append(link);
  const meta = document.createElement("p");
  meta.className = "card-meta";
  const year = game.released?.slice(0, 4) || "Release date unknown";
  const genres = (game.genres ?? []).map(genre => genre.name).join(", ");
  meta.textContent = genres ? `${year} · ${genres}` : year;
  const button = document.createElement("button");
  button.className = "add-button";
  button.type = "button";
  button.disabled = selected.has(game.id);
  button.textContent = button.disabled ? "✓ Added to your list" : "+ Add to your list";
  button.addEventListener("click", () => {
    selected.set(game.id, game);
    updateSelection();
  });
  body.append(title, meta, button);
  article.append(cover, body);
  return article;
}

function renderCards(container, games) {
  container.replaceChildren(...games.map(card));
}

function renderSearch() {
  renderCards($("search-results"), searchResults);
  $("search-page").textContent = `PAGE ${searchPage}`;
  $("previous").disabled = searchPage <= 1;
  $("next").disabled = !searchHasNext;
}

async function search(page) {
  searchController?.abort();
  const controller = new AbortController();
  searchController = controller;
  $("search-section").hidden = false;
  $("search-status").textContent = "Searching RAWG...";
  $("search-results").replaceChildren();
  $("pagination").hidden = true;
  try {
    const params = new URLSearchParams({ q: searchQuery, page: String(page) });
    const data = await getGames(`/api/search?${params}`, controller.signal);
    if (controller.signal.aborted) return;
    searchPage = page;
    searchResults = data.results;
    searchHasNext = data.hasNext;
    $("search-status").textContent = searchResults.length ? "" : "No games found. Try another search.";
    $("pagination").hidden = !searchResults.length && page === 1;
    renderSearch();
  } catch (error) {
    if (error.name === "AbortError") return;
    searchResults = [];
    $("search-status").textContent = error.message;
  }
}

function renderSelected() {
  $("selected-count").textContent = String(selected.size);
  $("selected-empty").hidden = selected.size > 0;
  const items = [...selected.values()].map(game => {
    const item = document.createElement("div");
    item.className = "selected-item";
    const name = document.createElement("span");
    name.textContent = game.name;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Remove ${game.name}`);
    remove.addEventListener("click", () => {
      selected.delete(game.id);
      updateSelection();
    });
    item.append(name, remove);
    return item;
  });
  $("selected-list").replaceChildren(...items);
}

function renderRecommendations() {
  renderCards($("recommendations"), recommendations.slice(0, shownRecommendations));
  $("more").hidden = shownRecommendations >= recommendations.length;
}

async function updateRecommendations() {
  recommendationController?.abort();
  const controller = new AbortController();
  recommendationController = controller;
  recommendations = [];
  shownRecommendations = 12;
  renderRecommendations();
  if (!selected.size) {
    $("recommendation-status").textContent = "Add a game to see recommendations here.";
    return;
  }
  const picks = [...selected.values()];
  const genres = [...genreWeights(picks).keys()];
  if (!genres.length) {
    $("recommendation-status").textContent = "These games have no genre information. Try adding another game.";
    return;
  }
  const filters = { ...activeFilters };
  const filtered = filters.platform || filters.minRating > 0;
  $("recommendation-status").textContent = "Finding games for you...";
  try {
    const platformParam = filters.platform ? `&platform=${filters.platform}` : "";
    const pages = await Promise.all(genres.map(id => getGames(`/api/genre?id=${id}${platformParam}`, controller.signal)));
    if (controller.signal.aborted) return;
    recommendations = rankGames(picks, pages.map(page => page.results))
      .filter(game => (game.rating ?? 0) >= filters.minRating);
    $("recommendation-status").textContent = recommendations.length
      ? "" : filtered
        ? "No recommendations match your filters. Try a lower rating or another platform."
        : "No recommendations found. Try adding other games.";
    renderRecommendations();
  } catch (error) {
    if (error.name === "AbortError") return;
    $("recommendation-status").textContent = error.message;
  }
}

function updateSelection() {
  saveSelected();
  renderSelected();
  renderSearch();
  updateRecommendations();
}

$("search-form").addEventListener("submit", event => {
  event.preventDefault();
  const query = $("search-input").value.trim();
  if (!query) {
    $("search-input").focus();
    return;
  }
  searchQuery = query;
  search(1);
});
$("refine-form").addEventListener("submit", event => {
  event.preventDefault();
  const platform = $("platform").value;
  const ratingText = $("min-rating").value;
  const error = validateFilters(platform, ratingText);
  $("refine-error").textContent = error ?? "";
  $("min-rating").setAttribute("aria-invalid", String(Boolean(error)));
  if (error) {
    $("min-rating").focus();
    return;
  }
  activeFilters.platform = platform;
  activeFilters.minRating = ratingText.trim() === "" ? 0 : Number(ratingText);
  updateRecommendations();
});
$("reset-filters").addEventListener("click", () => {
  $("refine-form").reset();
  $("refine-error").textContent = "";
  $("min-rating").removeAttribute("aria-invalid");
  activeFilters.platform = "";
  activeFilters.minRating = 0;
  updateRecommendations();
});
$("previous").addEventListener("click", () => search(searchPage - 1));
$("next").addEventListener("click", () => search(searchPage + 1));
$("more").addEventListener("click", () => {
  shownRecommendations += 12;
  renderRecommendations();
});
updateSelection();
