---
title: "Why your Steam or EOS sessions don't show up in Unreal Engine"
description: "Causes of missing Steam and EOS sessions in Unreal: the fallback to the Null subsystem, Steam AppID rules by engine version, the lobby search key, and more."
date: 2026-12-03T12:54:00Z
tags: ["Multiplayer", "Online"]
plugin: online-session-doctor
---

A session that does not show up in a search usually produces no error on screen. The engine falls back to another subsystem, removes lobbies from the results or ignores a setting, and reports it in a log line. This post lists common causes, with the place in the engine source for each one, and describes how the Online Session Doctor plugin reports them.

## Background

Two mistakes cost us the most time. We forgot to set the Steam AppID, and sessions did not load correctly. We also forgot to start the session and host it correctly.

Creating a session does not host a game. The [session interface](https://dev.epicgames.com/documentation/en-us/unreal-engine/online-subsystem-session-interface-in-unreal-engine) has separate steps to create, start, end and destroy a session, and the host also has to accept connections, for example by opening the map with `?listen`.

![A session goes through create, start, advertised, search and filters for build, search key and settings before a player sees it. It can drop out at each step](../../assets/blog/online-session-doctor/01_session-path.webp)

We found each of these by reading logs, searching forum posts and trying the Advanced Sessions plugin.

## Steam is disabled in Play In Editor

In `OnlineSubsystemSteam.cpp`, an editor build enables Steam only when the process is a dedicated server or was started with `-game`. In Play In Editor, Steam is off and the game uses a different subsystem.

Test Steam sessions in **Standalone Game**, with `-game`, or in a packaged Development build, with the Steam client running. Epic's [Steam setup guide](https://dev.epicgames.com/documentation/en-us/unreal-engine/online-subsystem-steam-interface-in-unreal-engine) covers the rest of the configuration.

## Fallback to the Null subsystem

When the default online subsystem fails to load, `OnlineSubsystemModule.cpp` loads the Null subsystem. The log warning for this fallback is commented out in the engine source. The Null subsystem supports sessions, so creating and finding sessions keeps working, but it finds sessions on the local network only.

![When the Steam subsystem fails to load, the engine loads the Null subsystem without a log warning, and searches find sessions on the local network instead of Steam lobbies](../../assets/blog/online-session-doctor/02_null-fallback.webp)

Steam can fail to load for several reasons. `BaseEngine.ini` has `bEnabled=false` under `[OnlineSubsystemSteam]`, so `DefaultPlatformService=Steam` alone does not enable it. A disabled plugin or a failed Steam start has the same result.

## Steam AppID handling by engine version

`BaseEngine.ini` sets `SteamDevAppId=0`. What happens with a zero AppID depends on the engine version:

| Engine | Behaviour with `SteamDevAppId=0` |
|---|---|
| 5.4 and 5.5 | The engine writes `SteamDevAppId` to `steam_appid.txt` before starting Steam. With 0 it logs "Steam App Id provided (0) is invalid" and "Could not set up the steam environment! Falling back to another OSS." |
| 5.6 to 5.8 | The engine does not write the file. Steam starts and reads `steam_appid.txt` next to the executable. Without that file, Steam fails to start. |
| Shipping, all versions | `SteamDevAppId` is not read. The AppID comes from Steam when the game is launched through it, or from a `steam_appid.txt` you ship. |

Online Session Doctor's config check applies these rules:

```cpp
// SteamDevAppId is read by every build except Shipping (BaseEngine.ini sets it to 0). UE 5.4 and 5.5 write it into
// steam_appid.txt before starting Steam and give up when it is 0; UE 5.6+ start Steam anyway and let it read steam_appid.txt.
const int32 AppId = C.Int(SecSteam, TEXT("SteamDevAppId"), 0);
const bool bOldWriter = C.S.EngineMinor <= 5;
if (AppId <= 0 && (bOldWriter || !C.S.bSteamAppIdFileFound))
{
	C.Add(TEXT("STEAM_NO_APPID"), EOsdSeverity::Error,
		TEXT("No Steam AppID: SteamDevAppId is 0"), /* ...why it breaks, and the fix... */);
}
```

AppID 480 (Spacewar) is the shared test app. Every developer who tests with it shares one lobby list. `FOnlineSessionSearch` sets `MaxSearchResults` to 1 by default, so another developer's lobby can be the only result returned, and your own session is missing from the list.

## Lobbies from other builds are removed

Each session has a build id. When Steam returns lobbies, the engine compares each lobby's build id with its own and removes the ones that differ. It logs the warning "Removed incompatible build" for each. A host and a client on different builds do not see each other's sessions.

## Lobby search key by engine version

A search returns lobbies (sessions hosted by players) only when the query asks for them. Without the key, Steam searches dedicated servers. The key that `FindSessions` in `OnlineSessionInterfaceSteam.cpp` checks changed between versions:

| Engine | Steam searches lobbies when the query sets |
|---|---|
| 5.4 | `SEARCH_PRESENCE` |
| 5.5 and 5.6 | `SEARCH_PRESENCE` or `SEARCH_LOBBIES` |
| 5.7 and 5.8 | `SEARCH_LOBBIES` |

A project that sets only `SEARCH_PRESENCE` finds lobbies on 5.4 to 5.6 and searches dedicated servers after an upgrade to 5.7.

## Net driver definitions

Connecting players over Steam requires the Steam net driver as the game net driver. `BaseEngine.ini` already defines a `GameNetDriver` entry that uses `IpNetDriver`. The engine looks up a definition with `FindByPredicate`, which returns the first entry with that name. A Steam entry added with `+NetDriverDefinitions=` comes after the engine's entry and is not used. Add this line above your entries:

```ini
!NetDriverDefinitions=ClearArray
```

## Session names

Creating a session with a name that already exists fails with "Cannot create session 'GameSession': session already exists". Joining a session while one with the same name exists fails in the same way. If the previous match did not destroy its session, the next create or join fails.

## EOS encryption key name

On [EOS](https://dev.epicgames.com/documentation/en-us/unreal-engine/online-subsystem-eos-plugin-in-unreal-engine), the encryption key setting was named `EncryptionKey` in older versions. `BaseGame.ini` contains `+IniKeyDenylist=EncryptionKey`, which removes that key from packaged builds. EOS then works in the editor and fails in the packaged game. The setting is now named `ClientEncryptionKey`, and a comment in `EOSSettings.h` gives this reason for the rename.

## What Online Session Doctor checks

![Examples of the checks in four groups: configuration, Steam, EOS and sessions](../../assets/blog/online-session-doctor/04_checks.webp)

- **Config Check** reads the ini files and the command line without starting the game. It has 30 checks for Steam and EOS. Each finding states why it breaks sessions, what to change and which file to edit.
- **Live Monitor** records each create, start, end, destroy, find and join while the game runs, with the reason for each failure. For a Steam search it reports how many lobbies Steam returned and how many the engine removed for a different build id.
- **Host vs Client** compares a snapshot from each machine: build id, AppID, EOS artifact, net driver, and the host's session settings against the client's search. It lists the differences in order of severity.

![A Steam search that returned 31 lobbies and no usable results, with the reason for each group](../../assets/plugins/online-session-doctor/04_steam.webp)

The plugin reads and does not write. It does not change ini files and does not read the EOS client secret or encryption keys. Its runtime module is excluded from Shipping builds.

## Usage

Open **Tools > Online Session Doctor**. The config check runs when the panel opens. Click **Launch Standalone** to start the game outside PIE, then create, find and join a session. `osd.Overlay 1` shows each step on screen.

The find-complete delegate passes a success flag only. The results are in your search object, which the plugin cannot see. To have the search explained, pass the search object to the plugin from your handler:

```cpp
#if !UE_BUILD_SHIPPING
#include "OsdSessionMonitorApi.h"
#endif

void UMyGameInstance::OnFindSessionsComplete(bool bSuccess)
{
#if !UE_BUILD_SHIPPING
	OnlineSessionDoctor::NoteSearchResults(*SessionSearch);
#endif
	// ... your code
}
```

With this call, the monitor also reports a search that stopped at `MaxSearchResults`, results from another build id, full sessions, and a query without the lobby key. The [quick start](/docs/online-session-doctor/quick-start/) and the [config check reference](/docs/online-session-doctor/config-check/) list every check.
