# Generated textures

Export staging for block tile PNGs from the running game. To export them, open
the running game in a browser, open the devtools console once the game has
finished loading, and call `game.atlas.downloadTiles()` — the files are then
downloaded (one semantic PNG each, e.g. `grass_top.png`, `stone.png`) into
your downloads folder; move the good ones to `public/generated-textures/tiles/`
or into a texture pack folder under `public/texture-packs/`.

Note: the game loads tiles from the active texture pack under
`public/texture-packs/` at startup, not from this folder. This folder is a
staging area for exports; `tiles.json` here mirrors the current export set.

Filenames are semantic snake_case names derived from `TileIndex`
(see `tiles.json` for the full mapping). Legacy `tile-<index>.png` names are
still accepted as a fallback when loading. Delete a file to go back to
procedural generation for that tile.
