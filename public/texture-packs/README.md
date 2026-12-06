# Texture Packs

Each subfolder inside `public/texture-packs/<pack-id>/` is a texture pack containing
16×16 block tile PNGs named after their `TileIndex` entry in snake_case
(e.g. `grass_top.png` for `TileIndex.GrassTop`, `stone.png` for `TileIndex.Stone`).
The full mapping for a pack is listed in its `tiles.json` manifest
(`file` → `tile` → `index`); `TileIndex.ts` is the source of truth and the
manifest must match it (enforced by `tests/rendering/TileAssets.test.ts`).

Legacy numbered names (`tile-000.png` … `tile-050.png`) are still loaded as a
fallback for older custom packs, but new packs should use semantic names.

## Built-in packs

- **`default/`** — Original Caveria 16×16 block textures (all 51 tiles, see `tiles.json`), with procedural fallback for any missing tile.
- **`ocd/`** — Minimalist crisp geometric 16×16 textures inspired by the classic oCd pack (all 51 tiles, see `tiles.json`).

## Adding a custom texture pack

1. Create a new folder under `public/texture-packs/<your-pack-id>/`.
2. Add any semantic tile PNGs you want to override (e.g. `grass_top.png`, `stone.png`; missing tiles automatically fall back to procedural generation). You can export the current atlas tiles from the browser devtools console with `game.atlas.downloadTiles()`.
3. Register the pack in `public/texture-packs/packs.json`:
   ```json
   {
     "id": "my-pack",
     "name": "My Pack",
     "description": "Custom block textures"
   }
   ```
4. Select it in-game under **Options → Texture Pack**.

## Mob surfaces

Mobs use their existing models and colors with pack-specific pixel surfaces. Default uses
organic grain, while oCd uses cleaner geometric shading. Changes apply to existing and new
mobs immediately, and hurt flashes and animations retain their original colors and behavior.

Custom packs can override individual mob surfaces with `mobs.json` in the pack root, e.g.:

```json
{ "mobs": ["chicken", "sheep", "cave-crawler"] }
```

Place each named PNG in `mobs/<species-id>.png` (for example `mobs/chicken.png`). A square,
opaque 16×16 grayscale texture is recommended: it repeats on a mob's individual box faces and
is multiplied by the model's existing colors, rather than using Minecraft's skin UV layout.
Unlisted or missing images fall back to the default procedural surface; existing block-only
packs remain compatible. Valid IDs include chicken, sheep, rabbit, polar-bear, camel, lizard,
scorpion, snake, vulture, cave-crawler, crystal-mite, wanderer, and vault-sentinel.
