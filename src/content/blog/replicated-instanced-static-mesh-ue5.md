---
title: "Replicated Instanced Static Meshes (ISM and HISM) in Unreal Engine 5"
description: "Why ISM and HISM changes never reach clients in UE5, why multicasting an instance index falls apart, and what it takes to keep instances in sync."
date: 2026-12-03T12:59:00Z
tags: ["Multiplayer", "Replication", "C++"]
plugin: replicated-ism
---

Instanced Static Mesh components are the cheapest way to draw thousands of trees, rocks or wall pieces in Unreal. They are also invisible to the network. This post covers why, why the obvious multicast fix breaks, and what it actually takes to keep instances in sync on every client, late joiners included.

## Why we needed it

We're making a multiplayer game, and it needed a harvesting system: a player chops a tree and it's gone for everyone. With thousands of trees and rocks in a level, [Hierarchical Instanced Static Meshes](https://dev.epicgames.com/documentation/en-us/unreal-engine/instanced-static-mesh-component-in-unreal-engine) (HISM) were the only sensible choice for performance.

One problem. HISMs don't replicate. Neither do plain ISMs.

## Instanced meshes don't replicate

The instances live in `PerInstanceSMData` on `UInstancedStaticMeshComponent`. It's a `UPROPERTY`, but not a replicated one, in every engine version from 5.4 to 5.8. Call `AddInstance` or `RemoveInstance` on the server and you change the server's copy. Every client keeps whatever it loaded from the level.

Ticking **Replicates** on the actor doesn't change that. The actor replicates; its instances don't. HISM inherits the same behaviour, so switching component types won't save you either.

![The same changes made on a stock HISM and on a replicated one: only the replicated one reaches the client](../../assets/plugins/replicated-ism/03_stock_vs_replicated.webp)

The instances you place in the editor are fine, because every machine loads the same level. It's everything that happens at runtime that never leaves the server.

## The multicast RPC trap

Our first attempt was the one most people reach for: a multicast RPC that carries the component and the index of the instance to remove.

```cpp
UFUNCTION(NetMulticast, Reliable)
void Multicast_RemoveTree(UHierarchicalInstancedStaticMeshComponent* Trees, int32 InstanceIndex);
```

On paper that's all you need. In practice it didn't go to plan, for two reasons.

### Instance indices aren't stable

An instance index means "the Nth instance in this component, on this machine, right now". Removing an instance renumbers others:

- A plain ISM removes with `RemoveAt` by default, so every instance after the removed one moves down by one.
- HISM always removes with `RemoveAtSwap`, and so does ISM when `bSupportRemoveAtSwap` is set or `r.InstancedStaticMeshes.ForceRemoveAtSwap` is on: the last instance jumps into the hole.

Either way, the index you sent describes the server's array at one moment. If a client's array differs by a single change, because it missed one or joined late, that index now points at a different tree. And it compounds: removing the wrong tree renumbers the rest, so the next index is wrong too.

So indices should never be treated as stable across machines. That one fact rules out most quick fixes.

### An RPC is an event, not state

A multicast fires once. A player who joins a minute later never receives it, so for them every chopped tree is still standing. [Remote Procedure Calls](https://dev.epicgames.com/documentation/en-us/unreal-engine/remote-procedure-calls-in-unreal-engine) are great for "play this sound now", and the wrong tool for "this tree no longer exists".

You can patch both problems. Send a transform instead of an index. Keep a list of everything that changed on the server and send it to whoever connects. Make sure that list only sends what changed, so it doesn't grow into a bandwidth problem. At that point you're writing a replication system, which is what this turned into.

## Replicating changes instead of instances

[Replicated ISMs](/products/replicated-ism/) adds two components, subclasses of the engine's ISM and HISM, so they work anywhere those do: your own Blueprints, a Foliage Type's Component Class, or a PCG Static Mesh Spawner.

The idea is to replicate changes, not instances. Instances placed in the level are never sent, because every machine already has them. Only runtime changes go over the network: adds, removes, moves and per-instance custom data. They're replicated with the engine's Fast Array serializer, which only sends the items that changed instead of the whole array. If you want to see how Fast Arrays work, the comment block at the top of `Net/Serialization/FastArraySerializer.h` in the engine source is still the best explanation there is.

Two details keep that list short. Remove an instance that was added at runtime and the add cancels out, so it costs nothing afterwards. Move an instance back to where it started and the move disappears.

Because the list is state, not a stream of events, a client that joins late receives it and ends up looking exactly like everyone else.

![A client that joins after every change sees exactly what the server sees](../../assets/plugins/replicated-ism/04_late_join.webp)

## Finding the same instance on every machine

If indices can't be trusted, instances need an identity that every machine agrees on. Replicated ISMs finds them by transform, through an internal map, so a lookup doesn't search every instance.

That only works if the server and every client produce exactly the same numbers. So the server snaps each transform to the precision it will be sent at before using it, and clients compare against the same snapped values. Even then, rotations have a catch:

```cpp
// -180 and 180 are the same angle, and the engine returns either one for it depending on float noise
// (for example once the owning actor is rotated). Store 180, so the same instance always compares equal.
if (Yaw == -1800) Yaw = 1800;
if (Roll == -1800) Roll = 1800;
```

Rotations are stored in tenths of a degree, so `1800` is 180°. Without those two lines, a tree at 180° can read back as -180° once its actor is rotated, and stop matching the transform it was recorded with. That's the kind of mismatch that shows up as "the wrong instance disappeared" long after the cause, and it's miserable to track down.

## Sending as little as possible

A full `FTransform` in UE5 is a quaternion and two vectors, all doubles. An instance in a level doesn't need that much precision, so the transform that gets sent is much smaller:

```cpp
UPROPERTY()
FVector_NetQuantize10 Location;   // 0.1 cm precision
UPROPERTY()
FRISMRotator Rotation;            // three int16s: 0.1 degree precision
UPROPERTY()
FVector_NetQuantize Scale3D;      // whole numbers
```

`FVector_NetQuantize10` and `FVector_NetQuantize` are the engine's own packed vector types. The comments in `NetSerialization.h` describe them: one decimal place and up to 24 bits per component for the first, whole numbers and up to 20 bits for the second. Rotation gets three 16-bit integers.

There are trade-offs, and I'd rather state them than hide them. Scale is whole numbers only, and two instances can't share the same snapped transform, so keep instance origins at least 0.1 cm apart. Both are in the [transform precision](/docs/replicated-ism/transform-precision/) section of the docs.

## The engine limit nobody warns you about

This one applies to every Fast Array in your project, not just this plugin.

A client that joins late receives each component's change list in a single update. The engine caps how many changes a Fast Array update may carry, through `net.MaxNumberOfAllowedTArrayChangesPerUpdate`, with a default of 2048 in every version from 5.4 to 5.8. When an update is over the cap, the client logs a `LogNetFastTArray` warning and rejects it, and your late joiner gets nothing.

The engine does log a warning on the server as well, but only when the oversized update is actually sent. That's the moment a player joins late, possibly in a packaged build where nobody is reading the log. So the plugin warns earlier: on the server, once, the moment a list crosses the limit:

```cpp
// A client rejects a fast array update with more changed items than net.MaxNumberOfAllowedTArrayChangesPerUpdate
// (default 2048). A late joiner receives a whole op list in one update, so once a list grows past the limit,
// clients that join late miss it. Warn once, when the list crosses the limit.
static void RISM_WarnIfOpListOverNetLimit(const int32 NumItems, const TCHAR* ListName, const UObject* Component)
{
	const int32 Limit = FFastArraySerializer::GetMaxNumberOfAllowedChangesPerUpdate();
	if (NumItems == Limit + 1)
	{
		UE_LOG(LogReplicatedISMC, Warning, TEXT("%s on %s has more than %d entries ..."), ListName, *GetPathNameSafe(Component), Limit);
	}
}
```

To raise the limits, add this to `Config/DefaultEngine.ini`. It has to be in both the server and the client build:

```ini
[ConsoleVariables]
net.MaxNumberOfAllowedTArrayChangesPerUpdate=8192
net.MaxNumberOfAllowedTArrayDeletionsPerUpdate=8192
net.MaxConstructedPartialBunchSizeBytes=262144
```

The third line matters too. `net.MaxConstructedPartialBunchSizeBytes` caps the size of one update at 64 KB by default, and a big enough list hits that before it hits the change count. Instances placed in the level never count towards any of this, only runtime changes. The docs page on [large numbers of changes and late joiners](/docs/replicated-ism/large-numbers-of-changes-and-late-joiners/) has the details.

## Using it

Add a Replicated Instanced Static Mesh (or Replicated Hierarchical Instanced Static Mesh) component to an actor that replicates, and call its nodes on the server. Every node is Authority Only, so a client can't desync the instances by accident; calling one on a client logs an error instead.

Here's the harvesting case in C++. Chop a tree, and grow it back a minute later:

```cpp
// Server only. Trees is a UReplicatedHierarchicalInstancedStaticMeshComponent.
void AResourceField::HarvestTree(int32 InstanceIndex)
{
	FTransform TreeTransform;
	Trees->GetInstanceTransform(InstanceIndex, TreeTransform, /*bWorldSpace*/ true);

	Trees->RemoveInstanceReplicated(InstanceIndex);
	Trees->QueueAddInstanceReplicated(TreeTransform, 60.f); // grows back after 60 seconds
}
```

The queue timer runs on the server, and queued removals remember the instance by its transform, so they still hit the right one if indices shift in the meantime. Each component has 15 Blueprint nodes covering adding, removing, queueing, moving and custom data. The [quick start](/docs/replicated-ism/quick-start/) is four steps.

Foliage and PCG work too. Set the Component Class on your Foliage Type or PCG Static Mesh Spawner to one of the replicated components. Foliage and PCG actors don't replicate by default, so place a Replicate Actor Helper in the level and add them to it; there's an optional delay so PCG can finish generating first. See [using with Foliage](/docs/replicated-ism/using-with-foliage/) and [using with PCG](/docs/replicated-ism/using-with-pcg/).

The components also respect [net dormancy](https://dev.epicgames.com/documentation/en-us/unreal-engine/actor-network-dormancy-in-unreal-engine) (a change wakes a dormant owner), [relevancy](https://dev.epicgames.com/documentation/en-us/unreal-engine/actor-relevancy-in-unreal-engine) and World Partition streaming.

## What you can build with it

Harvesting was our reason, but it's the same problem anywhere instances change during play:

- Trees, rocks and bushes that get harvested and respawn after a delay.
- Destructible buildings and walls made of instanced pieces.
- Building systems where players place hundreds of identical parts.
- Damage or state shown through per-instance custom data, read by the material's `PerInstanceCustomData` node, so a crop can grow or a wall can crack without spawning a single actor.

## Closing

Instanced meshes are one of those engine features that work perfectly right up until you add a second player. The fix isn't hard to describe: replicate the changes, identify instances by something every machine agrees on, and keep the network state small. Getting every edge case right is the expensive part.

If you'd rather not build that yourself, [Replicated ISMs](/products/replicated-ism/) is on [Fab](https://www.fab.com/listings/b1b32700-116c-4ddc-ac97-9a9777b45f1e), with the full C++ source included. The [docs](/docs/replicated-ism/) cover every node. And if you know someone fighting desynced foliage right now, send them this post.
