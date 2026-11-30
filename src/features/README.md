# World feature profiles

Feature profiles are saved per world because mob availability and gameplay rules affect world identity. `WorldFeatureProfile` is versioned independently from the broader save format; saves without a profile normalize to the current default profile. Profile v2 added mechanics; v3 added water survival; v4 added per-world surface and cavern biome selections; v5 added optional weather; v6 added optional fishing; v7 added optional farming; v8 added beds, sleep, and bed respawn; v9 added hunger and exhaustion; v10 added air survival; v11 added fall damage; v12 added optional surface wildlife, cavern creatures, day/night, and combat/armor rules; v13 added optional crafting/smelting, chest storage, and Creative mode access; v14 added status effects, loot drops, and world ambience; v15 added structures; v16 added keep-inventory on death; v17 added advancements; v18 added navigation tools; and v19 adds wanderer trading. Migrations preserve existing choices while enabling newly introduced features by default; versioned new-world URLs make explicit selections unambiguous.

## Design goal: optional systems should be cheap when off

A world option is intended to control both gameplay and the incremental runtime cost of its system. When a substantial optional feature is disabled, avoid importing or constructing its dedicated implementation and do not register its simulation, interaction, rendering, or audio updates. Keep feature behavior in its own module where practical; the `Game` composition root may wire dependencies and register the enabled participant, but avoid spreading feature-specific branches through unrelated systems.

Disabled options must not cause that feature's gameplay side effects. Preserve saved feature state as dormant data rather than deleting it; retaining those snapshots is an intentional memory cost for save compatibility. Prefer retaining compact data over constructing and ticking a disabled subsystem solely to preserve it. Shared infrastructure may remain active when another enabled/core behavior needs it (for example, a clear-weather adapter, contact hazards, or simulation of allowed/existing dropped items). Document such exceptions and their reason instead of claiming a disabled feature is free.

**Compatibility policy:** the current default and Standard Survival preset enable all options, and migrations enable newly introduced rules to preserve established gameplay. The current UX is therefore opt-out, not opt-in. Keep this policy explicit; changing defaults or migration behavior is a product/save-compatibility decision, not a cleanup refactor.

### Current cost notes

Several large systems already follow the deferred-loading pattern: mob packs, temperature, water survival, weather, fishing, farming, beds, and structures are dynamically imported and constructed only when selected. Other rules are lighter gates around shared services and are not fully unloaded: `DayNightCycle` still builds and updates the fixed-day sky; the disabled `StatusEffectManager` remains active for contact hazards and modifier resets, but no longer rebuilds its hidden HUD each frame; `DroppedItemManager` remains active for permitted and already-existing drops, but returns before per-frame target allocation when empty; furnace/chest managers retain dormant snapshots; and `AudioManager` owns an ambience object even when its update participant is omitted. These paths preserve independent gameplay or save state, but still have baseline cost. The `bench/` suite (`npm run bench`) measures CPU cost for chunk generation, lighting, and meshing headlessly in Node, and the URL-gated `?perfCapture` harness (`bench/browser/README.md`) captures browser frame-time and heap during representative play. Captures are informational and machine-specific: off-path claims should cite a capture rather than asserting zero cost, and rendering, GPU, and frame-pacing behavior still needs a real browser profile.

### Extension and acceptance checklist

For each new or changed option:

1. Load and construct substantial feature code only when selected; register no disabled update/input/render/audio callbacks.
2. Keep the enabled behavior behind a feature-owned API and keep neighboring options independent; make required cross-feature dependencies explicit.
3. Define what happens to saved state while disabled. Preserve it inert when required, and avoid unnecessary copies or live managers.
4. Test both enabled and disabled behavior, including construction/registration gates, gameplay side effects, migration defaults, and dormant-state preservation.
5. For costly features, inspect production chunking and measure frame time/heap in a representative browser profile before claiming the off path is zero-cost.

Surface and cavern biome choices are part of world identity and are sent to both synchronous generation and chunk workers. Disabled biomes are excluded from selection and decoration; `Meadows` and `Dripstone Depths` remain as safe baseline biomes if their categories are otherwise empty.

The `desert-wildlife` pack includes Camels, Scorpions, Snakes, Lizards, and Vultures. It and the core `surface-wildlife` (Chickens, Sheep, Rabbits, and Polar Bears) and `cavern-creatures` (Cave Crawlers and Crystal Mites) packs are selected per world and loaded with dynamic imports during asynchronous initialization. Disabled packs are not imported, constructed, or registered. Their saved creature snapshots remain dormant in the save instead of being discarded, so loading an older or re-enabled profile can restore them.

The first optional mechanic is `temperature`, enabled by default. When disabled, its module is not imported, no temperature simulation is constructed or updated, and movement gets no temperature modifier. The temperature HUD, frost/heat overlays, and environmental temperature/heat damage are therefore inactive. Other status effects, including hydration and underwater air drain, remain active; hydration simply stops changing heat-related behavior when temperature is off. Existing worlds keep their temperature choice, and migrated older or profile-less worlds preserve the full-featured default.

`water-survival` is dynamically loaded only when enabled; it gates source-drinking interactions, bottle filling, rain collection, the crosshair water-quality label, and hydration effects from water consumables. When off, bottled-water items are not consumed; Crystal Fish Tonic still heals and grants Water Breathing, and fishing retains its separate quality-based loot rules. The hydration status is ignored in both updates and restored snapshots, without disabling unrelated status effects.

`status-effects` gates all timed buffs and debuffs, including poison, regeneration, hydration, warmth, nausea, antidote immunity, and Water Breathing. Off freezes saved effect durations and preserves their snapshots, hides the effect HUD, ignores new timed effects, and resets their gameplay modifiers. Immediate healing, eating, and antidote removal of saved poison still work; consumables are used normally, but their timed bonuses are ignored. Contact hazards and temperature simulation remain controlled by their own rules. Turning status effects back on resumes any preserved durations.

`fishing` loads the bobber, bite timing, catch selection, splash, and feedback simulation only when enabled. It is independent of `water-survival`: disabling it leaves source-water quality, bottled-water interactions, fish already in inventories, and Water Breathing items unchanged. When off, fishing rods do not cast and fishing visuals do not update.

`farming` loads plot management only when enabled. Off stops tilling, planting, growth, harvesting, drying, and trampling, while saved plot snapshots remain dormant instead of being discarded. World blocks remain editable, and breaking farmland clears a crop block above it. Farming is independent of weather and water survival: rain hydrates crops only when weather is enabled, while nearby water works regardless.

`beds` loads bed placement, sleeping, time skipping, and bed-based respawn only when enabled. Off prevents placing or using beds and respawns at the world spawn; saved bed and respawn snapshots remain dormant. Existing bed blocks can still be broken, which removes both halves, drops one bed, and clears the matching dormant respawn state.

`crafting` controls hand and workbench recipes, Furnace smelting, and Campfire cooking. Off keeps the ordinary inventory and armor screen available but hides and blocks crafting, prevents workstation screens from opening, and skips furnace/campfire processing. Saved furnace contents, fuel, output, and progress remain frozen and are written back unchanged; existing items remain usable as items.

`chest-storage` controls placed chest access. Off prevents opening placed chests and leaves their saved contents dormant, even if the block is broken while storage is disabled. The chest state remains saved for later re-enabling; camel storage continues to work through the shared storage modal.

`creative-mode` controls whether players can switch into Creative with the C key. Off ignores that toggle and restores any saved Creative player as Survival without removing inventory items. Profile-less and pre-v14 worlds enable newly introduced options by default while preserving existing profile selections.

`hunger` controls hunger and saturation drain, exhaustion from actions and movement, starvation damage, sprint restrictions, and the hunger HUD while keeping health and air survival independent. Off preserves saved hunger values, removes exhaustion and starvation, permits sprinting, and uses full-hunger passive regeneration. Food remains consumable for its special effects, but nutrition does not alter the saved hunger values.

`air-survival` controls underwater air depletion, drowning damage, and the air HUD. Off hides the air meter and prevents air loss and drowning damage; water movement and Water Breathing effects remain available. Air is not persisted, so re-enabling the mechanic starts with a full meter.

`day-night` controls world-time progression, celestial motion, and day/night lighting. Off holds a bright fixed daytime, disables time controls and nocturnal behavior, and prevents sleeping; beds can still set a respawn point. The saved world time remains dormant and is preserved. Weather and other environment systems remain independently configurable.

`combat` controls creature attacks against the player, player melee/projectile damage to creatures, and armor protection and wear from combat or falls. Off keeps armor wearable and preserves its environmental set bonuses, while fall damage remains governed by its separate option and other environmental hazards still apply.

`fall-damage` controls impact damage from hard landings. Off prevents fall damage while leaving falling, movement, landing audio, and other damage sources unchanged.

`loot-drops` gates new drops from mined/support-lost blocks, crops, creature deaths, and creature resource interactions such as shearing or eggs. Off does not remove or pause existing dropped entities, and it leaves player-tossed items, fishing catches, recovered arrows, and saved container contents intact. Block edits and creature behavior continue normally.

`world-ambience` controls the environmental soundscape (wind, rain, birds, cave drips, crickets, underwater bubbles, and thunder). Off skips ambient updates and silences these sounds while leaving sound effects, weather simulation, and weather/atmosphere visuals unchanged.

`weather` loads the particle, lightning, and natural-cycle simulation only when enabled. A lightweight clear-sky environment keeps dependent systems coherent without that module: no precipitation, storms, lightning, weather movement penalty, rain-fed crops, or extinguished campfires. Sky exposure and ambient daylight remain available to other systems.

`structures` controls surface ruins and buried vaults stamped during chunk generation. The placer and loot tables are dynamically imported only when selected: the main thread loads them in `initializeOptionalFeatures` before the first chunk is generated, and chunk workers import them per request behind the same flag. Off skips all stamping (terrain regenerates without sites; already-materialized cache snapshots in `ChestManager` persist as ordinary chests). Untouched caches never materialize contents while off, and re-enabling restores their one-time rolls because positions derive from the seed alone. Placement is a pure function of seed and grid cell, so synchronous and worker generation agree regardless of order; see `src/Structures/README.md` for the full contract, loot rules, and residual off-path costs.

`keep-inventory` decides what death costs. On (the default and the behavior of every earlier version), respawning keeps everything the player carried and wore. Off, dying drains the inventory and equipped armor into ground items at the death point and respawn starts empty; the spill uses the `'player'` drop source, so those items appear even while `loot-drops` is off (death drops follow this mechanic alone). The drain is `drainStacks` in `src/gameplay/DeathLoot.ts`, invoked from Game's death callback: a single boolean check with no subsystem loaded or unloaded either way. Spilled items follow the normal session-only dropped-item lifecycle, and the cleared inventory reaches the next autosave like any other inventory change.

`advancements` gates the per-world progression tracker (profile v17). On, Game dynamically imports `src/progression/` and wires four lightweight hooks into systems that already exist: block breaks (`BlockInteractionController.onBlockBroken`), crafting-grid output (`InventoryModal.onCraft`), combat kills (`MobManager.onMobKilled`), and a once-per-second biome probe (`TerrainGen.getBiomeLabelAt`). The typed catalog in `src/progression/Advancements.ts` is append-only — persisted saves reference its IDs — and unlocks raise a toast plus a pause-screen list rendered by `GameOverlayController`. Unlocked IDs live in the save's `advancements` field; while the mechanic is off the tracker module is never imported and a `advancements-disabled-state` snapshot participant retains previously earned IDs as dormant data. Tracking itself is pure bookkeeping in `AdvancementTracker` (no DOM, no world access), unit-tested in `tests/progression/`.

`navigation` gates the exploration HUD in `src/navigation/NavigationHud.ts` (profile v18). On, Game dynamically imports the module and drives it from the existing update loop: selecting a **compass** in the hotbar shows a heading needle toward world spawn (yaw-relative, `relativeBearing`), and selecting a **map** shows a 126 px surface minimap — terrain colors sampled per column from `TerrainGen.getSurfaceHeight` plus a short `World.getBlock` band above it (so forests and lakes read), refreshed only after moving 4+ blocks or 1.5 s. The compass and map are ordinary items (materials + recipes) whose HUD only appears while held; the module never loads when the mechanic is off, and it adds no save fields. Pure helpers (bearing math, column colors) are unit-tested in `tests/navigation/NavigationHud.test.ts`. The same module owns the **waypoint beacon**: using a `Waypoint Beacon` item moves a single per-world waypoint to the player's feet (a `DefaultUseHandlers` callback that no-ops while the mechanic is off), rendered as an always-visible depth-test-free amber beam plus a minimap marker (clamped to the edge when off-map); the compass needle and its label retarget to the waypoint when set, otherwise spawn. The waypoint persists in the save's `waypoint` field — a `navigation-waypoint` snapshot participant while on, `navigation-waypoint-disabled-state` retaining it as dormant data while off.

`trading` gates the wanderer settlement NPC (profile v19). On, Game dynamically imports `src/trading/WandererSpecies.ts` and registers the species only when the mechanic is enabled. Wanderers spawn exclusively near surface-ruin footprint centers (`StructurePlacer.surfaceRuinSite` + `findNearestRuinSite`), so the mechanic depends on `structures` for placement: with structures off, or the mechanic off, no wanderers spawn, and saved wanderer snapshots stay dormant in the save instead of being discarded (same unregistered-species path as disabled mob packs). Right-clicking a wanderer opens `TradeModal` against one of the typed tables in `src/trading/TradeTables.ts` (the table id rides the mob's saved state; no new save fields). Exchanges check `Inventory.hasRoomFor` before consuming payment so a full inventory can never eat the payment. Off stops spawn scheduling and trade opening; already-traded items are unaffected. The registration gate and off-path are covered in `tests/core/GameOptionalMobPacks.test.ts`; catalog integrity, room checks, and ruin-site selection are covered in `tests/trading/`.
Disabled-pack entities use a dormant-snapshot policy: `MobManager` retains snapshots for unregistered species in saves, but does not instantiate, render, or simulate them. If the behavior is available again on a later load, the saved entities can be restored. Persistence validates species against the content catalog, not the current profile, so it must not discard known species solely because their pack is off.

To add another optional pack:

1. Add its stable ID to `MOB_PACK_IDS` and normalize it in `WorldFeatureProfile.ts`.
2. Add a world-creation control and include the profile in the new-world URL.
3. Use `initializeMobPackIfEnabled` to gate factory construction and registration; put the dynamic `import()` calls inside the factory callback.
4. Register its species before restoring saved mobs.
5. Add profile normalization, old-save defaulting, and enabled/disabled loading tests, including dormant snapshot preservation.

To add another optional mechanic:

1. Add a stable ID to `MECHANIC_IDS` and define its default in every required profile migration.
2. Add a world-creation control and ensure versioned URLs distinguish omitted choices from explicit empty selections.
3. Dynamically import its module only when selected, then conditionally register updates/interactions.
4. Keep neighboring mechanics independent, and define how disabled features treat persisted status or entity state.
5. Test both selection states, migration behavior, and any cross-system effects.

To add a biome:

1. Add its stable type ID, definition, and decorator; assign a fallback that remains available for every biome category.
2. Add it to the per-world biome selection profile and create-world controls.
3. Pass the selection into `TerrainGen` and the `ChunkPipeline` worker protocol so synchronous and worker generation agree.
4. Test selection filtering, generation output, worker forwarding, and profile migration.

Do not use user settings for world feature selection: settings are machine preferences, while the profile is part of a world's saved rules. When adding packs with required services or cross-pack references, validate dependencies before initialization rather than allowing missing systems to fail later at runtime.
