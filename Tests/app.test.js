import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.js";
import { genreWeights, rankGames } from "../recommendations.js";

test("recommendations combine preferences, exclude picks, and remove duplicates", () => {
  const selected = [
    { id: 1, genres: [{ id: 10 }, { id: 20 }] },
    { id: 2, genres: [{ id: 10 }] }
  ];
  const games = [
    { id: 1, genres: [{ id: 10 }] },
    { id: 3, genres: [{ id: 20 }] },
    { id: 4, genres: [{ id: 10 }] },
    { id: 5, genres: [{ id: 10 }, { id: 20 }] }
  ];
  assert.equal(genreWeights(selected).get(10), 2);
  assert.deepEqual(rankGames(selected, [games, [games[2]]]).map(game => game.id), [5, 4, 3]);
  assert.deepEqual(rankGames([selected[1]], [games]).map(game => game.id), [1, 4, 5, 3]);
  assert.equal(genreWeights([{ id: 8 }]).size, 0);
});

test("server validates input and proxies RAWG without exposing the key", async t => {
  let upstream;
  const server = createApp("private-key", async url => {
    upstream = new URL(url);
    return { ok: true, json: async () => ({ next: "next", results: [{ id: 1, name: "Game" }] }) };
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;

  const response = await fetch(`${base}/api/search?q=role%20playing%20%26%20more&page=2`);
  const data = await response.json();
  assert.equal(upstream.searchParams.get("search"), "role playing & more");
  assert.equal(upstream.searchParams.get("page"), "2");
  assert.equal(data.hasNext, true);
  assert.equal(JSON.stringify(data).includes("private-key"), false);
  assert.equal((await fetch(`${base}/api/genre?id=invalid`)).status, 400);
  assert.equal((await fetch(`${base}/.env`)).status, 404);
  await fetch(`${base}/api/genre?id=10`);
  assert.equal(upstream.searchParams.get("genres"), "10");
  assert.equal(upstream.searchParams.get("parent_platforms"), null);
  await fetch(`${base}/api/genre?id=10&platform=7`);
  assert.equal(upstream.searchParams.get("parent_platforms"), "7");
  assert.equal((await fetch(`${base}/api/genre?id=10&platform=x`)).status, 400);
});

test("image proxy only fetches RAWG images", async t => {
  let requested;
  const server = createApp("private-key", async url => {
    requested = String(url);
    return { ok: true, headers: new Headers({ "content-type": "image/jpeg" }), arrayBuffer: async () => new Uint8Array([1, 2]).buffer };
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/image?url=`;
  const good = await fetch(base + encodeURIComponent("https://media.rawg.io/media/games/a.jpg"));
  assert.equal(good.status, 200);
  assert.equal(good.headers.get("content-type"), "image/jpeg");
  assert.equal(requested, "https://media.rawg.io/media/games/a.jpg");
  assert.equal((await fetch(base + encodeURIComponent("https://example.com/a.jpg"))).status, 400);
  assert.equal((await fetch(base + encodeURIComponent("http://media.rawg.io/a.jpg"))).status, 400);
});

test("game details are fetched by id and trimmed to the fields the page needs", async t => {
  let requested;
  const server = createApp("private-key", async url => {
    requested = String(url);
    if (requested.includes("/games/404?")) return { ok: false, status: 404 };
    return {
      ok: true,
      json: async () => ({
        id: 7, name: "Game", description_raw: "About", rating: 4.2, ratings_count: 10,
        genres: [{ name: "RPG" }], platforms: [{ platform: { name: "PC" } }], unrelated: "x"
      })
    };
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;

  const data = await (await fetch(`${base}/api/game?id=7`)).json();
  assert.ok(requested.startsWith("https://api.rawg.io/api/games/7?"));
  assert.deepEqual([data.description, data.rating, data.platforms, data.genres], ["About", 4.2, ["PC"], ["RPG"]]);
  assert.equal("unrelated" in data, false);
  assert.equal(JSON.stringify(data).includes("private-key"), false);
  assert.equal((await fetch(`${base}/api/game?id=abc`)).status, 400);
  assert.equal((await fetch(`${base}/api/game?id=404`)).status, 404);
  assert.equal((await fetch(`${base}/details.html`)).status, 200);
});

test("server reports upstream errors without leaking credentials", async t => {
  const server = createApp("private-key", async () => ({ ok: false, status: 401 }));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/search?q=halo`);
  assert.equal(response.status, 502);
  const body = await response.text();
  assert.match(body, /401/);
  assert.doesNotMatch(body, /private-key/);
});
