// Site-only facts about each plugin that the plugin repos don't hold.
// Order here is the order on the site. status: 'live' (has a page) or 'pending' (shown only under Coming soon, while Fab reviews it).
// problem: the question a visitor arrives with, shown on the home page.
// fab: the listing id from the fab.com page address (fab.com/listings/<id>). Not the id in the .uplugin FabURL: that one is
// the launcher's product id and gives a 404 on the web. Copy it from the seller page, https://www.fab.com/sellers/dondev.
// color: only needed when the repo has no listing.json.
export const PLUGINS = [
  { slug: 'replicated-ism', repo: 'ReplicatedISM', fab: 'b1b32700-116c-4ddc-ac97-9a9777b45f1e', cats: ['Multiplayer'], status: 'live',
    rel: ['replication-debugger', 'precise-net-clock'], problem: 'Instanced meshes I add on the server never reach clients' },
  { slug: 'crash-inspector', repo: 'CrashInspector', fab: 'c4215b66-bb3d-4443-bf41-1be9e920a4a0', cats: ['Debugging'], status: 'live',
    rel: ['save-game-inspector', 'blueprint-status-scanner'], problem: "Players send crash reports I can't read" },
  { slug: 'team-git', repo: 'TeamGit', fab: '7e09091f-9d51-469d-a95a-42daa5fa72df', cats: ['Editor'], status: 'live',
    rel: ['bulk-asset-actions', 'blueprint-status-scanner'], problem: "My Git plugin doesn't support file locks" },
  { slug: 'replication-debugger', repo: 'ReplicationDebugger', fab: '857c4531-cef7-45d8-9326-693d5c5573c5', cats: ['Multiplayer', 'Debugging'], status: 'live',
    rel: ['replicated-ism', 'online-session-doctor'], problem: 'My multiplayer game uses too much bandwidth' },
  { slug: 'precise-net-clock', repo: 'PreciseNetClock', fab: 'e712502b-ce8e-4bbc-b310-dbfe16cbe602', cats: ['Multiplayer'], status: 'live',
    rel: ['replication-debugger', 'replicated-ism'], problem: "I don't have an accurate server clock synced to clients" },
  { slug: 'online-session-doctor', repo: 'OnlineSessionDoctor', fab: '28cf418f-2d1d-4274-9fa9-a6aa9f43b5ce', cats: ['Multiplayer', 'Debugging'], status: 'live',
    rel: ['replication-debugger', 'precise-net-clock'], problem: "My Steam or EOS sessions don't show up" },
  { slug: 'save-game-inspector', repo: 'SaveGameInspector', fab: 'caa28cf5-3790-44f8-8773-6999652e1598', cats: ['Debugging'], status: 'live',
    rel: ['crash-inspector', 'blueprint-status-scanner'], problem: "A player's save file won't load" },
  { slug: 'level-heatmap', repo: 'LevelHeatmap', fab: 'b2dfeb06-3556-4b59-be8d-bf9e3c10764d', cats: ['Performance'], status: 'live',
    rel: ['bulk-asset-actions', 'replication-debugger'], problem: "I can't see where my level's performance is bad" },
  { slug: 'blueprint-status-scanner', repo: 'BlueprintErrorScanner', fab: 'f9071603-40b5-4f08-8fda-139a95b54144', cats: ['Debugging', 'Editor'], status: 'live',
    rel: ['crash-inspector', 'bulk-asset-actions'], problem: "Some Blueprints are broken and I don't know which", color: '#2F8CFF' },
  { slug: 'bulk-asset-actions', repo: 'UltimateAssetActionLibrary', fab: 'd6dcfc01-6503-4c9c-a836-51a1f883b067', cats: ['Editor'], status: 'live',
    rel: ['team-git', 'blueprint-status-scanner'], problem: 'I need to change a setting on hundreds of assets', color: '#FF7A00' },
  { slug: 'streaming-preloader', repo: 'StreamingPreloader', fab: 'e9d81ab8-38c9-41ee-896a-c61fc99fbbab', cats: ['World Partition'], status: 'live',
    rel: ['level-heatmap', 'precise-net-clock'], problem: 'Players fall through the world after a teleport' },
  { slug: 'world-partition-inspector', repo: 'WPInspector', fab: 'fc0530db-a89c-48a0-ace1-9820f8d63a36', cats: ['World Partition', 'Debugging'], status: 'live',
    rel: ['streaming-preloader', 'level-heatmap'], problem: "I can't tell why an actor is or isn't loaded" },
  { slug: 'montage-debugger', repo: 'MontageDebugger', fab: '2ddfb143-6a5f-4417-93fc-c98446c43783', cats: ['Animation', 'Debugging'], status: 'live',
    rel: ['ai-perception-debugger', 'blueprint-status-scanner'], problem: 'Play Montage does nothing' },
  { slug: 'ai-pathfinding-doctor', repo: 'PathfindingDoctor', fab: '49761c6a-0e61-46ac-a257-2fa2ab06f274', cats: ['AI', 'Debugging'], status: 'live',
    rel: ['ai-perception-debugger', 'world-partition-inspector'], problem: "My AI won't move and I can't tell why" },
  { slug: 'anti-wallhack-net-culler', repo: 'AntiWallhackCuller', fab: 'b4bcf2e0-d739-4960-92f3-5609ed98dfc4', cats: ['Multiplayer'], status: 'live',
    rel: ['replication-debugger', 'online-session-doctor'], problem: 'Cheaters can see enemies through walls' },
  // In Fab review (Build Error Doctor, Editor Startup Doctor and Replay File Inspector since 2026-12-06, AI Perception
  // Debugger since 2026-12-09, Rubber-Banding Debugger by 2026-12-11). When Fab approves one, add its listing id (fab:) and set status: 'live'.
  { slug: 'build-error-doctor', repo: 'BuildErrorDoctor', cats: ['Debugging', 'Editor'], status: 'pending',
    rel: ['blueprint-status-scanner', 'crash-inspector'], problem: "My C++ build fails with errors I don't understand" },
  { slug: 'editor-startup-doctor', repo: 'EditorStartupDoctor', cats: ['Performance', 'Editor'], status: 'pending',
    rel: ['level-heatmap', 'blueprint-status-scanner'], problem: 'My editor takes too long to open' },
  { slug: 'replay-file-inspector', repo: 'ReplayInspector', cats: ['Debugging'], status: 'pending',
    rel: ['replication-debugger', 'save-game-inspector'], problem: "A replay file won't play" },
  { slug: 'ai-perception-debugger', repo: 'PerceptionDebugger', cats: ['AI', 'Debugging'], status: 'pending',
    rel: ['ai-pathfinding-doctor', 'montage-debugger'], problem: "My AI can't see or hear the player" },
  { slug: 'rubber-banding-debugger', repo: 'RubberBandDebugger', cats: ['Multiplayer', 'Debugging'], status: 'pending',
    rel: ['replication-debugger', 'precise-net-clock'], problem: 'My multiplayer character snaps back' },
];

// In development: shown only in the Coming soon strip, from their .uplugin name and description.
export const SOON = [];
