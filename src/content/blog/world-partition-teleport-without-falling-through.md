---
title: "Teleporting in World Partition without falling through the world"
description: "A player teleported into unloaded World Partition cells falls through the floor. Why a fixed delay fails, and how to load the destination before the move."
date: 2026-12-03T12:49:00Z
tags: ["World Partition", "Multiplayer", "Blueprints"]
plugin: streaming-preloader
---

A player teleported into an area of a World Partition map that is not loaded falls through the floor. In multiplayer, the server can have the area loaded while the player's client does not. A fixed delay before the teleport does not solve this. The Streaming Preloader plugin loads the destination first and then moves the player.

## Background

Our game uses World Partition. Players fell through the world after teleports and respawns. We added a delay before moving the player. The delay was not accurate: on some machines it was too short and the player still fell, and on others it was longer than needed.

## Why the player falls

[World Partition](https://dev.epicgames.com/documentation/en-us/unreal-engine/world-partition-in-unreal-engine) loads cells around streaming sources. By default the player controllers are the streaming sources, so cells near a player are loaded and distant cells are not.

`SetActorLocation` and **Teleport** move the pawn in the same frame. The cells around the new location start loading after the player has arrived. Until they finish, there is no floor collision under the pawn and it falls.

![Top-down view of the World Partition cells around a teleport destination, most still loading or not loaded, and the player falling because the floor's collision is not there yet](../../assets/blog/streaming-preloader/01_why-fall.webp)

In multiplayer there are two machines to consider. `wp.Runtime.EnableServerStreaming` defaults to 0, so the server keeps the whole world loaded and has the floor at the destination. The player's client still has to stream the destination in. The pawn stands correctly on the server while the client is in an empty area. With server streaming turned on, the pawn can fall on the server as well.

## Why a fixed delay fails

Loading time is different for every teleport. It depends on:

- the player's storage and CPU,
- the size of the destination cells,
- which nearby cells are already loaded,
- in multiplayer, whether the server or the client is slower at that moment.

A delay that is long enough for the slowest machine makes every other player wait. A shorter delay lets players on slow machines fall. The server also cannot see which cells a client has loaded, so it cannot choose a delay for that client.

![A fixed 2 second delay and a preload compared. On a fast load the delay keeps the player waiting after loading is done. On a slow load it releases the player too early and they fall. The preload releases the player when loading is done](../../assets/blog/streaming-preloader/02_delay-vs-preload.webp)

In the plugin's demo world on our test PC, the destination was ready 0 to 1.5 seconds after the teleport started. A fixed 2-second delay would have held the player longer than needed on every one of these teleports.

![Time until the destination was ready for teleports of 250 m, 1 km, 1.4 km and 2 km, three teleports each. Medians of 0.0, 0.1, 0.6 and 0.1 seconds, with two first visits at 1.3 and 1.5 seconds, all below a 2 second line](../../assets/blog/streaming-preloader/03_load-time.webp)

The move has to wait for the destination to be loaded on each machine that needs it.

## How Preload And Teleport works

Streaming Preloader has a **Preload And Teleport** node that replaces the teleport call. It does the following:

1. It adds a streaming source at the destination on the server. For a remote player it also adds one on that player's client.
2. It holds the pawn in place. In the default mode the pawn cannot move and gravity is off. Other modes also hide the pawn, or let it keep playing.
3. Each frame it asks World Partition whether the cells at the destination are loaded and active. Cells of active Data Layers are included. For a remote player, the server also waits for the client to report that its cells are loaded.
4. When both machines are ready, it traces down with the pawn's capsule to find the floor, moves the pawn there with the given rotation and releases it. The client is set to the same position.
5. It keeps the destination loaded for 2 more seconds, until the player's own streaming source covers it.

![The debug view during a teleport. The pawn is held while a destination 1 km away loads](../../assets/plugins/streaming-preloader/03_debug.webp)

Every hold has a timeout. The default is 30 seconds on each machine. For a remote player the server waits an extra 15 seconds plus twice the player's ping. When a timeout expires, the pawn is moved and released, **On Timed Out** fires, and the log states which machine was late.

## First spawn, respawns and fast travel

- **First spawn.** With server streaming on, a new player can spawn over cells the server has not loaded. The plugin holds a new player pawn until its area is loaded on the server and on the player's client. Holding non-player pawns in the same situation is an option.
- **Respawns.** Call **Preload Location** for the respawn point when the player dies. If the area is loaded when the death camera ends, the teleport completes on the next frame.
- **Fast travel.** Call **Preload Location** when the player chooses a destination on the map, and **Preload And Teleport** when the player confirms.

**On Local Preload Started** and **On Local Preload Finished** fire on the machine that controls the player and can drive a fade or a loading screen. **Get Pawn Preload Progress** returns 0 to 1 for a progress bar and works on the client.

## Usage

In Blueprint, replace the teleport call on the server with **Preload And Teleport**, and connect **On Ready** to the logic that runs after arrival. In C++:

```cpp
#include "StreamingPreloaderSubsystem.h"

if (UStreamingPreloaderSubsystem* Preloader = UStreamingPreloaderSubsystem::Get(this))
{
	FStreamingPreloadOptions Options; // zero values use the project settings
	Options.TimeoutSeconds = 45.f;
	Preloader->PreloadAndTeleport(Pawn, Destination, Rotation, Options,
		FOnStreamingPreloadFinished::CreateWeakLambda(this, [](const FStreamingPreloadResult& Result)
		{
			// Result.Outcome: Ready, TimedOut, Failed or Cancelled
		}));
}
```

Call it on the server. On a client the call fails and logs a message. The player controller needs no changes, because the plugin adds its own component to remote players at runtime. The destination does not need an exact height: the floor trace starts 2 m above the location.

`StreamingPreloader.Debug 2` draws each destination with its state and colours the cells around it by load state. On a dedicated server, `StreamingPreloader.Status` writes the same information to the log.

## Limits

- The plugin waits for World Partition cells. It does not wait for content generated at runtime, such as runtime PCG.
- Data Layers that are off are not loaded. If the floor is in one of them, the floor trace finds nothing and the log reports it.
- On a map without World Partition streaming, the nodes complete immediately and still place the pawn on the floor. The same Blueprint works on both kinds of map.
