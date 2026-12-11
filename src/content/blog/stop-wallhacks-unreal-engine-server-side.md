---
title: "Stopping wallhacks in Unreal Engine by not replicating hidden enemies"
description: "A wallhack draws enemies the server already sent. Why Unreal replicates players behind walls, why a line trace in IsNetRelevantFor falls short, and how to cull on the server."
date: 2026-12-12T12:01:00Z
tags: ["Multiplayer", "Replication", "C++"]
plugin: anti-wallhack-net-culler
draft: false
---

A wallhack or ESP cheat draws enemies through walls from data the server has already sent to the cheater's machine. Unreal decides which actors a player receives by distance, so an enemy behind a wall is replicated like any other. The fix on the server is to stop replicating enemies a player cannot see, and to start again before they come into view. The Anti-Wallhack Net Culler plugin does this on legacy replication, Iris and ReplicationGraph.

## Why the client has every enemy

The server replicates an actor to a connection when the actor is relevant to it. [Actor relevancy](https://dev.epicgames.com/documentation/en-us/unreal-engine/actor-relevancy-in-unreal-engine) is decided by `AActor::IsNetRelevantFor`. For a character that belongs to another player, the default answer comes down to one test: is the viewer within the actor's net cull distance. Walls are not part of the test.

`NetCullDistanceSquared` defaults to 225,000,000, which is 150 m. On a map smaller than that, every client holds every player's position, rotation and movement at all times. A cheat reads those actors from memory and draws a box around each one. Client-side anti-cheat tries to stop the reading. It cannot remove the data, because the game itself needs it on that machine.

The server can remove it. A player who is not replicated to a connection does not exist on that client, and there is nothing to draw.

![The same moment on one client with the culler off and on. Off: 63 players are in this client's memory and are drawn through the pillars. On: 8, the ones in sight](../../assets/plugins/anti-wallhack-net-culler/01_hero.webp)

## Why a line trace in IsNetRelevantFor falls short

The first thing to try is an override of `IsNetRelevantFor` that traces from the viewer to the actor and returns false when a wall is in the way. On the engine's default replication this has three problems.

### The actor stays for seconds

A false answer does not close the actor's channel. In `UNetDriver::ServerReplicateActors`, an actor that already has a channel is asked for relevancy again only once `min(RelevantTimeout, 1 s)` has passed since it was last relevant. The channel is then kept until `RelevantTimeout` has passed, and `RelevantTimeout` is 5 seconds in `BaseEngine.ini`. This is the same on UE 5.4 and 5.8. An enemy who steps behind a wall keeps replicating to the cheater for about 5 more seconds, and a moving player is behind a given wall for less than that most of the time.

### The enemy appears late

When the trace clears, the server opens a new channel and the client spawns the actor when the first packet arrives. That takes at least one trip from the server to the client, and the player's own position on the server is already behind what they see by another trip. With a test that looks only at where both players are now, a peeking enemy appears out of nothing after they are in view.

### Reliable multicasts and attached actors

Multicast RPCs follow relevancy, with one exception. When `net.AllowReliableMulticastToNonRelevantChannels` is on, which is the default, a reliable multicast is still sent to a connection that has an open channel for the actor. A weapon is its own actor with its own relevancy, so it also has to hide and show with the character that holds it.

## What the server has to do

A working culler needs these parts:

- **Stop replicating at once.** The hidden actor has to leave the client in the same frame the server decides, on whichever replication system the game uses.
- **Reveal early.** The line-of-sight test has to run on where both players will be, far enough ahead to cover the trip to the client.
- **Test more than one line.** A player is a capsule with width, and a camera in third person is not at the eyes.
- **Show when unsure.** Any case the server cannot decide has to count as visible. A late or missing enemy is worse for the game than a missed cull.

Iris and ReplicationGraph have their own ways to filter an actor for one connection. [Iris](https://dev.epicgames.com/documentation/en-us/unreal-engine/iris-replication-system-in-unreal-engine) has filter groups that can be allowed or disallowed per connection. [ReplicationGraph](https://dev.epicgames.com/documentation/en-us/unreal-engine/replication-graph-in-unreal-engine) keeps a cull distance for each actor on each connection. A game on either system does not use `IsNetRelevantFor` for this at all.

## How Anti-Wallhack Net Culler does it

The plugin runs on the server only. Characters that should be culled get a **Cull Target** component. Twenty times a second, for every remote player and every enemy target, the server traces lines from the player's eyes to the target's capsule on the Visibility channel. When every line is blocked, the target stops replicating to that player's connection. Teammates are never tested.

![The debug view on a client. Hidden players are drawn as red capsules and visible ones as green, with the rays the server traced. 49 of 63 players are hidden](../../assets/plugins/anti-wallhack-net-culler/02_debugview.webp)

### Lead

The test moves both players ahead along their velocity before it traces. The lead is a fixed 100 ms plus the viewer's round-trip ping. It grows for a connection that loses packets, and for 10 seconds after a server frame longer than 50 ms. Points along the way are tested too, so a long lead does not skip over a window.

A jump starts on the jumping player's client, and the server hears of it later. Velocity cannot predict it. Characters that can jump are also tested raised by the height a jump reaches within the lead, so a wall that a player could jump and see over hides nobody.

### Third-person cameras

A camera on a spring arm sees over low cover and around corners that the character's eyes cannot, and the player can swing it at any moment. The server measures how far each player's camera can be from their eyes, from the character's camera and spring arm components, and also traces from points at that distance. Nothing the client reports is trusted for this.

![A third-person camera and a 2.6 m wall. The line from the eyes is blocked and drawn red. The line from the point where the camera can swing sees over the wall and is drawn green](../../assets/plugins/anti-wallhack-net-culler/03_thirdperson.webp)

### Sounds

A hidden enemy's own RPCs are culled with it, so a multicast gunshot from that enemy no longer reaches players who cannot see them. The server reports the sound through the plugin, and players in range who cannot see the source receive an event with the position rounded to a 2 m grid.

### When the server is unsure

A player who joined in the last 2 seconds is sent every enemy, and for longer until their ping is measured. A pair the server had no time to test is shown, and a target that is not replicating yet is too.

## Measurements

These are from the plugin's test runs on our test PC, with a dedicated server and two clients per run.

- With no added lag, an enemy peeking a corner arrived on the client 83 to 160 ms before it could be seen, on all three replication systems, on UE 5.4 and 5.8.
- On UE 5.8, legacy replication and Iris removed a hidden player from the client 1 to 9 ms after the server's decision. ReplicationGraph stopped sending updates at once and closed the actor 6 to 99 ms later.
- When a wall hiding 16 enemies was destroyed, all 16 reached both clients 3 to 54 ms later.
- With 64 players in two teams of 32 on UE 5.8, the culler took about 3 ms per server frame with box collision on the walls, 5 ms with static meshes and 7 to 8 ms with instanced meshes. In an open arena 35% of player pairs were hidden, and 43% in a town of buildings.

The cost grows with the square of the player count. A setting caps the time per frame, and pairs that miss their test are shown.

![A town of 64 houses with doors and windows. Without the culler 44 players are in this client's memory. With it there are 7](../../assets/plugins/anti-wallhack-net-culler/05_town.webp)

## Usage

On Iris and ReplicationGraph, add the Cull Target component to the character and nothing else. On legacy replication there are three ways to connect it.

A Blueprint project reparents its character Blueprint to `AWCCharacter`. A C++ project that keeps its own character class adds the component and one line to its `IsNetRelevantFor`:

```cpp
#include "AWCCullerSubsystem.h"

bool AMyCharacter::IsNetRelevantFor(const AActor* RealViewer, const AActor* ViewTarget, const FVector& SrcLocation) const
{
	return Super::IsNetRelevantFor(RealViewer, ViewTarget, SrcLocation)
		&& UAWCCullerSubsystem::IsNetRelevantFor(this, RealViewer);
}
```

The third way is the included net driver, selected in `DefaultEngine.ini` with no code. The [replication path page](/docs/anti-wallhack-net-culler/setting-up-your-replication-path/) has the config lines, and the samples for SteamSockets and EOS.

To report a sound on the server:

```cpp
if (UAWCCullerSubsystem* Culler = GetWorld()->GetSubsystem<UAWCCullerSubsystem>())
{
	Culler->ReportAudibleEvent(this, GetActorLocation(), 5000.f, TEXT("Gunshot"));
}
```

To check a setup, play in the editor with Net Mode **Play As Client** and two players, and run `awc.Debug.View 1` in one client's console. `stat AWC` shows the server cost. The server log prints an `AWCSetup:` message when part of the setup cannot work, for example a character class that keeps replicating while hidden.

## Limits

- Data that is always relevant is not culled. `APlayerState` sets `bAlwaysRelevant`, so anything in it reaches every player. Keep enemy positions out of PlayerState and GameState.
- On a listen server the host has every actor, so only remote players are protected. Split-screen players who share a connection receive the same data.
- There is no field-of-view culling. A player can turn around faster than the server can send an actor, so enemies behind a player are still replicated.
- The lead covers the players' movement. An opening door reveals at the next test, up to 50 ms later, plus the trip to the client. `ForceReveal` sends the players behind it when the door starts to open, and covers teleports and dashes the same way.
- A lossy connection gets more lead, and a reveal that is lost three times in a row can still arrive late. At 5% packet loss that is about 1 reveal in 8,000.
- A cheater still sees the enemies an honest player would see. The plugin does nothing against an aimbot aimed at a visible enemy.
- Replays and killcams, and travel between maps that use streaming levels, were not tested.
