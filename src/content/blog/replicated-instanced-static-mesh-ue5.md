---
title: "Replicated Instanced Static Meshes (ISM and HISM) in Unreal Engine 5"
description: "ISM and HISM instance changes made on the server do not reach clients in UE5. Why a multicast RPC with an instance index fails, and how to replicate them."
date: 2026-12-03T12:59:00Z
tags: ["Multiplayer", "Replication", "C++"]
plugin: replicated-ism
---

Instanced Static Mesh (ISM) and Hierarchical Instanced Static Mesh (HISM) components do not replicate. An instance added or removed on the server stays on the server. This post explains why, why a multicast RPC with an instance index does not fix it, and how the Replicated ISMs plugin replicates instance changes.

## Background

We are making a multiplayer game with a harvesting system. When a player chops a tree, the tree has to disappear for every player. The levels have thousands of trees and rocks, so we use [HISM components](https://dev.epicgames.com/documentation/en-us/unreal-engine/instanced-static-mesh-component-in-unreal-engine) for performance. HISM components do not replicate, and ISM components do not either.

## Instance data is not replicated

The instances are stored in `PerInstanceSMData` on `UInstancedStaticMeshComponent`. In UE 5.4 to 5.8 it is a `UPROPERTY` without the `Replicated` specifier. `AddInstance` and `RemoveInstance` on the server change the server's array. Clients keep the instances they loaded from the level.

Ticking **Replicates** on the owning actor replicates the actor. It does not replicate the component's instances. HISM is a subclass of ISM and behaves the same way.

![The same changes made on a stock HISM and on a replicated HISM. The stock HISM is unchanged on the client](../../assets/plugins/replicated-ism/03_stock_vs_replicated.webp)

Instances placed in the editor match on every machine, because every machine loads the same level. Changes made at runtime stay on the machine that made them.

## Why a multicast RPC with an instance index fails

Our first attempt was a multicast RPC that carried the component and the index of the instance to remove:

```cpp
UFUNCTION(NetMulticast, Reliable)
void Multicast_RemoveTree(UHierarchicalInstancedStaticMeshComponent* Trees, int32 InstanceIndex);
```

It failed for two reasons.

### Instance indices differ between machines

An instance index is a position in one machine's instance array. Removing an instance changes the indices of other instances:

- ISM removes with `RemoveAt` by default. Every instance after the removed one moves down by one.
- HISM removes with `RemoveAtSwap`. ISM does the same when `bSupportRemoveAtSwap` is set or `r.InstancedStaticMeshes.ForceRemoveAtSwap` is 1. The last instance moves into the removed slot.

The index in the RPC is correct for the server's array at the time of the call. A client whose array differs by one change, for example a client that joined late, removes a different instance. That removal changes the client's indices again, and later RPCs remove more wrong instances.

### Late joiners do not receive the RPC

A multicast RPC is sent once, to the clients connected at that moment. A player who joins later does not receive it and sees every harvested tree still standing. [RPCs](https://dev.epicgames.com/documentation/en-us/unreal-engine/remote-procedure-calls-in-unreal-engine) suit one-off events such as playing a sound. A removed instance has to stay removed for clients that connect later, and an RPC cannot do that.

Fixing both problems takes three things: an identity for each instance other than its index, a list of changes kept on the server, and a way to send that list to clients that join later. We built those into two components.

## How Replicated ISMs replicates changes

[Replicated ISMs](/products/replicated-ism/) adds two components, subclasses of the engine's ISM and HISM components. They work wherever the engine components work, including as the Component Class of a Foliage Type or a PCG Static Mesh Spawner.

The components replicate runtime changes: adds, removes, transform updates and per-instance custom data. Instances placed in the level are not sent, because every machine already has them. The changes are replicated with the engine's Fast Array serializer, which sends the items that changed since the last update and leaves out the rest of the array. The comment at the top of `Net/Serialization/FastArraySerializer.h` in the engine source describes how Fast Arrays work.

Two cases shorten the list. Removing an instance that was added at runtime cancels the add. Moving an instance back to its original transform removes the move.

A client that joins late receives the current list and ends up with the same instances as the server.

![A client that connects after the changes shows the same instances as the server](../../assets/plugins/replicated-ism/04_late_join.webp)

## Identifying instances by transform

The components identify an instance by its transform. They keep a map from transform to index, so a lookup does not search every instance.

The lookup requires the server and the clients to compare identical values. The server snaps each transform to the precision used on the network before it stores or compares it. Rotation needs one more step:

```cpp
// -180 and 180 are the same angle, and the engine returns either one for it depending on float noise
// (for example once the owning actor is rotated). Store 180, so the same instance always compares equal.
if (Yaw == -1800) Yaw = 1800;
if (Roll == -1800) Roll = 1800;
```

Rotation is stored in tenths of a degree, so `1800` is 180°. The engine can return -180° or 180° for the same rotation, for example after the owning actor is rotated. Without this step the instance stops matching the transform it was recorded with, and a later remove or move is applied to the wrong entry.

## Transform quantization

An `FTransform` in UE5 holds a quaternion and two vectors of doubles. The replicated transform uses smaller types:

```cpp
UPROPERTY()
FVector_NetQuantize10 Location;   // 0.1 cm precision
UPROPERTY()
FRISMRotator Rotation;            // three int16s: 0.1 degree precision
UPROPERTY()
FVector_NetQuantize Scale3D;      // whole numbers
```

`FVector_NetQuantize10` and `FVector_NetQuantize` are engine types, documented in `NetSerialization.h`. The first has one decimal place and up to 24 bits per component. The second has whole numbers and up to 20 bits per component. Rotation is three 16-bit integers.

The quantization has two limits. Scale is replicated as whole numbers. Two instances cannot have the same quantized transform, so instance origins must be at least 0.1 cm apart. The [transform precision](/docs/replicated-ism/transform-precision/) page lists the precision of each part.

## The Fast Array limit of 2048 changes per update

This limit applies to every Fast Array, including the ones in your own code.

A client that joins late receives each component's list of changes in one update. `net.MaxNumberOfAllowedTArrayChangesPerUpdate` sets the maximum number of changed items in one Fast Array update, and its default is 2048 in UE 5.4 to 5.8. A client that receives an update over the limit logs a `LogNetFastTArray` warning and rejects the update. The late joiner does not get the list.

The engine also logs a warning on the server when it writes the oversized update, which is when a player joins late. The plugin logs its own warning on the server earlier, when a list first passes the limit:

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

To raise the limits, add this to `Config/DefaultEngine.ini` for both the server build and the client build:

```ini
[ConsoleVariables]
net.MaxNumberOfAllowedTArrayChangesPerUpdate=8192
net.MaxNumberOfAllowedTArrayDeletionsPerUpdate=8192
net.MaxConstructedPartialBunchSizeBytes=262144
```

`net.MaxConstructedPartialBunchSizeBytes` limits the size of one update. Its default is 64 KB, and a long list can reach it before it reaches the item limit. Instances placed in the level do not count towards either limit. The page on [large numbers of changes and late joiners](/docs/replicated-ism/large-numbers-of-changes-and-late-joiners/) has more detail.

## Usage

Add a Replicated Instanced Static Mesh or Replicated Hierarchical Instanced Static Mesh component to an actor that replicates, and call its functions on the server. Every Blueprint node is Authority Only. Calling one on a client logs an error and changes nothing.

This C++ example removes a tree and adds it back after 60 seconds:

```cpp
// Server only. Trees is a UReplicatedHierarchicalInstancedStaticMeshComponent.
void AResourceField::HarvestTree(int32 InstanceIndex)
{
	FTransform TreeTransform;
	Trees->GetInstanceTransform(InstanceIndex, TreeTransform, /*bWorldSpace*/ true);

	Trees->RemoveInstanceReplicated(InstanceIndex);
	Trees->QueueAddInstanceReplicated(TreeTransform, 60.f); // added back after 60 seconds
}
```

The timer runs on the server. A queued removal stores the instance's transform, so it removes the correct instance if indices change before the timer fires. Each component has 15 Blueprint nodes, and the [quick start](/docs/replicated-ism/quick-start/) has four steps.

For Foliage and PCG, set the Component Class of the Foliage Type or the PCG Static Mesh Spawner to one of the replicated components. Foliage and PCG actors do not replicate by default. Add them to a Replicate Actor Helper actor in the level. It turns replication on for them when the game starts and has an optional delay for PCG generation. See [using with Foliage](/docs/replicated-ism/using-with-foliage/) and [using with PCG](/docs/replicated-ism/using-with-pcg/).

The components support [net dormancy](https://dev.epicgames.com/documentation/en-us/unreal-engine/actor-network-dormancy-in-unreal-engine) (a change wakes a dormant owner), [relevancy](https://dev.epicgames.com/documentation/en-us/unreal-engine/actor-relevancy-in-unreal-engine) and World Partition streaming.

## Use cases

- Harvestable trees, rocks and bushes that respawn after a delay.
- Destructible buildings and walls made of instanced pieces.
- Building systems where players place many copies of the same part.
- Per-instance state such as damage or growth, stored in per-instance custom data and read in the material with the `PerInstanceCustomData` node.
