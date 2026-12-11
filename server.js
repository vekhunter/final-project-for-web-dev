import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const staticFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/recommendations.js", ["recommendations.js", "text/javascript; charset=utf-8"]],
  ["/details.html", ["details.html", "text/html; charset=utf-8"]],
  ["/details.js", ["details.js", "text/javascript; charset=utf-8"]]
]);

async function loadKey() {
  if (process.env.RAWG_API_KEY?.trim()) return process.env.RAWG_API_KEY.trim();
  try {
    const contents = await readFile(join(root, ".env"), "utf8");
    const line = contents.split(/\r?\n/).find(item => item.startsWith("RAWG_API_KEY="));
    return line?.slice("RAWG_API_KEY=".length).trim();
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

function json(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

export function createApp(key, fetchRawg = fetch) {
  return createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    if (request.method !== "GET") {
      json(response, 405, { error: "Method not allowed." });
      return;
    }

    if (url.pathname === "/api/game") {
      const id = url.searchParams.get("id") ?? "";
      if (!/^[1-9]\d{0,9}$/.test(id)) {
        json(response, 400, { error: "Invalid game." });
        return;
      }
      try {
        const result = await fetchRawg(`https://api.rawg.io/api/games/${id}?${new URLSearchParams({ key })}`, {
          headers: { "User-Agent": "GameDiscovery/1.0" },
          signal: AbortSignal.timeout(20000)
        });
        if (result.status === 404) {
          json(response, 404, { error: "Game not found." });
          return;
        }
        if (!result.ok) {
          json(response, 502, { error: `RAWG returned HTTP ${result.status}. Check the API key or quota and try again.` });
          return;
        }
        const game = await result.json();
        json(response, 200, {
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
      } catch {
        json(response, 502, { error: "Could not load the game from RAWG. Check your connection and try again." });
      }
      return;
    }

    if (url.pathname === "/api/image") {
      let source;
      try {
        source = new URL(url.searchParams.get("url") ?? "");
      } catch {
        source = null;
      }
      if (!source || source.protocol !== "https:" || source.hostname !== "media.rawg.io") {
        json(response, 400, { error: "Invalid image." });
        return;
      }
      try {
        const result = await fetchRawg(source, { signal: AbortSignal.timeout(20000) });
        const type = result.headers?.get("content-type") ?? "";
        if (!result.ok || !type.startsWith("image/")) {
          json(response, 502, { error: "Could not load the image." });
          return;
        }
        response.writeHead(200, { "Content-Type": type, "Cache-Control": "public, max-age=86400" });
        response.end(Buffer.from(await result.arrayBuffer()));
      } catch {
        json(response, 502, { error: "Could not load the image." });
      }
      return;
    }

    if (url.pathname === "/api/search" || url.pathname === "/api/genre") {
      const params = new URLSearchParams({ key, page_size: url.pathname === "/api/search" ? "20" : "40" });
      if (url.pathname === "/api/search") {
        const query = url.searchParams.get("q")?.trim();
        const page = url.searchParams.get("page") ?? "1";
        if (!query || query.length > 200 || !/^[1-9]\d{0,3}$/.test(page)) {
          json(response, 400, { error: "Enter a search term and a valid page number." });
          return;
        }
        params.set("search", query);
        params.set("page", page);
      } else {
        const genre = url.searchParams.get("id") ?? "";
        if (!/^[1-9]\d{0,9}$/.test(genre)) {
          json(response, 400, { error: "Invalid genre." });
          return;
        }
        params.set("genres", genre);
        params.set("ordering", "-added");
        const platform = url.searchParams.get("platform");
        if (platform) {
          if (!/^[1-9]\d{0,2}$/.test(platform)) {
            json(response, 400, { error: "Invalid platform." });
            return;
          }
          params.set("parent_platforms", platform);
        }
      }

      try {
        const result = await fetchRawg(`https://api.rawg.io/api/games?${params}`, {
          headers: { "User-Agent": "GameDiscovery/1.0" },
          signal: AbortSignal.timeout(20000)
        });
        if (!result.ok) {
          json(response, 502, { error: `RAWG returned HTTP ${result.status}. Check the API key or quota and try again.` });
          return;
        }
        const data = await result.json();
        if (!Array.isArray(data.results)) {
          json(response, 502, { error: "RAWG returned an unexpected response." });
          return;
        }
        json(response, 200, { results: data.results, hasNext: Boolean(data.next) });
      } catch {
        json(response, 502, { error: "Could not load games from RAWG. Check your connection and try again." });
      }
      return;
    }

    const file = staticFiles.get(url.pathname);
    if (!file) {
      json(response, 404, { error: "Not found." });
      return;
    }
    try {
      const content = await readFile(join(root, file[0]));
      response.writeHead(200, { "Content-Type": file[1] });
      response.end(content);
    } catch (error) {
      console.error("Could not read a website file:", error.message);
      json(response, 500, { error: "Could not load the website." });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const key = await loadKey();
    if (!key) {
      console.error("Missing RAWG_API_KEY. Add it to .env or set the environment variable.");
      process.exitCode = 1;
    } else {
      const server = createApp(key);
      server.on("error", error => {
        console.error("Could not start the server:", error.message);
        process.exitCode = 1;
      });
      server.listen(3000, "127.0.0.1", () => console.log("Open http://localhost:3000"));
    }
  } catch (error) {
    console.error("Could not load the API configuration:", error.message);
    process.exitCode = 1;
  }
}
