---
title: "Teleporting in World Partition without falling through the world"
description: "Why players fall through the floor after a teleport or respawn in World Partition, why a delay doesn't fix it, and how to load the destination first."
date: 2026-12-03T12:49:00Z
tags: ["World Partition", "Multiplayer", "Blueprints"]
plugin: streaming-preloader
---

Teleport a player into a part of a World Partition map that isn't loaded yet, and they fall straight through it. In multiplayer it can be worse: the server thinks everything is fine while the client floats in an empty level. This post covers why that happens, why the usual delay doesn't fix it, and what loading the destination first actually involves.

## Why we needed it

Our game uses World Partition, and players kept falling through the world after a teleport or a respawn. The quick fix we had was a delay before moving the player, which isn't accurate at all. Sometimes it was too short and they fell anyway; sometimes it was much longer than it needed to be.

## Why players fall through

[World Partition](https://dev.epicgames.com/documentation/en-us/unreal-engine/world-partition-in-unreal-engine) loads cells around streaming sources, and by default the player controllers are those sources. Cells near the player are loaded and everything far away isn't.

A teleport is instant. `SetActorLocation` or **Teleport** moves the pawn this frame, but the cells around the new location only start loading once the player is there. For the first moments there's no floor under the pawn, so it falls.

Multiplayer adds a second machine to the problem. `wp.Runtime.EnableServerStreaming` defaults to 0, so a server normally keeps the whole world loaded and has the floor right away. The player's client still has to stream the destination in. The server moves the pawn, its physics is fine, and the client spends a while standing in nothing, often with a correction pop when it catches up. Turn server streaming on and the server can fall through too.

## Why a delay doesn't work

A delay is a guess at how long loading takes, and loading time isn't a fixed number. It depends on:

- the player's storage and CPU,
- how heavy the destination cells are,
- what was already loaded nearby,
- and, in multiplayer, which machine is slower right now.

A delay long enough for the slowest player makes everyone else wait. A delay short enough to feel good drops the slowest player through the floor. And the server can't see what the client has loaded, so it can't pick the right delay even if it wanted to.

What you actually want isn't a timer. It's "move the player once the destination is loaded, on every machine that needs it".

## Load first, then move

That's what Streaming Preloader does, in one node instead of a teleport. With **Preload And Teleport**:

1. A streaming source is added at the destination, on the server and, for a remote player, on that player's client, so both start loading it at once.
2. The pawn is held where it is. By default it's frozen, with gravity off; it can also be hidden, or keep playing where it is.
3. Every frame, World Partition is asked whether the cells at the destination are loaded and active, including active Data Layers. For a remote player, the server also waits for the client to report that it has them.
4. When both sides are ready, a trace with the pawn's own capsule finds the floor, the pawn is moved there with the rotation you gave, and released. The client snaps to the same spot, so there's no correction pop.
5. The destination stays loaded for 2 more seconds while the player's own streaming takes over.

![The debug view: the player is held while a destination 1 km away loads](../../assets/plugins/streaming-preloader/03_debug.webp)

Every hold has a timeout, so a player is never stuck. The default is 30 seconds per machine, and for a remote player the server adds 15 seconds plus twice the player's ping, because a dedicated server ticks more slowly than a client. If a timeout runs out, the player is moved anyway, **On Timed Out** fires, and the log says which side was late.

## First spawn, respawns and fast travel

The same problem shows up anywhere a pawn appears somewhere new.

- **First spawn.** With server streaming on, a new player can spawn over cells the server hasn't loaded. New player pawns are held until their area is loaded on the server and their client. Holding non-player pawns spawned over unloaded ground is optional.
- **Respawns.** Start loading the respawn point with **Preload Location** when the player dies, and by the time the death camera ends the area is ready, so the teleport completes at once.
- **Fast travel.** Call **Preload Location** when the player picks a destination on the map, and **Preload And Teleport** when they confirm.

For loading screens, **On Local Preload Started** and **On Local Preload Finished** fire on the machine where the player is controlled, which is where you want a fade, and **Get Pawn Preload Progress** gives you 0 to 1 for a bar, on the client too.

## Using it

In Blueprint, find the place that teleports the player on the server, whether that's a portal, a fast-travel menu or a respawn, and replace the call with **Preload And Teleport**. Use **On Ready** for whatever happens after arrival. In C++:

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

Call it on the server; on a client it fails on purpose, with a message in the log. There's nothing to add to your player controller, since the plugin adds its own small component to remote players at runtime. Aim the destination roughly at the ground: the floor trace starts 2 m above it.

To watch it work, type `StreamingPreloader.Debug 2` in the console. It draws each destination with its state and colours the World Partition cells around it by whether they're loaded and active. On a dedicated server, which draws nothing, `StreamingPreloader.Status` writes the same to the log.

## The limits

It waits for World Partition cells, and only those. Content generated at runtime, like runtime PCG, isn't waited for. Data Layers that are off aren't loaded, so if the floor is in one of them, the floor trace finds nothing and the log says so. On maps without World Partition streaming there's nothing to wait for, and the nodes complete at once and still stand the pawn on the floor, so the same Blueprint works everywhere.

## Closing

Falling through the world after a teleport isn't a bug in World Partition. It's what happens when the player arrives before the world does. The fix is to reverse the order: load the destination, on every machine that needs it, and only then move the player.

[Streaming Preloader](/products/streaming-preloader/) is on [Fab](https://www.fab.com/listings/e9d81ab8-38c9-41ee-896a-c61fc99fbbab), and the [docs](/docs/streaming-preloader/) cover multiplayer, timeouts and every setting.
