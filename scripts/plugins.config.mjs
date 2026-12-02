// Site-only facts about each plugin that the plugin repos don't hold.
// Order here is the order on the site. status: 'live' (has a page), 'pending' (Coming soon, waiting for Fab approval).
// problem: the question a visitor arrives with, shown on the home page.
// color: only needed when the repo has no listing.json.
export const PLUGINS = [
  { slug: 'replicated-ism', repo: 'ReplicatedISM', cats: ['Multiplayer'], status: 'live',
    rel: ['replication-debugger', 'precise-net-clock'], problem: 'Instanced meshes I add on the server never reach clients' },
  { slug: 'crash-inspector', repo: 'CrashInspector', cats: ['Debugging'], status: 'live',
    rel: ['save-game-inspector', 'blueprint-status-scanner'], problem: "Players send crash reports I can't read" },
  { slug: 'team-git', repo: 'TeamGit', cats: ['Editor'], status: 'live',
    rel: ['bulk-asset-actions', 'blueprint-status-scanner'], problem: 'Git keeps fighting our binary assets' },
  { slug: 'replication-debugger', repo: 'ReplicationDebugger', cats: ['Multiplayer', 'Debugging'], status: 'live',
    rel: ['replicated-ism', 'online-session-doctor'], problem: 'My multiplayer game uses too much bandwidth' },
  { slug: 'precise-net-clock', repo: 'PreciseNetClock', cats: ['Multiplayer'], status: 'live',
    rel: ['replication-debugger', 'replicated-ism'], problem: 'Clients and server disagree on the time' },
  { slug: 'online-session-doctor', repo: 'OnlineSessionDoctor', cats: ['Multiplayer', 'Debugging'], status: 'live',
    rel: ['replication-debugger', 'precise-net-clock'], problem: "My Steam or EOS sessions don't show up" },
  { slug: 'save-game-inspector', repo: 'SaveGameInspector', cats: ['Debugging'], status: 'live',
    rel: ['crash-inspector', 'blueprint-status-scanner'], problem: "A player's save file won't load" },
  { slug: 'level-heatmap', repo: 'LevelHeatmap', cats: ['Performance'], status: 'live',
    rel: ['bulk-asset-actions', 'replication-debugger'], problem: 'My level is slow to render' },
  { slug: 'blueprint-status-scanner', repo: 'BlueprintErrorScanner', cats: ['Debugging', 'Editor'], status: 'live',
    rel: ['crash-inspector', 'bulk-asset-actions'], problem: "Some Blueprints are broken and I don't know which", color: '#2F8CFF' },
  { slug: 'bulk-asset-actions', repo: 'UltimateAssetActionLibrary', cats: ['Editor'], status: 'live',
    rel: ['team-git', 'blueprint-status-scanner'], problem: 'I need to change a setting on hundreds of assets', color: '#FF7A00' },
  { slug: 'streaming-preloader', repo: 'StreamingPreloader', cats: ['World Partition'], status: 'pending',
    rel: ['level-heatmap', 'precise-net-clock'], problem: 'Players fall through the world after a teleport' },
];

// In development: shown only in the Coming soon strip, from their .uplugin name and description.
export const SOON = ['BuildErrorDoctor', 'EditorStartupDoctor', 'ReplayInspector', 'WPInspector'];
