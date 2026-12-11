# Game discovery

A webpage for finding games with the RAWG database. Search for games you like
and add them to your list. Recommendations update when you add or remove games.
Selections are saved in your browser and restored when you return.

## Run

1. Install Node.js 18 or newer.
2. Create a `.env` file in this folder containing `RAWG_API_KEY=your-key`.
   Get a key from [RAWG](https://rawg.io/apidocs). The file is ignored by Git.
   Alternatively, set the `RAWG_API_KEY` environment variable.
3. In the VS Code terminal, run `node server.js`.
4. Open [http://localhost:3000](http://localhost:3000).

Keep the terminal running while you use the page. Press Ctrl+C to stop the server.
The server keeps the key out of the browser and sends requests to RAWG.
Open the address above rather than opening `index.html` directly or using Live
Server: searching and recommendations require the project's Node server.

## Project files

- `index.html` and `styles.css`: the page layout and appearance.
- `app.js`: search, selected games, filters, and page interactions.
- `recommendations.js`: ranks games based on the genres you selected.
- `details.html` and `details.js`: the individual game details page.
- `server.js`: serves the website and requests data from RAWG.
- `.env`: stores your API key locally; keep this file private.
- `package.json`: project settings and commands.
- `Tests/app.test.js`: automated checks for recommendations and the server.

Search results support pagination. Recommendations are made from up to 40
popular RAWG games per distinct genre in the selected games. They are ranked by
genre overlap, giving more weight to genres shared by multiple selections.
Selected games are excluded. Games without genres cannot affect the ranking.
Each refresh makes one RAWG request per distinct genre, subject to API limits.

Run the offline checks with `node --test`.
