---
title: "Why an actor isn't loaded in World Partition"
description: "How World Partition decides whether an actor is loaded: grids, cell bounds, streaming sources, data layers and server streaming. What the debug views show, and how to get the reason for one actor."
date: 2026-12-11T12:00:00Z
tags: ["World Partition", "Debugging"]
plugin: world-partition-inspector
draft: false
---

In a World Partition map, an actor is loaded when its cell is loaded. Whether the cell loads depends on the grid, the streaming sources, the data layers and, on a server, the server streaming settings. The engine's debug views show cells, not actors, and do not give a reason. The World Partition Inspector plugin takes one actor and states whether it is loaded and why.

## Background

In our World Partition game, actors were sometimes not loaded when we expected them to be, and we could not tell why.

## How World Partition decides what loads

New maps use the runtime hash set, `WorldPartitionRuntimeHashSet`, set by `RuntimeHashDefaultClass` in `BaseEngine.ini`. Its default partition is a grid with a loading range of 256 m (25,600 cm) and a cell size of half that, 128 m. From 5.5 the grid is 2D. On 5.4 its cells are 3D.

An actor goes into a cell level that depends on its size: the larger the actor relative to the cell size, the larger the cell it goes into. A large actor therefore sits in a cell that covers much more than the actor.

Streaming sources decide which cells load. Player controllers are streaming sources by default (`bEnableStreamingSource` in `APlayerController`), and a `UWorldPartitionStreamingSourceComponent` adds a source to any actor. A source's radius is the grid's loading range multiplied by the source's `LoadingRangeScale`. `TargetGrids` and `TargetBehavior` limit a source to some grids, or exclude it from them.

A cell loads when a source's shape overlaps the cell's streaming bounds. `UWorldPartitionRuntimeCellData::GetStreamingBounds` returns the cell's content bounds, the bounds of what is in the cell, and not the position of one actor. Measuring the distance from the player to an actor and comparing it with the loading range can give the wrong answer, most of all for large actors in large cells. On 5.4 every source shape is tested as a sphere. From 5.5, cone-shaped sources are tested as cones.

## Data layers, always-loaded actors and the server

A [data layer](https://dev.epicgames.com/documentation/en-us/unreal-engine/world-partition-data-layers-in-unreal-engine) instance has a runtime state: Unloaded, Loaded (loaded but not visible) or Activated (loaded and visible). A cell's wanted state combines the states of its data layers with the world's data layers logic operator, which is `Or` for new maps. With `Or`, a cell in two data layers loads when one of them is loaded, even if the other is unloaded. A cell whose data layers leave it unloaded does not load, even with a source in range.

The function that combines them, `UWorldPartitionRuntimeCell::GetCellEffectiveWantedState`, changed in 5.5. From 5.5 it takes an `FWorldPartitionStreamingContext`. The version without an argument is deprecated in 5.5 to 5.7, where it always returns Unloaded, and it is removed in 5.8. Code that reads the wanted state on every version needs both forms:

```cpp
#if UE_VERSION_OLDER_THAN(5, 5, 0)
	Info.WantedState = Cell->GetCellEffectiveWantedState();
#else
	// 5.5+ (the no-argument version is deprecated in 5.5 and gone in 5.8). One context per query: creating it per cell
	// cost most of a snapshot on large maps.
	if (!Cache->StreamingContext.IsSet())
	{
		Cache->StreamingContext.Emplace(FWorldPartitionStreamingContext::Create(World.Get()));
	}
	Info.WantedState = Cell->GetCellEffectiveWantedState(Cache->StreamingContext.GetValue());
#endif
```

An actor with **Is Spatially Loaded** turned off and no data layers is always loaded. With a data layer, it loads and unloads with that data layer.

On a server, streaming sources matter only when server streaming is on. `wp.Runtime.EnableServerStreaming` defaults to 0, and without server streaming the server loads every cell that its data layers allow. With server streaming on and `wp.Runtime.EnableServerStreamingOut` off, the server keeps the cells it has loaded.

Streaming generation also changes two settings when it builds the cells. An actor whose **Runtime Grid** names a grid that does not exist goes into the default grid. An actor whose **HLOD Layer** is not one that its grid's HLOD setup uses gets no HLOD.

## What the engine's debug views show

| Tool | Shows | Does not show |
|---|---|---|
| `wp.Runtime.ToggleDrawRuntimeHash2D` (and `3D`) | Runtime cells coloured by state and data layer, the streaming sources and the streaming status | Actor names, or why a cell is in its state. Draws nothing in a world without streaming sources |
| `wp.Runtime.DumpStreamingSources`, `DumpDataLayers`, `DumpWorldPartitions` | The sources, data layers and partitions, in the log | Anything per actor |
| `wp.Editor.DumpStreamingGenerationLog` | Each cell with its actors and data layers, in `Saved/Logs/WorldPartition/` | Streaming sources or runtime state. It does not run during Play In Editor |
| Window > World Partition > World Partition Editor | What is loaded in the editor | The runtime cells and streaming sources |

The draw commands can be filtered with `wp.Runtime.DebugFilterByRuntimeHashGridName`, `DebugFilterByDataLayer`, `DebugFilterByStreamingStatus` and `DebugFilterByCellName`. Epic's [World Partition page](https://dev.epicgames.com/documentation/en-us/unreal-engine/world-partition-in-unreal-engine) lists the other debug commands.

To find out why one actor is not loaded with these tools, you look up the actor's package path in the streaming generation log to find its cell, then find that cell in the 2D view during play and check its data layers and the sources by hand.

## How World Partition Inspector explains an actor

Right-click an actor and choose **Why Is It (Not) Loaded?**, or open **Tools > World Partition > World Partition Inspector** and select one. The plugin states whether the actor is loaded and gives the reason in one sentence. Examples of reasons are the distance against the loading range, a data layer that is unloaded, no streaming source for the actor's grid, an always-loaded actor and an editor-only actor. Below the reason are the cell, the grid, the sources, the data layers and the HLOD, and **Copy Report** copies all of it.

![An actor's verdict in the editor, with its cell, grid, data layers, HLOD and streaming sources](../../assets/plugins/world-partition-inspector/01_hero.webp)

In the editor, nothing is loaded at runtime, so the plugin predicts. It reads the actors' descriptors and tests them against the player starts, or against the viewport camera. In Play In Editor it shows the real state, refreshed every 0.5 seconds, and in multiplayer Play In Editor you choose the server or a client.

![Live in Play In Editor: the actor is 1,498 m from the player and the loading range is 256 m](../../assets/plugins/world-partition-inspector/02_live.webp)

The map shows one grid at a time, with the cells coloured by state and the sources with their range circles. Clicking a spot lists every cell over it, in every grid and HLOD layer, and why each one loads or does not.

![Every cell over one spot, in every grid and HLOD layer, with the reason each one loads or does not](../../assets/plugins/world-partition-inspector/03_location.webp)

The plugin also flags the setup mistakes above: a runtime grid that does not exist, an HLOD layer that no HLOD setup uses and data layers that start unloaded.

![An actor that asks for a runtime grid the world does not have, and the grid it goes into](../../assets/plugins/world-partition-inspector/05_mistake.webp)

## Recording streaming

**Recording** keeps the number of loaded and activated cells over time during play, the peak and the cells that took longest to load. The **Cells** page lists the biggest cells by actor count, with a rough memory estimate for loaded cells in Play In Editor.

![Loaded and activated cells over time, the peak and the slowest cells to load](../../assets/plugins/world-partition-inspector/04_recording.webp)

The plugin was tested on a map with 12,000 actors over 10 km by 10 km, which makes 5,285 runtime cells. On UE 5.8 the editor prediction took 46 ms, explaining an unloaded actor 7.2 ms and a live refresh in Play In Editor 4.5 ms. Recording cost 0.29 ms per frame.

## Usage

The console commands work in Play In Editor, `-game` and packaged development builds:

| Command | Does |
|---|---|
| `wpi.Explain <actor>` | Explains one actor |
| `wpi.ExplainHere` | Explains the cells over the player's view point |
| `wpi.ExplainAt X Y [Z]` | Explains the cells over a position |
| `wpi.Cells` | Lists the cells by grid and state, and the streaming sources |
| `wpi.Biggest [n] [memory]` | Lists the biggest cells |
| `wpi.Record start`, `stop`, `report` | Records streaming |

In the editor, `wpi.OpenInspector` opens the tab. The runtime module is not included in Shipping builds.

## Limits

- The editor prediction needs the runtime hash set. Maps that use the older spatial hash get no prediction.
- Packaged builds keep no actor lists for cells, so the cell of an unloaded actor cannot be named there. `wpi.ExplainHere` and `wpi.ExplainAt` explain a position instead.
- Packaged development builds have the console commands and no on-screen map.
- The prediction uses the data layer states and streaming sources set in the editor, not the ones your game changes at runtime.
- The memory estimate is rough and covers loaded cells only.
