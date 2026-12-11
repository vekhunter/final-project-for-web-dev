export function genreWeights(selected) {
  const weights = new Map();
  for (const game of selected) {
    for (const genre of new Set((game.genres ?? []).map(item => item.id))) {
      weights.set(genre, (weights.get(genre) ?? 0) + 1);
    }
  }
  return weights;
}

export function rankGames(selected, pages) {
  const weights = genreWeights(selected);
  const selectedIds = new Set(selected.map(game => game.id));
  const candidates = new Map();
  for (const game of pages.flat()) {
    if (!selectedIds.has(game.id) && !candidates.has(game.id)) candidates.set(game.id, game);
  }
  const score = game => [...new Set((game.genres ?? []).map(genre => genre.id))]
    .reduce((sum, id) => sum + (weights.get(id) ?? 0), 0);
  return [...candidates.values()].sort((a, b) => score(b) - score(a));
}
