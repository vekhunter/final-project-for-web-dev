const $ = id => document.getElementById(id);
const id = new URLSearchParams(window.location.search).get("id");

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
    const image = document.createElement("img");
    image.src = `/api/image?url=${encodeURIComponent(game.background_image)}`;
    image.alt = `${game.name} cover`;
    image.addEventListener("error", () => image.remove());
    $("details-cover").append(image);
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
    const response = await fetch(`/api/game?id=${encodeURIComponent(id)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load this game.");
    show(data);
  } catch (error) {
    $("details-status").textContent = error.message;
  }
}

load();
