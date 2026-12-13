# Tests

- `node tests/rules.test.js` — pure rule engine (no dependencies; reads the `Rules` block out of index.html)
- `node tests/behavior.test.js` — loss detection, save quota fallback, streak guard, drag cancel (needs `npm i jsdom`)
- `node tests/integration.test.js` — boots the page, plays every game through the registry, round-trips saves, rejects corrupt ones, and registers a brand-new game with a single `defGame` call to prove nothing else needs editing (needs `npm i jsdom`)

Add `?debug` to the page URL (or `localStorage.gb_debug=1`) to log failures the game otherwise ignores.
