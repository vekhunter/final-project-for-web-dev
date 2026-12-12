const $ = id => document.getElementById(id);
const id = new URLSearchParams(window.location.search).get("id");
const RAWG_API_KEY = "af381e58e787457c812656191bbc1f46";
const RAWG_API_BASE = "https://api.rawg.io/api";

// Handle back link
document.addEventListener("DOMContentLoaded", () => {
  const backLink = document.getElementById("back-link");
  if (backLink) {
    backLink.addEventListener("click", (e) => {
      e.preventDefault();
      window.history.back();
    });
  }
});

function getImageUrl(url) {
  if (!url) return null;
  try {
    const imageUrl = new URL(url);
    if (imageUrl.protocol === "http:") imageUrl.protocol = "https:";
    if (imageUrl.hostname !== "media.rawg.io" && imageUrl.hostname !== "media.rawg.com") return null;
    return imageUrl.href;
  } catch {
    return null;
  }
}

function show(game) {
  document.title = `${game.name} - Game details`;
  $("details-title").textContent = game.name;
  const rating = game.rating
    ? `${game.rating} / 5 (${game.ratingsCount ?? 0} ratings)${game.metacritic ? ` · Metacritic ${game.metacritic}` : ""}`
    : "Not rated yet";
  $("details-rating").textContent = rating;
  $("details-released").textContent = game.released || "Unknown";
  $("details-genres").textContent = game.genres.join(", ") || "Not listed";
  $("details-platforms").textContent = game.platforms.join(", ") || "Not listed";
  $("details-description").textContent = game.description || "No description available.";
  if (game.background_image && /^https?:\/\//i.test(game.background_image)) {
    const imageUrl = getImageUrl(game.background_image);
    if (imageUrl) {
      const image = document.createElement("img");
      image.src = imageUrl;
      image.referrerPolicy = "no-referrer";
      image.alt = `${game.name} cover`;
      image.addEventListener("error", () => image.remove());
      $("details-cover").append(image);
    }
  }
  $("details-status").hidden = true;
  $("details").hidden = false;
}

async function load() {
  if (!id || !/^[1-9]\d{0,9}$/.test(id)) {
    $("details-status").textContent = "No game selected. Go back and choose a game.";
    return;
  }
  try {
    const response = await fetch(`${RAWG_API_BASE}/games/${id}?key=${RAWG_API_KEY}`, {
      headers: { "User-Agent": "GameDiscovery/1.0" }
    });
    if (!response.ok) throw new Error("Could not load this game.");
    const game = await response.json();
    show({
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
    });
  } catch (error) {
    $("details-status").textContent = error.message;
  }
}

load();
