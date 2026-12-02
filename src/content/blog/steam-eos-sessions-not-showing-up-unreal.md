---
title: "Why your Steam or EOS sessions don't show up in Unreal Engine"
description: "The silent ways Unreal's online sessions fail: the fall back to Null, Steam AppID rules that changed in 5.6, a lobby search key that changed in 5.7, and more."
date: 2026-12-03T12:54:00Z
tags: ["Multiplayer", "Online"]
plugin: online-session-doctor
---

"My sessions don't show up" almost never comes with an error. The engine falls back to another subsystem, drops lobbies, or ignores a setting, and tells you in a warning line you'll only find if you already know what to look for. This post walks through the most common ones, with where each one lives in the engine source.

## The two that got us

The first one was the Steam AppID. We forgot to set it, and sessions just didn't work properly. Nothing on screen said "you forgot the AppID".

The second was forgetting to start the session and host it correctly. Creating a session isn't the same as hosting a game: the [session interface](https://dev.epicgames.com/documentation/en-us/unreal-engine/online-subsystem-session-interface-in-unreal-engine) expects you to create, start, end and destroy sessions in order, and the host still has to be listening for connections, for example by opening the map with `?listen`. Get that wrong and clients can find a session they then can't join.

Before Online Session Doctor, finding either of those meant reading logs, searching forum posts and trying the Advanced Sessions plugin. That's a lot of time for a missing number in an ini file.

## Steam doesn't run in Play In Editor

This one catches nearly everyone once, and Epic's [Steam setup guide](https://dev.epicgames.com/documentation/en-us/unreal-engine/online-subsystem-steam-interface-in-unreal-engine) is worth reading alongside it. In `OnlineSubsystemSteam.cpp`, editor builds only enable Steam when the process is a dedicated server or was started with `-game`. Press Play in the editor and Steam is off, by design.

So test Steam sessions in **Standalone Game**, with `-game`, or in a packaged Development build, with the Steam client running. Anything you see in PIE is a different subsystem.

## The silent fall back to Null

When the online subsystem you asked for fails to load, `OnlineSubsystemModule.cpp` loads the Null subsystem instead. The warning that would tell you about it is commented out in the engine source. Null supports sessions, so your game carries on, creates sessions and searches for them, and only finds things on the local network.

Steam fails to load more easily than you'd think. `BaseEngine.ini` ships `[OnlineSubsystemSteam]` with `bEnabled=false`, so setting `DefaultPlatformService=Steam` isn't enough on its own. A missing plugin or a failed Steam start ends up in the same place: Null, quietly.

## The Steam AppID trap

`BaseEngine.ini` also sets `SteamDevAppId=0`. What happens next depends on your engine version, which makes this one confusing to search for:

- **UE 5.4 and 5.5** write `SteamDevAppId` into `steam_appid.txt` before starting Steam. When it's 0 they log "Steam App Id provided (0) is invalid", then "Could not set up the steam environment! Falling back to another OSS.", and you're on Null.
- **UE 5.6 and newer** don't write the file any more. They start Steam anyway, and Steam reads `steam_appid.txt` next to the executable itself. No file, no AppID, and Steam fails to start.
- **Shipping builds** ignore `SteamDevAppId` in every version, because the whole block is compiled out. They get the AppID from Steam when launched through it, or from a `steam_appid.txt` you ship.

Online Session Doctor's config check encodes exactly those rules:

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

Then there's AppID 480, Spacewar, the shared test app everyone uses. It works, but every developer testing with it is in the same lobby list. `FOnlineSessionSearch` defaults `MaxSearchResults` to 1, so a stranger's lobby can take your only result slot, and your own session "doesn't show up" even though it's right there.

## Lobbies from another build are dropped

Every session carries a build id. When Steam returns lobbies, the engine compares each one with its own and removes the ones that don't match, with a warning: "Removed incompatible build". That's the right behaviour, since two different builds probably can't play together. It just means a host and a client on different builds see nothing, and the reason is one warning line among hundreds.

## The lobby search key changed between versions

A search only returns lobbies, the sessions players host, if the query asks for them. Without that, Steam searches dedicated servers instead, and a hosted lobby never comes back. The key it checks changed:

| Engine | Steam searches lobbies when the query sets |
|---|---|
| 5.4 | `SEARCH_PRESENCE` |
| 5.5 and 5.6 | `SEARCH_PRESENCE` or `SEARCH_LOBBIES` |
| 5.7 and 5.8 | `SEARCH_LOBBIES` |

That's from `FindSessions` in `OnlineSessionInterfaceSteam.cpp` in each version. A project that started on 5.4 with `SEARCH_PRESENCE` keeps working on 5.5 and 5.6, then quietly starts searching servers after the upgrade to 5.7.

## The net driver entry the engine never uses

To connect players over Steam you swap the game net driver for the Steam one. `BaseEngine.ini` already defines a `GameNetDriver` entry using `IpNetDriver`, and the engine looks definitions up with `FindByPredicate`, so the first entry with that name wins. A Steam entry added with `+NetDriverDefinitions=` lands after Epic's and is never used. Put this above your own entries:

```ini
!NetDriverDefinitions=ClearArray
```

## Session names and EOS

Two smaller ones. Creating a session with a name that already exists fails with "Cannot create session 'GameSession': session already exists", and joining one you're already in fails the same way. If the previous match never destroyed its session, the next one can't start.

On [EOS](https://dev.epicgames.com/documentation/en-us/unreal-engine/online-subsystem-eos-plugin-in-unreal-engine), the encryption key setting used to be called `EncryptionKey`. `BaseGame.ini` has `+IniKeyDenylist=EncryptionKey`, which strips that key from packaged builds, so EOS works in the editor and fails in the packaged game. The engine's own comment in `EOSSettings.h` explains the rename to `ClientEncryptionKey`.

## What Online Session Doctor does

It turns all of that into plain explanations, in three parts:

- **Config Check** reads your ini files and command line without playing: 30 checks for Steam and EOS, each saying why it breaks sessions, what to change and which file to edit.
- **Live Monitor** records every create, start, end, destroy, find and join while the game runs, with the reason when one fails. On a Steam search it reports how many raw lobbies came back, how many were dropped for another build id, and says so when all of them were.
- **Host vs Client** compares a snapshot from each machine (build id, AppID, EOS artifact, net driver, session settings against the client's search) and lists the differences, worst first.

![A Steam search that returned 31 lobbies, none of them usable, with the reason for each](../../assets/plugins/online-session-doctor/04_steam.webp)

It only reads. It never changes your ini files, never reads your EOS client secret or keys, and its runtime module isn't built into Shipping.

## Using it

Open **Tools > Online Session Doctor** and the config check runs straight away. Then click **Launch Standalone**, because Steam doesn't run in PIE, and create, find and join a session; `osd.Overlay 1` shows each step on screen.

The find-complete delegate only gets a success flag; the results stay in your search object, where the plugin can't see them. So for the full search explanation, pass that object to it once from your handler:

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

That adds a search that stopped at `MaxSearchResults`, results from another build id, full sessions, and a query without the lobby key. The [quick start](/docs/online-session-doctor/quick-start/) and the [config check reference](/docs/online-session-doctor/config-check/) list every check.

## Closing

None of these are bugs in the engine. They're defaults, version differences and fallbacks that make sense one at a time, and together they make "my session doesn't show up" one of the most frustrating problems in Unreal multiplayer. Most of them are a one-line fix once you know which line.

[Online Session Doctor](/products/online-session-doctor/) is on [Fab](https://www.fab.com/listings/28cf418f-2d1d-4274-9fa9-a6aa9f43b5ce). And if you've hit a session trap that isn't on this list, email me at uedondev@gmail.com. I'd like to hear about it.
