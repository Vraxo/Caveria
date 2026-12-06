import * as THREE from 'three';
import { AudioManager } from '../audio/AudioManager';
import { parseBiomeSize } from '../Biomes/BiomeSize';
import type {
  CamelEntity,
  CamelRidingController,
} from '../DesertWildlife/CamelRidingController';
import { ArrowProjectileManager } from '../gameplay/ArrowProjectileManager';
import type { BedManager, BedSnapshot } from '../gameplay/BedManager';
import { BlockInteractionController } from '../gameplay/BlockInteractionController';
import { ChestManager } from '../gameplay/ChestManager';
import { createSurvivalConsumableRegistry } from '../gameplay/ConsumableActionRegistry';
import { drainStacks } from '../gameplay/DeathLoot';
import type { AdvancementTracker } from '../progression/AdvancementTracker';
import type { NavigationHud } from '../navigation/NavigationHud';
import { runChatInput } from '../chat/ChatCommands';
import { getChatSuggestions } from '../chat/ChatSuggestions';
import { ChatHud } from '../ui/ChatHud';
import type { FarmPlotSnapshot, FarmingManager } from '../gameplay/FarmingManager';
import { FurnaceManager } from '../gameplay/FurnaceManager';
import type { FishingManager } from '../gameplay/FishingManager';
import { MovementAudioController } from '../gameplay/MovementAudioController';
import { StatusEffectManager } from '../gameplay/StatusEffectManager';
import type { TemperatureSystem } from '../gameplay/TemperatureSystem';
import type { WaterSurvivalSystem } from '../gameplay/WaterSurvivalSystem';
import { createDefaultUseRegistry } from '../gameplay/interactions/DefaultUseHandlers';
import { createDefaultBlockBehaviorRegistries } from '../gameplay/interactions/DefaultBlockBehaviors';
import { MobManager, type MobSpeciesBehavior } from '../entities/MobManager';
import type { SavedMobSnapshot } from '../entities/MobTypes';
import { Inventory } from '../items/Inventory';
import { ItemId, createStack, type ItemStack } from '../items/Item';
import { BlockId } from '../content/BlockId';
import { getCropForBlock } from '../content/crops/CropDefinitions';
import { Player } from '../player/Player';
import { ArmorManager } from '../player/ArmorManager';
import { PlayerVitals } from '../player/PlayerVitals';
import {
  GAME_SAVE_SNAPSHOT_KEYS,
  GamePersistenceController,
  type GameSaveSnapshot,
} from '../persistence/GamePersistenceController';
import { WorldPersistence } from '../persistence/WorldPersistence';
import { AtmosphereController } from '../rendering/AtmosphereController';
import { BreakParticles } from '../rendering/BreakParticles';
import { CampfireEffects } from '../rendering/CampfireEffects';
import { DayNightCycle } from '../rendering/DayNightCycle';
import { CloudLayer } from '../rendering/CloudLayer';
import { ThirdPersonView } from '../rendering/ThirdPersonView';
import { DroppedItemManager } from '../rendering/DroppedItems';
import { HeldItemView } from '../rendering/HeldItemView';
import { TileIndex } from '../content/TileIndex';
import { MobTexturePack, loadMobTextureOverrides } from '../rendering/textures/MobTexturePacks';
import { TextureAtlas } from '../rendering/TextureAtlas';
import {
  BUILTIN_TEXTURE_PACKS,
  DEFAULT_TEXTURE_PACK_ID,
  loadTexturePackTiles,
  resolveTexturePack,
  type TexturePackDescriptor,
} from '../rendering/textures/TexturePacks';
import { readSettings, updateSettings } from '../settings/GameSettings';
import { loadMobPackIfEnabled } from '../features/OptionalMobPackLoader';
import type { StructurePlacer } from '../Structures/StructurePlacer';
// Type-only: the perf harness is dynamically imported only when `?perfCapture` is set.
import type { FrameCapture, PerfReport, PerfReportContext } from '../perf/FrameCapture';
import type { ScriptedCapture, ScriptedPhase } from '../perf/ScriptedCapture';
import {
  isMechanicEnabled,
  parseWorldFeatureProfile,
  type WorldFeatureProfile,
} from '../features/WorldFeatureProfile';
import {
  ClearWeatherEnvironment,
  WeatherEnvironmentController,
  type WeatherSnapshot,
} from '../rendering/WeatherEnvironment';
import { ChestModal } from '../ui/ChestModal';
import { TradeModal } from '../ui/TradeModal';
import type { TradeSession } from '../trading/TradeTables';
import { EnchantModal } from '../ui/EnchantModal';
import { DebugHud } from '../ui/DebugHud';
import { FurnaceModal } from '../ui/FurnaceModal';
import { GameOverlayController } from '../ui/GameOverlayController';
import { Hotbar } from '../ui/Hotbar';
import { InventoryModal } from '../ui/InventoryModal';
import { LoadingScreen } from '../ui/LoadingScreen';
import { TouchControls } from '../ui/TouchControls';
import { HOTBAR_BLOCKS } from '../gameplay/CreativePalette';
import { CHUNK_SIZE } from '../world/Chunk';
import { hashString } from '../world/Noise';
import { World } from '../world/World';
import { GameFeatureRegistry } from './GameFeatureRegistry';
import { Input, isTouchDevice } from './Input';

const INITIAL_SKY_COLOR = 0x7ec4f8;
/** Scripted perf-capture sprint speed (blocks/s) and block-edit burst interval (seconds). */
const PERF_SPRINT_SPEED = 14;
const PERF_EDIT_INTERVAL = 0.1;
const PERF_DEFAULT_PHASE_SECONDS = 6;

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private shaderPipeline: import('../rendering/ShaderPipeline').ShaderPipeline | null = null;
  private voxelRayShadows: import('../rendering/VoxelRayShadows').VoxelRayShadows | null = null;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly input: Input;
  public readonly atlas: TextureAtlas;
  private readonly world: World;
  private readonly dayNight: DayNightCycle;
  private readonly clouds: CloudLayer;
  private thirdPersonView: ThirdPersonView | null = null;
  private readonly player: Player;
  private camelRiding: CamelRidingController | null = null;
  private readonly vitals: PlayerVitals;
  private readonly armor: ArmorManager;
  private temperature: TemperatureSystem | null = null;
  private readonly statusEffects: StatusEffectManager;
  private waterSurvival: WaterSurvivalSystem | null = null;
  private readonly particles: BreakParticles;
  private readonly campfireEffects: CampfireEffects;
  private readonly drops: DroppedItemManager;
  private readonly mobs: MobManager;
  private readonly mobTextures = new MobTexturePack();
  private readonly arrows: ArrowProjectileManager;
  private fishing: FishingManager | null = null;
  private beds: BedManager | null = null;
  private readonly chests: ChestManager;
  private farms: FarmingManager | null = null;
  private readonly furnaces: FurnaceManager;
  private readonly heldItemView: HeldItemView;
  private readonly audio: AudioManager;
  private readonly interactions: BlockInteractionController;
  private readonly movementAudio: MovementAudioController;
  private readonly atmosphere: AtmosphereController;
  private readonly weather: WeatherEnvironmentController;
  private readonly persistence: GamePersistenceController;
  private readonly features = new GameFeatureRegistry<GameSaveSnapshot>(
    GAME_SAVE_SNAPSHOT_KEYS
  );

  private readonly inventory: Inventory;
  private readonly hotbar: Hotbar;
  private readonly inventoryModal: InventoryModal;
  private readonly furnaceModal: FurnaceModal;
  private readonly chestModal: ChestModal;
  private readonly tradeModal: TradeModal;
  private readonly enchantModal: EnchantModal;
  private readonly debugHud: DebugHud;
  private readonly overlay: GameOverlayController;
  private readonly touchControls: TouchControls;
  private readonly seedLabel: string;
  private readonly initialSpawnPos: THREE.Vector3;
  private readonly featureProfile: WorldFeatureProfile;
  private readonly craftingEnabled: boolean;
  private readonly enchantingEnabled: boolean;
  private readonly chestStorageEnabled: boolean;
  private readonly creativeModeAccessEnabled: boolean;
  private readonly structuresEnabled: boolean;
  private structurePlacer: StructurePlacer | null = null;
  private readonly keepInventoryEnabled: boolean;
  private readonly advancementsEnabled: boolean;
  private advancementTracker: AdvancementTracker | null = null;
  private advancementBiomeElapsed = 0;
  private navigationHud: NavigationHud | null = null;
  private chatHud: ChatHud | null = null;
  private readonly savedMobSnapshots: ReadonlyArray<SavedMobSnapshot>;
  private readonly savedAdvancements: string[];
  private readonly savedWaypoint: [number, number, number] | null;
  private readonly savedFarmSnapshots: ReadonlyArray<FarmPlotSnapshot>;
  private readonly savedBedSnapshots: BedSnapshot[];
  private savedRespawnBed: [number, number, number] | null;
  private readonly savedTemperature: number | undefined;
  private readonly savedWeather: WeatherSnapshot | undefined;
  private optionalFeaturesInitialized = false;
  private readonly texturePacks: readonly TexturePackDescriptor[];
  private activeTexturePackId: string;
  private texturePackRevision = 0;

  private lastTime = performance.now();
  private creativeMode = false;

  // Browser perf harness (`?perfCapture`); loaded dynamically and inactive by default.
  private readonly perfMode: 'off' | 'manual' | 'scripted';
  private readonly perfPhaseSeconds: number;
  private perfCapture: FrameCapture | null = null;
  private perfScripted: ScriptedCapture | null = null;
  private perfFinalized = false;
  private perfResolveReport: ((report: PerfReport) => void) | null = null;
  private perfReportPromise: Promise<PerfReport> | null = null;
  private perfPrevFlyMode = false;
  private perfEditTimer = 0;
  private perfEditTarget: { x: number; y: number; z: number; original: BlockId } | null = null;
  private perfInventoryOpened = false;

  constructor(
    canvas: HTMLCanvasElement,
    loadedTiles?: ReadonlyMap<TileIndex, HTMLCanvasElement>,
    texturePacks: readonly TexturePackDescriptor[] = BUILTIN_TEXTURE_PACKS,
    activeTexturePackId: string = DEFAULT_TEXTURE_PACK_ID,
    deferInitialGeneration = false,
    loadingScreen?: LoadingScreen
  ) {
    this.texturePacks = texturePacks;
    this.activeTexturePackId = resolveTexturePack(texturePacks, activeTexturePackId).id;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    const pixelRatioLimit = isTouchDevice() ? 1.25 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioLimit));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(INITIAL_SKY_COLOR);

    this.scene = new THREE.Scene();
    const renderDistance = readSettings().chunkRenderDistance;
    const fogFar = renderDistance * CHUNK_SIZE;
    this.scene.fog = new THREE.Fog(INITIAL_SKY_COLOR, fogFar * 0.58, fogFar * 0.98);

    this.camera = new THREE.PerspectiveCamera(
      75,
      window.innerWidth / window.innerHeight,
      0.1,
      260
    );
    // Add camera to scene so child HeldItemView renders
    this.scene.add(this.camera);

    const params = new URLSearchParams(window.location.search);
    const rawSeed = params.get('seed') ?? 'caveria';
    const worldId = params.get('world') ?? `legacy:${rawSeed}`;
    const worldName = params.get('name')?.trim() || (rawSeed === 'caveria' ? 'Caveria World' : rawSeed);
    const requestedBiomeSize = parseBiomeSize(params.get('biomeSize'));
    const requestedFeatureProfile = parseWorldFeatureProfile(params);
    // Dev/machine flag, not a world option: `?perfCapture=manual` records until F8;
    // `?perfCapture=scripted[:seconds]` runs the fixed phase list after entering a world.
    const perfCaptureRaw = params.get('perfCapture');
    this.perfMode = perfCaptureRaw === null || perfCaptureRaw === ''
      ? 'off'
      : perfCaptureRaw === 'scripted' || perfCaptureRaw.startsWith('scripted:')
        ? 'scripted'
        : 'manual';
    const perfSecondsMatch = /^scripted:(\d+(?:\.\d+)?)$/.exec(perfCaptureRaw ?? '');
    this.perfPhaseSeconds = Math.min(
      60,
      Math.max(
        2,
        perfSecondsMatch ? Number(perfSecondsMatch[1]) : PERF_DEFAULT_PHASE_SECONDS
      )
    );
    this.seedLabel = rawSeed;
    const numericSeed = hashString(rawSeed);
    this.persistence = new GamePersistenceController(
      rawSeed,
      worldId,
      worldName,
      requestedBiomeSize,
      requestedFeatureProfile,
      () => this.audio.playUiClick()
    );
    const savedGame = this.persistence.load();
    this.featureProfile = savedGame?.featureProfile ?? requestedFeatureProfile;
    this.craftingEnabled = isMechanicEnabled(this.featureProfile, 'crafting');
    this.enchantingEnabled = isMechanicEnabled(this.featureProfile, 'enchanting');
    this.chestStorageEnabled = isMechanicEnabled(this.featureProfile, 'chest-storage');
    this.creativeModeAccessEnabled = isMechanicEnabled(this.featureProfile, 'creative-mode');
    this.structuresEnabled = isMechanicEnabled(this.featureProfile, 'structures');
    this.keepInventoryEnabled = isMechanicEnabled(this.featureProfile, 'keep-inventory');
    this.advancementsEnabled = isMechanicEnabled(this.featureProfile, 'advancements');
    this.dayNight = new DayNightCycle(
      this.scene,
      isMechanicEnabled(this.featureProfile, 'day-night')
    );
    this.clouds = new CloudLayer(this.scene);
    this.savedMobSnapshots = savedGame?.mobs ?? [];
    this.savedAdvancements = [...(savedGame?.advancements ?? [])];
    this.savedWaypoint = savedGame?.waypoint ? [...savedGame.waypoint] : null;
    this.savedFarmSnapshots = savedGame?.farms ?? [];
    this.savedBedSnapshots = (savedGame?.beds ?? []).map((bed) => ({ ...bed }));
    this.savedRespawnBed = savedGame?.respawnBed ? [...savedGame.respawnBed] : null;
    this.savedTemperature = savedGame?.temperature;
    this.savedWeather = savedGame?.weather;

    this.input = new Input(canvas);
    this.atlas = new TextureAtlas(loadedTiles);
    this.world = new World(
      this.scene,
      this.atlas,
      numericSeed,
      renderDistance,
      savedGame?.worldEdits ?? [],
      savedGame?.biomeSize ?? requestedBiomeSize,
      this.featureProfile,
      { structuresEnabled: this.structuresEnabled }
    );

    const generatedSpawn = this.world.findSpawnPoint();
    const spawnPos = savedGame
      ? new THREE.Vector3(savedGame.player.x, savedGame.player.y, savedGame.player.z)
      : generatedSpawn;
    this.initialSpawnPos = spawnPos.clone();
    if (!deferInitialGeneration) {
      this.world.generateInitialArea(spawnPos.x, spawnPos.z, 3);
    }

    this.player = new Player(this.camera, spawnPos);
    if (savedGame) {
      this.player.restoreTransform(spawnPos, savedGame.player.yaw, savedGame.player.pitch);
      this.player.flyMode = savedGame.player.flyMode;
      this.dayNight.timeOfDay = savedGame.timeOfDay;
      this.dayNight.update(0, this.player.position);
    }
    this.audio = new AudioManager();
    this.audio.setWorldAmbienceEnabled(
      isMechanicEnabled(this.featureProfile, 'world-ambience')
    );
    if (savedGame) this.audio.setMuted(savedGame.muted);
    this.weather = new WeatherEnvironmentController(
      new ClearWeatherEnvironment(this.world, this.player)
    );
    this.particles = new BreakParticles(this.scene);
    this.campfireEffects = new CampfireEffects(this.scene, this.world, this.player);
    this.drops = new DroppedItemManager(this.scene, this.atlas, (itemId) => {
      if (itemId === ItemId.AmethystShard) this.audio.playCrystalPickup();
      else this.audio.playPickup();
    }, isMechanicEnabled(this.featureProfile, 'loot-drops'));
    this.furnaces = new FurnaceManager(
      this.world,
      this.audio,
      this.weather,
      savedGame?.furnaces,
      (x, y, z, stack) => this.drops.spawnDrop(x, y, z, stack, undefined, 0.35, 'contents'),
      this.craftingEnabled
    );
    this.chests = new ChestManager(
      this.world,
      savedGame?.chests,
      (x, y, z, stack) => this.drops.spawnDrop(x, y, z, stack, undefined, 0.35, 'contents'),
      this.chestStorageEnabled
    );
    const combatEnabled = isMechanicEnabled(this.featureProfile, 'combat');
    this.vitals = new PlayerVitals(
      () => {
        this.camelRiding?.dismount();
        this.player.velocity.set(0, 0, 0);
        this.interactions.clearTarget();
        if (!this.keepInventoryEnabled) this.spillPlayerLoot();
        this.overlay.setDeathScreenActive(true);
        this.chatHud?.close();
        this.input.exitPointerLock();
      },
      () => {
        this.camelRiding?.dismount();
        const respawn = this.findRespawnPoint();
        this.player.restoreTransform(respawn, 0, 0);
        this.overlay.setDeathScreenActive(false);
        this.input.requestPointerLock();
      },
      () => {
        this.camelRiding?.dismount();
        const respawn = this.findRespawnPoint();
        this.player.restoreTransform(respawn, 0, 0);
        this.persistence.save(false);
        this.overlay.setDeathScreenActive(false);
        this.overlay.returnToTitle();
      },
      isMechanicEnabled(this.featureProfile, 'hunger'),
      isMechanicEnabled(this.featureProfile, 'air-survival'),
      isMechanicEnabled(this.featureProfile, 'fall-damage'),
      combatEnabled
    );
    this.vitals.restore(
      savedGame?.player.health,
      savedGame?.player.hunger,
      savedGame?.player.saturation
    );
    this.armor = new ArmorManager(
      savedGame?.armor,
      () => this.audio.playArmorEquip(),
      () => this.audio.playToolBreak(),
      combatEnabled
    );
    this.vitals.attachArmor(this.armor);
    this.statusEffects = new StatusEffectManager(
      this.world,
      this.player,
      this.vitals,
      null,
      this.audio,
      savedGame?.statusEffects,
      isMechanicEnabled(this.featureProfile, 'water-survival'),
      isMechanicEnabled(this.featureProfile, 'status-effects')
    );
    this.mobs = new MobManager([], combatEnabled);
    this.mobs.setVisualStyler((species, visual) => this.mobTextures.apply(species, visual));
    this.mobs.onMobKilled = () => this.advancementTracker?.onMobDefeated();
    this.arrows = new ArrowProjectileManager(
      this.scene,
      this.world,
      this.mobs,
      this.drops,
      this.audio
    );
    this.heldItemView = new HeldItemView(this.camera, this.atlas);

    this.inventory = new Inventory();
    if (savedGame) this.inventory.restore(savedGame.inventory);
    this.hotbar = new Hotbar(
      this.inventory,
      this.atlas,
      () => this.audio.playHotbarSelect(),
      combatEnabled
    );
    if (savedGame) {
      this.hotbar.selectIndex(savedGame.selectedHotbar);
      this.creativeMode = this.creativeModeAccessEnabled && savedGame.creativeMode;
    }
    const waterSurvivalEnabled = isMechanicEnabled(this.featureProfile, 'water-survival');
    const consumables = createSurvivalConsumableRegistry(
      this.statusEffects,
      this.vitals,
      this.audio,
      waterSurvivalEnabled
    );
    const blockBehaviors = createDefaultBlockBehaviorRegistries({
      onOpenWorkbench: () => {
        if (this.craftingEnabled) this.openInventoryScreen(3);
      },
      onOpenFurnace: (x, y, z) => this.openFurnaceScreen(x, y, z),
      onOpenChest: (x, y, z) => this.openChestScreen(x, y, z),
      onOpenEnchanting: (x, y, z) => this.openEnchantingScreen(x, y, z),
      onUseBed: (x, y, z) => this.beds?.use(x, y, z),
      onFurnaceBroken: (x, y, z) => this.furnaces.breakAt(x, y, z),
      onChestBroken: (x, y, z) => this.breakChestAt(x, y, z),
      onBedBroken: (x, y, z, drop) => {
        if (this.beds) this.beds.breakAt(x, y, z, drop);
        else this.breakDisabledBed(x, y, z, drop);
      },
      onFarmBroken: (x, y, z, drop) =>
        this.farms?.breakAt(x, y, z, drop) ?? this.clearDisabledFarmCrop(x, y, z),
      onDisturbedShroom: () => {
        if (Math.random() < 0.24) this.statusEffects.poison(14);
      },
    });
    const useRegistry = createDefaultUseRegistry({
      player: this.player,
      vitals: this.vitals,
      audio: this.audio,
      getFishing: () => this.fishing,
      getWaterSurvival: () => this.waterSurvival,
      consumables,
      blockUse: blockBehaviors.use,
      onUseFarm: (x, y, z, held) => this.farms?.use(x, y, z, held) ?? 'none',
      onSetWaypoint: () => {
        if (!this.navigationHud) return false;
        const { x, y, z } = this.player.position;
        this.navigationHud.setWaypoint([x, y, z]);
        return true;
      },
    });
    this.interactions = new BlockInteractionController({
      scene: this.scene,
      world: this.world,
      player: this.player,
      input: this.input,
      inventory: this.inventory,
      hotbar: this.hotbar,
      particles: this.particles,
      drops: this.drops,
      heldItemView: this.heldItemView,
      audio: this.audio,
      mobs: this.mobs,
      vitals: this.vitals,
      arrows: this.arrows,
      combatEnabled,
      useRegistry,
      blockBreakRegistry: blockBehaviors.break,
      blockSupportRegistry: blockBehaviors.support,
      onWaterTarget: (hit) => this.waterSurvival?.updateTarget(hit),
      onPlaceBed: (x, y, z) => this.beds?.place(x, y, z) ?? false,
      getMiningSpeedMultiplier: () => this.statusEffects.miningMultiplier,
      onBlockBroken: (blockId) => this.advancementTracker?.onBlockBroken(blockId),
    });
    this.inventoryModal = new InventoryModal(
      this.inventory,
      this.atlas,
      this.armor,
      (overflow) => this.interactions.tossStackFromPlayer(overflow),
      () => this.closeInventoryAndResume(),
      isMechanicEnabled(this.featureProfile, 'fishing'),
      this.craftingEnabled,
      (itemId) => this.advancementTracker?.onItemCrafted(itemId)
    );
    this.furnaceModal = new FurnaceModal(
      this.inventory,
      this.atlas,
      this.furnaces,
      (overflow) => this.interactions.tossStackFromPlayer(overflow),
      () => this.closeFurnaceAndResume()
    );
    this.chestModal = new ChestModal(
      this.inventory,
      this.atlas,
      this.chests,
      (overflow) => this.interactions.tossStackFromPlayer(overflow),
      () => this.closeChestAndResume()
    );
    this.tradeModal = new TradeModal(
      this.inventory,
      this.atlas,
      () => this.audio.playPickup(),
      () => this.closeTradeAndResume()
    );
    this.enchantModal = new EnchantModal(
      this.inventory,
      this.atlas,
      () => this.audio.playCraft(),
      () => this.closeEnchantAndResume()
    );
    this.debugHud = new DebugHud();
    this.movementAudio = new MovementAudioController(this.audio, this.player, this.world);
    this.atmosphere = new AtmosphereController(
      this.renderer,
      this.scene,
      this.world,
      this.player,
      this.dayNight,
      this.weather
    );
    this.overlay = new GameOverlayController({
      renderer: this.renderer,
      camera: this.camera,
      input: this.input,
      audio: this.audio,
      inventoryModal: this.inventoryModal,
      isGameplayModalOpen: () =>
        this.inventoryModal.isOpen || this.furnaceModal.isOpen || this.chestModal.isOpen
        || this.tradeModal.isOpen || this.enchantModal.isOpen,
      currentWorld: {
        worldId,
        worldName: savedGame?.worldName ?? worldName,
        seed: rawSeed,
        biomeSize: savedGame?.biomeSize ?? requestedBiomeSize,
        featureProfile: this.featureProfile,
        savedAt: savedGame?.savedAt ?? 0,
        createdAt: savedGame?.createdAt ?? Date.now(),
        editCount: savedGame?.worldEdits.length ?? 0,
      },
      onAudioChanged: () => this.persistence.save(false),
      onShadersChanged: async (enabled) => {
        if (!enabled) {
          this.shaderPipeline?.dispose();
          this.shaderPipeline = null;
          return false;
        }
        const { ShaderPipeline } = await import('../rendering/ShaderPipeline');
        this.shaderPipeline = new ShaderPipeline(this.renderer, this.scene, this.camera, this.world.shaderMaterials, this.dayNight, this.world, () => this.mobs.getVisualRoots());
        return true;
      },
      onRayTracingChanged: async (enabled) => {
        if (!enabled) {
          this.voxelRayShadows?.dispose();
          this.voxelRayShadows = null;
          return false;
        }
        const { VoxelRayShadows } = await import('../rendering/VoxelRayShadows');
        this.voxelRayShadows = new VoxelRayShadows(this.world.shaderMaterials.opaque, this.world, this.camera, this.dayNight);
        return true;
      },
      onViewportChanged: (width, height) => this.shaderPipeline?.setSize(width, height),
      onCameraViewChanged: (enabled) => this.setThirdPerson(enabled),
      onCloseGameplayModal: () => {
        if (this.furnaceModal.isOpen) this.closeFurnaceAndResume();
        else if (this.chestModal.isOpen) this.closeChestAndResume();
        else if (this.tradeModal.isOpen) this.closeTradeAndResume();
        else if (this.enchantModal.isOpen) this.closeEnchantAndResume();
        else if (this.inventoryModal.isOpen) this.closeInventoryAndResume();
      },
      onRenderDistanceChanged: (distance) => {
        this.world.setRenderDistance(distance);
        this.atmosphere.update();
      },
      onBeforeWorldSwitch: (saveCurrent) => {
        if (!saveCurrent) this.persistence.suppressFurtherSaves();
      },
      onDeleteWorld: (world) => {
        if (world.worldId === worldId) this.persistence.suppressFurtherSaves();
        WorldPersistence.deleteWorld(world.worldId, world.seed);
        if (world.worldId === worldId) {
          const url = new URL(window.location.href);
          url.search = '';
          window.location.href = url.toString();
        }
      },
      onWorldStarted: () => this.persistence.enableSaving(),
      onLoadingWorld: (name) => loadingScreen?.show(`Loading ${name}...`, 0.08),
      texturePacks: this.texturePacks,
      activeTexturePackId: this.activeTexturePackId,
      onSelectTexturePack: (packId) => this.setTexturePack(packId),
      onQuit: (saveCurrent) => {
        if (saveCurrent) this.persistence.save(false);
        else this.persistence.suppressFurtherSaves();
        window.close();
      },
      getAdvancementList: () => this.advancementTracker?.list() ?? [],
    });
    this.chatHud = new ChatHud({
      submit: (text) => runChatInput(text, {
        dayNightEnabled: this.dayNight.enabled,
        weatherEnabled: isMechanicEnabled(this.featureProfile, 'weather'),
        setTimeOfDay: (fraction) => { this.dayNight.timeOfDay = fraction; },
        setWeather: (phase) => this.weather.setWeather(phase),
      }),
      suggest: (text, caret) => getChatSuggestions(text, caret, {
        dayNightEnabled: this.dayNight.enabled,
        weatherEnabled: isMechanicEnabled(this.featureProfile, 'weather'),
      }),
      onClosed: () => {
        this.overlay.setPauseUnlockSuppressed(false);
        // Dying while chat is open hands control to the death screen instead.
        if (!this.vitals.dead) this.overlay.resumeGameplay();
      },
    });
    this.registerFeatureParticipants();
    this.touchControls = new TouchControls({
      canvas,
      input: this.input,
      onPause: () => this.input.exitPointerLock(),
      onInventory: () => this.input.triggerVirtualKeyPress('KeyE'),
      onDrop: () => this.input.triggerVirtualKeyPress('KeyQ'),
      onToggleFly: () => this.input.triggerVirtualKeyPress('KeyF'),
    });
    this.setThirdPerson(readSettings().thirdPerson);
    this.persistence.bind(() => this.createSaveSnapshot());
    this.overlay.updateStatus(this.creativeMode, this.player.flyMode);
    if (savedGame) this.persistence.showRestored(this.world.editCount);
  }

  /** Loads selected packs and mechanics before restoring entities or generating the first area. */
  private async initializeOptionalFeatures(): Promise<void> {
    if (this.optionalFeaturesInitialized) return;

    const temperatureModulePromise = isMechanicEnabled(this.featureProfile, 'temperature')
      ? import('../gameplay/TemperatureSystem')
      : Promise.resolve(null);
    const waterSurvivalModulePromise = isMechanicEnabled(
      this.featureProfile,
      'water-survival'
    )
      ? import('../gameplay/WaterSurvivalSystem')
      : Promise.resolve(null);
    const waterAppearancePromise = (isMechanicEnabled(this.featureProfile, 'water-survival')
      || isMechanicEnabled(this.featureProfile, 'fishing'))
      ? import('../rendering/WaterAppearance')
      : Promise.resolve(null);
    const weatherModulePromise = isMechanicEnabled(this.featureProfile, 'weather')
      ? import('../rendering/WeatherSystem')
      : Promise.resolve(null);
    const fishingModulePromise = isMechanicEnabled(this.featureProfile, 'fishing')
      ? import('../gameplay/FishingManager')
      : Promise.resolve(null);
    const farmingModulePromise = isMechanicEnabled(this.featureProfile, 'farming')
      ? import('../gameplay/FarmingManager')
      : Promise.resolve(null);
    const bedsModulePromise = isMechanicEnabled(this.featureProfile, 'beds')
      ? import('../gameplay/BedManager')
      : Promise.resolve(null);
    // Structures are stamped during generation, so the placer must be attached before the
    // first chunk is built in `initializeWorld`; workers load their own copy from this flag.
    const navigationModulePromise = isMechanicEnabled(this.featureProfile, 'navigation')
      ? import('../navigation/NavigationHud')
      : Promise.resolve(null);
    const progressionModulesPromise = this.advancementsEnabled
      ? Promise.all([
          import('../progression/Advancements'),
          import('../progression/AdvancementTracker'),
        ])
      : Promise.resolve(null);
    const structuresModulePromise = this.structuresEnabled
      ? Promise.all([
          import('../Structures/StructurePlacer'),
          import('../Structures/StructureLoot'),
        ])
      : Promise.resolve(null);
    const desertWildlifePackPromise = loadMobPackIfEnabled(
      this.featureProfile,
      'desert-wildlife',
      async () => {
        const [camelModule, desertWildlifeModule] = await Promise.all([
          import('../DesertWildlife/CamelRidingController'),
          import('../DesertWildlife/createDesertWildlife'),
        ]);
        const camelRiding = new camelModule.CamelRidingController(this.player, this.world);
        this.camelRiding = camelRiding;
        return desertWildlifeModule.createDesertWildlife({
          scene: this.scene,
          world: this.world,
          player: this.player,
          vitals: this.vitals,
          drops: this.drops,
          particles: this.particles,
          audio: this.audio,
          camelRiding,
          openCamelStorage: (camel) => this.openCamelStorage(camel),
          isNight: () => this.dayNight.isNight,
          poisonPlayer: () => this.statusEffects.poison(18),
        });
      }
    );
    const surfaceWildlifePackPromise = loadMobPackIfEnabled(
      this.featureProfile,
      'surface-wildlife',
      async () => {
        const [chickenModule, sheepModule, rabbitModule, polarBearModule] = await Promise.all([
          import('../entities/ChickenSpecies'),
          import('../entities/SheepSpecies'),
          import('../entities/RabbitSpecies'),
          import('../entities/PolarBearSpecies'),
        ]);
        return [
          chickenModule.createChickenSpecies(
            this.scene, this.world, this.player, this.drops, this.particles, this.audio
          ),
          sheepModule.createSheepSpecies(
            this.scene, this.world, this.player, this.drops, this.particles, this.audio
          ),
          rabbitModule.createRabbitSpecies(
            this.scene, this.world, this.player, this.drops, this.particles, this.audio
          ),
          new polarBearModule.PolarBearSpecies(
            this.scene, this.world, this.player, this.vitals, this.drops, this.particles, this.audio
          ),
        ];
      }
    );
    const cavernCreaturesPackPromise = loadMobPackIfEnabled(
      this.featureProfile,
      'cavern-creatures',
      async () => {
        const [crystalMiteModule, caveCrawlerModule] = await Promise.all([
          import('../entities/CrystalMiteSpecies'),
          import('../entities/CaveCrawlerSpecies'),
        ]);
        return [
          new crystalMiteModule.CrystalMiteSpecies(
            this.scene, this.world, this.player, this.drops, this.particles, this.audio
          ),
          new caveCrawlerModule.CaveCrawlerSpecies(
            this.scene,
            this.world,
            this.player,
            this.vitals,
            this.drops,
            this.particles,
            this.audio,
            () => this.statusEffects.poison(18)
          ),
        ];
      }
    );
    const wandererBehaviorPromise: Promise<MobSpeciesBehavior<any, any> | null> =
      isMechanicEnabled(this.featureProfile, 'trading')
        ? import('../trading/WandererSpecies').then((wandererModule) =>
            new wandererModule.WandererSpecies(
              this.scene,
              this.world,
              this.player,
              this.drops,
              this.particles,
              this.audio,
              () => this.structurePlacer,
              (session) => this.openTradeScreen(session)
            ) as MobSpeciesBehavior<any, any>
          )
        : Promise.resolve(null);
    const vaultSentinelPromise: Promise<MobSpeciesBehavior<any, any> | null> =
      isMechanicEnabled(this.featureProfile, 'bosses')
        ? import('../bosses/VaultSentinelSpecies').then((sentinelModule) =>
            new sentinelModule.VaultSentinelSpecies(
              this.scene,
              this.world,
              this.player,
              this.vitals,
              this.drops,
              this.particles,
              this.audio,
              () => this.structurePlacer
            ) as MobSpeciesBehavior<any, any>
          )
        : Promise.resolve(null);
    const [
      temperatureModule,
      waterSurvivalModule,
      waterAppearanceModule,
      weatherModule,
      fishingModule,
      farmingModule,
      bedsModule,
      structuresModules,
      navigationModule,
      progressionModules,
      desertWildlifeBehaviors,
      surfaceWildlifeBehaviors,
      cavernCreatureBehaviors,
      wandererBehavior,
      vaultSentinelBehavior,
    ] = await Promise.all([
      temperatureModulePromise,
      waterSurvivalModulePromise,
      waterAppearancePromise,
      weatherModulePromise,
      fishingModulePromise,
      farmingModulePromise,
      bedsModulePromise,
      structuresModulePromise,
      navigationModulePromise,
      progressionModulesPromise,
      desertWildlifePackPromise,
      surfaceWildlifePackPromise,
      cavernCreaturesPackPromise,
      wandererBehaviorPromise,
      vaultSentinelPromise,
    ]);

    if (waterAppearanceModule) {
      // Shader preferences can load asynchronously while world features initialize. Rebuild
      // the optional pipeline around the new material hook to preserve both toggles.
      const previousPipeline = this.shaderPipeline;
      const Pipeline = previousPipeline?.constructor as typeof import('../rendering/ShaderPipeline').ShaderPipeline | undefined;
      previousPipeline?.dispose();
      this.shaderPipeline = null;
      waterAppearanceModule.installWaterQualityMaterial(this.world.shaderMaterials.water);
      this.world.setWaterAppearance((geometry, x, z) =>
        waterAppearanceModule.applyWaterQualityGeometry(geometry, this.world, x, z));
      if (Pipeline) this.shaderPipeline = new Pipeline(this.renderer, this.scene, this.camera,
        this.world.shaderMaterials, this.dayNight, this.world, () => this.mobs.getVisualRoots());
    }

    if (structuresModules) {
      const [placerModule, lootModule] = structuresModules;
      const seed = this.world.terrainGen.seed;
      const placer = new placerModule.StructurePlacer(
        seed,
        (wx, wz) => this.world.terrainGen.getSurfaceHeight(wx, wz)
      );
      this.world.attachStructures(placer);
      this.structurePlacer = placer;
      this.chests.setStructureLoot(new lootModule.StructureLootSource(placer, seed));
    }
    for (const behavior of desertWildlifeBehaviors ?? []) {
      this.mobs.register(behavior as MobSpeciesBehavior<any, any>);
    }
    for (const behavior of surfaceWildlifeBehaviors ?? []) {
      this.mobs.register(behavior as MobSpeciesBehavior<any, any>);
    }
    for (const behavior of cavernCreatureBehaviors ?? []) {
      this.mobs.register(behavior as MobSpeciesBehavior<any, any>);
    }
    if (wandererBehavior) {
      this.mobs.register(wandererBehavior as MobSpeciesBehavior<any, any>);
    }
    if (vaultSentinelBehavior) {
      this.mobs.register(vaultSentinelBehavior as MobSpeciesBehavior<any, any>);
    }

    if (weatherModule) {
      const weather = new weatherModule.WeatherSystem(
        this.scene,
        this.world,
        this.player,
        this.audio
      );
      weather.restore(this.savedWeather);
      this.weather.attach(weather);
    }

    if (fishingModule) {
      this.fishing = new fishingModule.FishingManager(
        this.scene,
        this.world,
        this.player,
        this.audio
      );
    }

    if (farmingModule) {
      this.farms = new farmingModule.FarmingManager(
        this.world,
        this.player,
        this.weather,
        this.audio,
        [...this.savedFarmSnapshots],
        (x, y, z, stack) => this.drops.spawnDrop(x, y, z, stack)
      );
    }

    if (temperatureModule) {
      const temperature = new temperatureModule.TemperatureSystem(
        this.world,
        this.player,
        this.dayNight,
        this.weather,
        this.armor,
        this.vitals,
        this.audio,
        this.savedTemperature
      );
      this.temperature = temperature;
      this.statusEffects.attachTemperature(temperature);
    }
    if (waterSurvivalModule) {
      this.waterSurvival = new waterSurvivalModule.WaterSurvivalSystem(
        this.world,
        this.weather,
        this.statusEffects,
        this.audio
      );
    }

    if (bedsModule) {
      this.beds = new bedsModule.BedManager(
        this.world,
        this.player,
        this.dayNight,
        this.weather,
        (position, radius) => this.mobs.hasWithin(position, radius, 'blocks-sleep'),
        this.audio,
        this.savedBedSnapshots.map((bed) => ({ ...bed })),
        this.savedRespawnBed ? [...this.savedRespawnBed] : null,
        (x, y, z, stack) => this.drops.spawnDrop(x, y, z, stack),
        () => this.temperature?.recoverAfterSleep()
      );
    }

    if (navigationModule) {
      this.navigationHud = new navigationModule.NavigationHud({
        scene: this.scene,
        world: this.world,
        player: this.player,
        hotbar: this.hotbar,
        getSpawn: () => this.initialSpawnPos,
        getStructureSites: (x, z, radius) =>
          this.structurePlacer?.revealedSitesNear(x, z, radius) ?? [],
        initialWaypoint: this.savedWaypoint,
      });
    }

    if (progressionModules) {
      const [catalogModule, trackerModule] = progressionModules;
      const tracker = new trackerModule.AdvancementTracker(this.savedAdvancements);
      tracker.onUnlock((id) => {
        const definition = catalogModule.ADVANCEMENTS[id];
        this.overlay.showAdvancementToast(definition.title, definition.description);
      });
      this.advancementTracker = tracker;
    }

    this.mobs.restore([...this.savedMobSnapshots]);
    this.optionalFeaturesInitialized = true;
  }

  /** Asynchronously builds the initial spawn chunks and renders the first frame for the loading screen. */
  public async initializeWorld(
    onProgress?: (fraction: number, statusText: string) => void
  ): Promise<void> {
    onProgress?.(0, 'Initializing gameplay systems...');
    await this.initializeOptionalFeatures();
    const revision = this.texturePackRevision;
    const initialPackId = this.activeTexturePackId;
    const mobOverrides = await loadMobTextureOverrides(initialPackId);
    if (revision === this.texturePackRevision) {
      const release = this.mobTextures.setPack(initialPackId, mobOverrides);
      this.mobs.setVisualStyler((species, visual) => this.mobTextures.apply(species, visual));
      release();
    } else {
      for (const texture of mobOverrides.values()) texture.dispose();
    }
    await this.initializePerfCapture();
    onProgress?.(0.04, 'Preparing initial spawn area...');
    await this.world.generateInitialAreaAsync(
      this.initialSpawnPos.x,
      this.initialSpawnPos.z,
      3,
      (fraction, status) => onProgress?.(0.04 + fraction * 0.92, status)
    );
    onProgress?.(0.98, 'Finalizing world...');
    this.persistence.markSnapshotReady();
    this.atmosphere.update();
    this.clouds.update(0, this.player.position, this.weather.cloudCover, this.dayNight.skyBrightness);
    this.thirdPersonView?.update(0);
    this.voxelRayShadows?.update(performance.now());
    if (this.shaderPipeline) this.shaderPipeline.render();
    else this.renderer.render(this.scene, this.camera);
    onProgress?.(1, 'Ready');
  }

  /**
   * Loads the URL-gated frame-capture harness (`?perfCapture`) before the loading screen hides.
   * This is a development tool, not a world feature: it is absent from normal sessions entirely.
   */
  private async initializePerfCapture(): Promise<void> {
    if (this.perfMode === 'off') return;
    const [captureModule, scriptedModule] = await Promise.all([
      import('../perf/FrameCapture'),
      import('../perf/ScriptedCapture'),
    ]);
    const capture = new captureModule.FrameCapture({
      mode: this.perfMode,
      heapSampler: captureModule.defaultHeapSampler,
    });
    this.perfCapture = capture;

    this.perfReportPromise = new Promise<PerfReport>((resolve) => {
      this.perfResolveReport = resolve;
    });

    if (this.perfMode === 'scripted') {
      this.perfScripted = new scriptedModule.ScriptedCapture(this.perfPhaseSeconds, {
        onPhaseStart: (phase) => this.onScriptedPhaseStart(phase),
        onPhaseTick: (phase, dt) => this.onScriptedPhaseTick(phase, dt),
        onPhaseEnd: (phase) => this.onScriptedPhaseEnd(phase),
        onComplete: () => this.finalizePerfReport(),
      });
    } else {
      capture.startPhase('free-play');
    }

    window.__caveriaPerf = {
      report: null,
      whenDone: this.perfReportPromise,
      markPhase: (name) => this.perfCapture?.startPhase(name),
    };
    console.info(
      `[Caveria] perf capture enabled (${this.perfMode}). `
      + `${this.perfMode === 'scripted' ? 'Enter a world to run the scripted phases.' : 'Press F8 to finish and print the report.'}`
    );
  }

  private finalizePerfReport(): void {
    if (!this.perfCapture || this.perfFinalized) return;
    this.perfFinalized = true;
    const report = this.perfCapture.finish(this.buildPerfContext());
    if (window.__caveriaPerf) window.__caveriaPerf.report = report;
    console.log('[Caveria] perf report');
    console.log(JSON.stringify(report, null, 2));
    this.perfResolveReport?.(report);
  }

  private buildPerfContext(): PerfReportContext {
    return {
      userAgent: navigator.userAgent,
      devicePixelRatio: window.devicePixelRatio,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      renderDistance: this.world.renderDistance,
      meshingOffThread: this.world.meshingOffThread,
      chunkWorkersActive: this.world.workerPipelineActive,
    };
  }

  private onScriptedPhaseStart(phase: ScriptedPhase): void {
    this.perfCapture?.startPhase(phase);
    if (phase === 'sprint') {
      this.perfPrevFlyMode = this.player.flyMode;
      this.player.flyMode = true;
      this.player.velocity.set(0, 0, 0);
    } else if (phase === 'block-edits') {
      this.perfEditTimer = 0;
      this.perfEditTarget = null;
    } else if (phase === 'inventory-open') {
      this.openInventoryScreen(2);
      this.perfInventoryOpened = true;
    }
  }

  private onScriptedPhaseTick(phase: ScriptedPhase, dt: number): void {
    if (phase === 'sprint') {
      // Position-based movement so chunk streaming stays the workload; terrain clipping is
      // acceptable for a capture run (documented in bench/browser/README.md).
      this.player.position.x += PERF_SPRINT_SPEED * dt;
      return;
    }
    if (phase === 'block-edits') {
      this.perfEditTimer += dt;
      if (this.perfEditTimer < PERF_EDIT_INTERVAL) return;
      this.perfEditTimer = 0;
      this.runScriptedBlockEdit();
    }
  }

  private onScriptedPhaseEnd(phase: ScriptedPhase): void {
    if (phase === 'sprint') {
      this.player.flyMode = this.perfPrevFlyMode;
      this.player.velocity.set(0, 0, 0);
    } else if (phase === 'block-edits') {
      this.restoreScriptedEditTarget();
    } else if (phase === 'inventory-open' && this.perfInventoryOpened) {
      this.perfInventoryOpened = false;
      if (this.inventoryModal.isOpen) this.closeInventoryAndResume();
    }
  }

  /**
   * Toggles one surface block between air and its original state so the phase exercises the
   * lighting-flood and chunk-remesh paths a mining session hits, then restores it exactly.
   */
  private runScriptedBlockEdit(): void {
    const x = Math.floor(this.player.position.x) + 2;
    const z = Math.floor(this.player.position.z) + 2;
    if (!this.perfEditTarget || this.perfEditTarget.x !== x || this.perfEditTarget.z !== z) {
      const y = this.world.terrainGen.getSurfaceHeight(x, z);
      const original = this.world.getBlock(x, y, z);
      if (original === BlockId.Air) return;
      this.perfEditTarget = { x, y, z, original };
    }
    const target = this.perfEditTarget;
    const current = this.world.getBlock(target.x, target.y, target.z);
    this.world.setBlock(
      target.x,
      target.y,
      target.z,
      current === BlockId.Air ? target.original : BlockId.Air
    );
  }

  private restoreScriptedEditTarget(): void {
    const target = this.perfEditTarget;
    if (!target) return;
    this.perfEditTarget = null;
    if (this.world.getBlock(target.x, target.y, target.z) !== target.original) {
      this.world.setBlock(target.x, target.y, target.z, target.original);
    }
  }

  /** Switches the active texture pack live without reloading the world. */
  public async setTexturePack(packId: string): Promise<string> {
    const pack = resolveTexturePack(this.texturePacks, packId);
    const revision = ++this.texturePackRevision;
    const [tiles, mobOverrides] = await Promise.all([
      loadTexturePackTiles(pack), loadMobTextureOverrides(pack.id),
    ]);
    if (revision !== this.texturePackRevision) {
      for (const texture of mobOverrides.values()) texture.dispose();
      return this.activeTexturePackId;
    }
    this.activeTexturePackId = pack.id;
    this.atlas.reloadTiles(tiles);
    const releaseOldMobTextures = this.mobTextures.setPack(pack.id, mobOverrides);
    this.mobs.setVisualStyler((species, visual) => this.mobTextures.apply(species, visual));
    releaseOldMobTextures();
    this.hotbar.refresh();
    this.heldItemView.refreshEquipped(this.hotbar.selectedStack);
    this.thirdPersonView?.refreshItem();
    updateSettings({ texturePack: pack.id });
    return pack.id;
  }

  private setThirdPerson(enabled: boolean): void {
    if (enabled && !this.thirdPersonView) {
      this.thirdPersonView = new ThirdPersonView(this.scene, this.player, this.world, this.atlas);
    } else if (!enabled && this.thirdPersonView) {
      this.thirdPersonView.dispose();
      this.thirdPersonView = null;
    }
    this.heldItemView.setVisible(!enabled);
  }

  public start(): void {
    this.lastTime = performance.now();
    requestAnimationFrame((now) => this.loop(now));
  }

  /** Registration order preserves the former frame order within each explicit phase. */
  private registerFeatureParticipants(): void {
    this.features
      .register({
        id: 'persistence',
        updates: { 'frame-start': (dt) => this.persistence.update(dt) },
      })
      .register({
        id: 'weather',
        updates: { 'frame-start': (dt) => this.weather.update(dt) },
        snapshot: () => ({ weather: this.weather.snapshot() }),
      })
      .register({
        id: 'campfire-effects',
        updates: { 'frame-start': (dt) => this.campfireEffects.update(dt) },
      });

    if (this.advancementsEnabled) {
      this.features.register({
        id: 'advancements',
        updates: { 'frame-start': (dt) => this.updateAdvancementBiomes(dt) },
        snapshot: () => ({
          advancements: this.advancementTracker?.unlockedIds() ?? [...this.savedAdvancements],
        }),
      });
    } else {
      this.features.register({
        id: 'advancements-disabled-state',
        snapshot: () => ({ advancements: [...this.savedAdvancements] }),
      });
    }

    if (isMechanicEnabled(this.featureProfile, 'navigation')) {
      this.features.register({
        id: 'navigation-waypoint',
        snapshot: () => ({
          waypoint: this.navigationHud?.waypointSnapshot()
            ?? (this.savedWaypoint ? [...this.savedWaypoint] : null),
        }),
      });
    } else {
      this.features.register({
        id: 'navigation-waypoint-disabled-state',
        snapshot: () => ({
          waypoint: this.savedWaypoint ? [...this.savedWaypoint] : null,
        }),
      });
    }

    if (isMechanicEnabled(this.featureProfile, 'beds')) {
      this.features.register({
        id: 'beds',
        updates: { 'frame-start': (dt) => this.beds?.update(dt) },
        snapshot: () => this.beds
          ? { beds: this.beds.snapshots(), respawnBed: this.beds.respawnSnapshot() }
          : {
              beds: this.savedBedSnapshots.map((bed) => ({ ...bed })),
              respawnBed: this.savedRespawnBed ? [...this.savedRespawnBed] : null,
            },
      });
    } else {
      this.features.register({
        id: 'beds-disabled-state',
        snapshot: () => ({
          beds: this.savedBedSnapshots.map((bed) => ({ ...bed })),
          respawnBed: this.savedRespawnBed ? [...this.savedRespawnBed] : null,
        }),
      });
    }

    if (isMechanicEnabled(this.featureProfile, 'farming')) {
      this.features.register({
        id: 'farms',
        updates: { 'frame-start': (dt) => this.farms?.update(dt) },
        snapshot: () => ({ farms: this.farms?.snapshots() ?? [] }),
      });
    } else {
      this.features.register({
        id: 'farms-disabled-state',
        snapshot: () => ({ farms: this.savedFarmSnapshots.map((plot) => ({ ...plot })) }),
      });
    }

    if (isMechanicEnabled(this.featureProfile, 'crafting')) {
      this.features
        .register({
          id: 'furnaces',
          updates: { 'frame-start': (dt) => this.furnaces.update(dt) },
          snapshot: () => ({ furnaces: this.furnaces.snapshot() }),
        })
        .register({
          id: 'furnace-ui',
          updates: { 'frame-start': (dt) => this.furnaceModal.update(dt) },
        });
    } else {
      this.features.register({
        id: 'furnaces-disabled-state',
        snapshot: () => ({ furnaces: this.furnaces.snapshot() }),
      });
    }

    if (isMechanicEnabled(this.featureProfile, 'fishing')) {
      this.features.register({
        id: 'fishing',
        updates: {
          'frame-start': (dt) => this.fishing?.update(dt,
            this.input.isPointerLocked
              && !this.inventoryModal.isOpen
              && !this.furnaceModal.isOpen
              && !this.chestModal.isOpen
              && !this.tradeModal.isOpen
              && !this.enchantModal.isOpen
              && this.hotbar.selectedStack?.id === ItemId.FishingRod
              && !this.vitals.dead),
        },
      });
    }

    this.features.register({
      id: 'status-effects',
      updates: {
        'before-player': (dt) => {
          this.statusEffects.update(dt, this.creativeMode);
          this.camera.rotation.z = this.statusEffects.cameraSway;
        },
      },
      snapshot: () => ({
        armor: this.armor.snapshot(),
        statusEffects: this.statusEffects.snapshots(),
      }),
    });

    if (isMechanicEnabled(this.featureProfile, 'temperature')) {
      this.features.register({
        id: 'temperature',
        updates: { 'before-player': (dt) => this.temperature?.update(dt, this.creativeMode) },
        snapshot: () => ({
          temperature: this.temperature?.temperature ?? this.savedTemperature ?? 50,
        }),
      });
    } else {
      this.features.register({
        id: 'temperature-disabled-state',
        snapshot: () => ({ temperature: this.savedTemperature ?? 50 }),
      });
    }

    this.features
      .register({
        id: 'vitals',
        updates: {
          'after-player': (dt) => this.vitals.update(
            dt,
            this.player.isHeadUnderwater(this.world),
            this.creativeMode
          ),
        },
      })
      .register({
        id: 'mobs',
        updates: { 'after-player': (dt) => this.mobs.update(dt) },
        snapshot: () => ({ mobs: this.mobs.snapshots() }),
      })
      .register({
        id: 'arrows',
        updates: { 'after-player': (dt) => this.arrows.update(dt) },
      })
      .register({
        id: 'drops',
        updates: {
          'frame-end': (dt) => this.drops.update(
            dt,
            this.world,
            this.player.position,
            this.inventory
          ),
        },
      })
      .register({
        id: 'day-night',
        updates: {
          'frame-end': (dt) => this.dayNight.update(
            dt,
            this.player.position,
            this.weather.cloudCover
          ),
        },
        snapshot: () => ({ timeOfDay: this.dayNight.timeOfDay }),
      });

    if (isMechanicEnabled(this.featureProfile, 'world-ambience')) {
      this.features.register({
        id: 'ambient-audio',
        updates: {
          'frame-end': (dt) => this.movementAudio.updateAmbience(
            dt,
            this.dayNight,
            this.weather.getAmbientState()
          ),
        },
      });
    }

    this.features.register({
      id: 'clouds',
      updates: { 'frame-end': (dt) => this.clouds.update(dt, this.player.position, this.weather.cloudCover, this.dayNight.skyBrightness) },
    });

    this.features.register({
      id: 'atmosphere',
      updates: { 'frame-end': () => this.atmosphere.update() },
    });

    this.features
      .register({
        id: 'world-streaming',
        updates: {
          'frame-end': () => this.world.updateStreaming(
            this.player.position.x,
            this.player.position.z
          ),
        },
        snapshot: () => ({ worldEdits: this.world.exportEdits() }),
      })
      .register({
        id: 'particles',
        updates: { 'frame-end': (dt) => this.particles.update(dt) },
      })
      .register({
        id: 'chests',
        snapshot: () => ({ chests: this.chests.snapshots() }),
      })
      .register({
        id: 'audio-preferences',
        snapshot: () => ({ muted: this.audio.muted }),
      });
  }

  private openInventoryScreen(gridSize: 2 | 3): void {
    this.interactions.clearTarget();
    this.overlay.openInventory(gridSize);
  }

  private openChat(): void {
    if (!this.chatHud || this.chatHud.isOpen || this.vitals.dead) return;
    // Suppress the pause menu first: closing chat re-locks and hides it again.
    this.overlay.setPauseUnlockSuppressed(true);
    this.chatHud.open();
    this.input.exitPointerLock();
  }

  private closeInventoryAndResume(): void {
    this.overlay.closeInventoryAndResume();
  }

  private openFurnaceScreen(x: number, y: number, z: number): void {
    this.interactions.clearTarget();
    if (!this.furnaceModal.open(x, y, z)) return;
    this.audio.playInventoryOpen();
    this.overlay.openGameplayModal();
  }

  private closeFurnaceAndResume(): void {
    this.audio.playInventoryClose();
    this.furnaceModal.close();
    this.overlay.resumeGameplay();
  }

  private openCamelStorage(camel: CamelEntity): void {
    if (!camel.state.storage) return;
    this.interactions.clearTarget();
    this.audio.playInventoryOpen();
    this.chestModal.openStorage(
      { slots: camel.state.storage },
      'Camel Storage',
      'Shift-click to move stacks between the Camel and inventory'
    );
    this.overlay.openGameplayModal();
  }

  private openChestScreen(x: number, y: number, z: number): void {
    this.interactions.clearTarget();
    if (!this.chestModal.open(x, y, z)) return;
    this.audio.playChestOpen();
    this.overlay.openGameplayModal();
  }

  private closeChestAndResume(): void {
    this.audio.playChestClose();
    this.chestModal.close();
    this.overlay.resumeGameplay();
  }

  private openTradeScreen(session: TradeSession): void {
    this.interactions.clearTarget();
    if (!this.tradeModal.open(session)) return;
    this.audio.playInventoryOpen();
    this.overlay.openGameplayModal();
  }

  private closeTradeAndResume(): void {
    this.audio.playInventoryClose();
    this.tradeModal.close();
    this.overlay.resumeGameplay();
  }

  private openEnchantingScreen(_x: number, _y: number, _z: number): void {
    if (!this.enchantingEnabled) return;
    this.interactions.clearTarget();
    if (!this.enchantModal.open()) return;
    this.audio.playInventoryOpen();
    this.overlay.openGameplayModal();
  }

  private closeEnchantAndResume(): void {
    this.audio.playInventoryClose();
    this.enchantModal.close();
    this.overlay.resumeGameplay();
  }

  private breakChestAt(x: number, y: number, z: number): void {
    if (this.chestModal.isOpenAt(x, y, z)) this.closeChestAndResume();
    this.chests.breakAt(x, y, z);
  }

  /** Preserve block cleanup without loading crop simulation in worlds that disable farming. */
  private clearDisabledFarmCrop(x: number, y: number, z: number): boolean {
    const block = this.world.getBlock(x, y, z);
    if (block !== BlockId.FarmlandDry && block !== BlockId.FarmlandWet) return false;
    const cropBlock = this.world.getBlock(x, y + 1, z);
    if (getCropForBlock(cropBlock)) this.world.setBlock(x, y + 1, z, BlockId.Air);
    return false;
  }

  /** Keep beds editable and their saved state accurate without loading sleep/respawn logic. */
  private breakDisabledBed(x: number, y: number, z: number, drop: boolean): void {
    const block = this.world.getBlock(x, y, z);
    if (block !== BlockId.BedFoot && block !== BlockId.BedHead) return;
    const bedIndex = this.savedBedSnapshots.findIndex((bed) =>
      (bed.footX === x && bed.footY === y && bed.footZ === z)
      || (bed.headX === x && bed.headY === y && bed.headZ === z)
    );
    let bed = bedIndex >= 0 ? this.savedBedSnapshots[bedIndex] : null;

    if (!bed) {
      const expectedPartner = block === BlockId.BedFoot ? BlockId.BedHead : BlockId.BedFoot;
      const offset = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dz]) =>
        this.world.getBlock(x + dx, y, z + dz) === expectedPartner
      );
      if (!offset) return;
      const [dx, dz] = offset;
      bed = block === BlockId.BedFoot
        ? { footX: x, footY: y, footZ: z, headX: x + dx, headY: y, headZ: z + dz }
        : { footX: x + dx, footY: y, footZ: z + dz, headX: x, headY: y, headZ: z };
    }

    if (this.world.getBlock(bed.footX, bed.footY, bed.footZ) === BlockId.BedFoot) {
      this.world.setBlock(bed.footX, bed.footY, bed.footZ, BlockId.Air);
    }
    if (this.world.getBlock(bed.headX, bed.headY, bed.headZ) === BlockId.BedHead) {
      this.world.setBlock(bed.headX, bed.headY, bed.headZ, BlockId.Air);
    }
    for (let index = this.savedBedSnapshots.length - 1; index >= 0; index--) {
      const savedBed = this.savedBedSnapshots[index];
      if (
        (savedBed.footX === bed.footX && savedBed.footY === bed.footY && savedBed.footZ === bed.footZ)
        || (savedBed.headX === bed.headX && savedBed.headY === bed.headY && savedBed.headZ === bed.headZ)
      ) {
        this.savedBedSnapshots.splice(index, 1);
      }
    }
    if (this.savedRespawnBed
      && this.savedRespawnBed[0] === bed.footX
      && this.savedRespawnBed[1] === bed.footY
      && this.savedRespawnBed[2] === bed.footZ) {
      this.savedRespawnBed = null;
    }
    if (drop) {
      this.drops.spawnDrop(
        bed.footX + 0.5,
        bed.footY + 0.5,
        bed.footZ + 0.5,
        createStack(ItemId.Bed)
      );
    }
  }

  /** Probes the player's biome once per second and unlocks any visit advancement. */
  private updateAdvancementBiomes(dt: number): void {
    const tracker = this.advancementTracker;
    if (!tracker) return;
    this.advancementBiomeElapsed += dt;
    if (this.advancementBiomeElapsed < 1) return;
    this.advancementBiomeElapsed = 0;
    const { x, y, z } = this.player.position;
    tracker.visitBiome(this.world.terrainGen.getBiomeLabelAt(x, y, z));
  }

  /**
   * Spills the player's inventory and equipped armor as ground items at the
   * death point when the keep-inventory mechanic is switched off. The 'player'
   * drop source keeps these drops available even while the loot-drops mechanic
   * is off, and respawn then starts from the now-empty inventory.
   */
  private spillPlayerLoot(): void {
    const { x, y, z } = this.player.position;
    const spawn = (stack: ItemStack) => {
      this.drops.spawnDrop(x, y, z, { ...stack }, undefined, 0.35, 'player');
    };
    for (const stack of drainStacks(this.inventory.slots)) spawn(stack);
    for (const slot of ['helmet', 'chestplate', 'leggings', 'boots'] as const) {
      const stack = this.armor.get(slot);
      if (!stack) continue;
      spawn(stack);
      this.armor.set(slot, null, false);
    }
  }

  private loop(now: number): void {
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    // Scripted perf phases advance before the frame so their workload is measured by it.
    if (this.perfScripted && !this.perfScripted.isDone && this.overlay.isInWorld) {
      this.perfScripted.tick(dt);
    }

    const perfWorkStart = this.perfCapture ? performance.now() : 0;
    this.update(dt);
    this.thirdPersonView?.update(this.vitals.dead ? 0 : dt, {
      ...this.heldItemView.thirdPersonActions,
      equipped: this.hotbar.selectedStack,
      armor: this.armor.snapshot(),
      mounted: this.camelRiding?.isRiding ?? false,
    });
    this.voxelRayShadows?.update(performance.now());
    if (this.shaderPipeline) this.shaderPipeline.render();
    else this.renderer.render(this.scene, this.camera);
    this.input.endFrame();

    if (this.perfCapture && this.overlay.isInWorld) {
      this.perfCapture.record(rawDt * 1000, performance.now() - perfWorkStart, now);
    }

    requestAnimationFrame((next) => this.loop(next));
  }

  private update(dt: number): void {
    if (this.input.consumeKeyPress('KeyM')) {
      this.overlay.toggleAudio();
    }

    if (this.input.consumeKeyPress('F3')) {
      this.debugHud.toggle();
    }

    if (this.perfCapture && !this.perfFinalized && this.input.consumeKeyPress('F8')) {
      this.finalizePerfReport();
    }

    // While on the main menu (not actively inside a world), pause world simulation
    // and in-world audio so ambient beds, thunder, furnaces, and autosave stay silent.
    if (!this.overlay.isInWorld) {
      this.touchControls.setVisible(false);
      this.atmosphere.update();
      this.world.updateStreaming(this.player.position.x, this.player.position.z);
      return;
    }

    const modalOpen =
      this.inventoryModal.isOpen || this.furnaceModal.isOpen || this.chestModal.isOpen
      || this.tradeModal.isOpen || this.enchantModal.isOpen;
    this.touchControls.setVisible(
      this.input.isTouchGameplay && !modalOpen && !this.vitals.dead
    );
    this.touchControls.syncPlayerState(
      this.player.flyMode,
      this.player.crouching,
      this.camelRiding?.isRiding ?? false
    );

    this.features.update('frame-start', dt);

    // Toggle workstation/inventory screens with [E] or close with [Escape].
    if (
      this.inventoryModal.isOpen || this.furnaceModal.isOpen || this.chestModal.isOpen
      || this.tradeModal.isOpen || this.enchantModal.isOpen
    ) {
      if (this.input.consumeKeyPress('KeyE')) {
        if (this.furnaceModal.isOpen) this.closeFurnaceAndResume();
        else if (this.chestModal.isOpen) this.closeChestAndResume();
        else if (this.tradeModal.isOpen) this.closeTradeAndResume();
        else if (this.enchantModal.isOpen) this.closeEnchantAndResume();
        else this.closeInventoryAndResume();
      }
    } else if (this.input.isPointerLocked && this.input.consumeKeyPress('KeyE')) {
      this.openInventoryScreen(2);
    }

    if (
      this.input.isPointerLocked &&
      !this.vitals.dead &&
      !this.inventoryModal.isOpen &&
      !this.furnaceModal.isOpen &&
      !this.chestModal.isOpen &&
      !this.tradeModal.isOpen &&
      !this.enchantModal.isOpen
    ) {
      if (!(this.camelRiding?.isRiding ?? false) && this.input.consumeKeyPress('KeyF')) {
        this.player.flyMode = !this.player.flyMode;
        this.player.velocity.y = 0;
        this.audio.playModeToggle();
        this.overlay.updateStatus(this.creativeMode, this.player.flyMode);
      }

      if (this.input.consumeKeyPress('KeyC') && this.creativeModeAccessEnabled) {
        this.toggleCreativeMode();
      }

      // Toss 1 held item with [Q]
      if (this.input.consumeKeyPress('KeyQ')) {
        this.interactions.tossHeldSingleItem();
      }

      // Chat command line: [T] opens time/weather controls (/help lists commands).
      if (this.input.consumeKeyPress('KeyT')) {
        this.openChat();
      }
      if (this.input.consumeKeyPress('KeyY')
        && isMechanicEnabled(this.featureProfile, 'weather')) {
        this.weather.cycleWeather();
        this.audio.playModeToggle();
      }
      if (this.dayNight.enabled && this.input.isKeyDown('BracketLeft')) {
        this.dayNight.advanceTime(-dt * 0.22);
      }
      if (this.dayNight.enabled && this.input.isKeyDown('BracketRight')) {
        this.dayNight.advanceTime(dt * 0.22);
      }

      this.player.updateLook(this.input);
      const previousHotbarIndex = this.hotbar.selectedIndex;
      this.hotbar.update(this.input);
      if (this.hotbar.selectedIndex !== previousHotbarIndex) {
        this.audio.playHotbarSelect();
      }

      const wasGrounded = this.player.onGround;
      const impactVelocity = this.player.velocity.y;
      const startX = this.player.position.x;
      const startZ = this.player.position.z;
      const swimming = this.player.isInWater(this.world);
      const wantsToSprint =
        this.input.isKeyDown('ControlLeft') || this.input.isKeyDown('ControlRight');
      const sprinting =
        !this.creativeMode && this.vitals.canSprint && !this.player.crouching && wantsToSprint;
      const maxStep = 1 / 90;
      this.features.update('before-player', dt);
      const weatherMovementScale = this.weather.getMovementSpeedMultiplier(
        this.armor.hasFullGoldSet
      ) * (this.temperature?.movementMultiplier ?? 1) * this.statusEffects.movementMultiplier;
      let remaining = dt;
      while (remaining > 0 && !this.vitals.dead) {
        const step = Math.min(remaining, maxStep);
        if (!this.camelRiding?.update(step, this.input)) {
          this.player.updatePhysics(
            step,
            this.input,
            this.world,
            weatherMovementScale,
            this.creativeMode || this.vitals.canSprint
          );
        }
        remaining -= step;
      }
      this.movementAudio.updateMovement(dt, wasGrounded, impactVelocity);
      if (!(this.camelRiding?.isRiding ?? false) && !wasGrounded && this.player.onGround) {
        this.vitals.applyFallDamage(impactVelocity);
      }
      if (!this.creativeMode && !(this.camelRiding?.isRiding ?? false)) {
        const traveled = Math.hypot(this.player.position.x - startX, this.player.position.z - startZ);
        this.vitals.addMovementExhaustion(traveled, sprinting, swimming);
        if (wasGrounded && !this.player.onGround && this.input.isKeyDown('Space')) {
          this.vitals.addExhaustion(sprinting ? 0.2 : 0.08);
        }
      }
      this.features.update('after-player', dt);

      if (this.vitals.dead) {
        this.interactions.clearTarget();
      } else {
        this.interactions.updateTarget();
        this.interactions.update(dt, this.creativeMode);
      }
    } else {
      this.camera.rotation.z = 0;
      this.interactions.clearTarget();
    }

    const horizSpeed = this.player.onGround
      ? Math.hypot(this.player.velocity.x, this.player.velocity.z)
      : 0;
    const activelyMining =
      this.input.isPointerLocked &&
      !this.inventoryModal.isOpen &&
      !this.furnaceModal.isOpen &&
      !this.chestModal.isOpen &&
      !this.tradeModal.isOpen &&
      !this.enchantModal.isOpen &&
      this.interactions.activelyMining;

    this.heldItemView.setEquipped(this.hotbar.selectedStack);
    if (!this.vitals.dead) {
      this.heldItemView.update(dt, horizSpeed, activelyMining, this.player.crouching);
    }

    this.features.update('frame-end', dt);
    this.debugHud.update(
      dt,
      this.player,
      this.world,
      this.dayNight,
      this.weather,
      this.mobs,
      this.interactions.currentHit,
      this.seedLabel,
      this.creativeMode
    );
    this.navigationHud?.update(dt);
  }

  private toggleCreativeMode(): void {
    if (!this.creativeModeAccessEnabled) return;
    this.creativeMode = !this.creativeMode;
    this.audio.playModeToggle();
    if (this.creativeMode) {
      // Populate empty hotbar slots with the full creative building palette if empty
      for (let i = 0; i < HOTBAR_BLOCKS.length; i++) {
        if (!this.inventory.getSlot(i)) {
          this.inventory.setSlot(i, createStack(HOTBAR_BLOCKS[i] as number, 64));
        }
      }
    }
    this.overlay.updateStatus(this.creativeMode, this.player.flyMode);
  }

  private findRespawnPoint(): THREE.Vector3 {
    const bedLocation = this.beds?.getRespawnBedLocation() ?? null;
    if (bedLocation) this.world.generateInitialArea(bedLocation.x, bedLocation.z, 2);
    const bedRespawn = this.beds?.getRespawnPoint() ?? null;
    if (bedRespawn) return bedRespawn;
    const worldSpawn = this.world.findSpawnPoint();
    this.world.generateInitialArea(worldSpawn.x, worldSpawn.z, 2);
    return worldSpawn;
  }

  private createSaveSnapshot(): GameSaveSnapshot {
    return this.features.capture({
      player: {
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        flyMode: this.player.flyMode,
        health: this.vitals.health,
        hunger: this.vitals.hunger,
        saturation: this.vitals.saturation,
      },
      inventory: this.inventory.snapshot(),
      selectedHotbar: this.hotbar.selectedIndex,
      creativeMode: this.creativeMode,
    });
  }
}
