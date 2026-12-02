---
title: "Finding where your Unreal level is expensive to render"
description: "Stat commands show what's slow where you stand. Here's how to see where a whole level is expensive, and why shadow cost changes between engine versions."
date: 2026-12-03T12:52:00Z
tags: ["Performance", "World Partition"]
plugin: level-heatmap
---

Your level runs fine in most places and badly in a few, and you find out by flying around with `stat unit` open. I'll go through why the usual tools answer "what is slow" but not "where", a different way to look at a level's cost, and something most people don't expect: the same scene can cost a different number of draws on different engine versions.

## Why I wanted this

Our level ran badly in some spots, and the only way to find them was to fly around with `stat unit` and wait for the numbers to jump. Unreal Insights is excellent at telling you what's expensive in a frame, but it doesn't tell you where in the level that frame was. And before a release, I wanted to check the whole level, not just the parts someone happened to walk through.

## What the usual tools tell you

[Stat commands](https://dev.epicgames.com/documentation/en-us/unreal-engine/stat-commands-in-unreal-engine) like `stat unit` and `stat gpu` tell you how expensive the current view is. [Unreal Insights](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-insights-in-unreal-engine) tells you exactly which passes and which work made a captured frame slow. Both are the right tools once you're standing in the bad spot.

The problem is getting there. A big level has hundreds of places a camera can be, and the expensive ones are often the ones nobody looks at during development: the corner with twenty overlapping lights, the street where every prop casts shadows, the field of meshes without LODs. Profilers measure where you are; they can't tell you where to go.

## A map of cost instead of a profile

Level Performance Heatmap turns that around. It splits the level into a top-down grid (50 m cells by default) and adds up, for each cell, what it contains: estimated draws, triangles, Nanite triangles, primitives, shadow-casting lights and translucent sections. Each cell is coloured against a budget: yellow from half of it, red at or above. The defaults are 300 estimated draws, 2 million triangles and 4 shadow-casting lights per cell, and you set your own in Project Settings.

![Estimated draws, triangles, lights and translucency per cell, painted onto the level](../../assets/plugins/level-heatmap/01_hero.webp)

You see it in a panel and in the viewport, either as a flat grid over the level or painted onto the floors, walls and props themselves. Nothing needs to be played or rendered from every angle, which is what makes checking a whole level practical.

To be clear about what it is: the numbers are an estimate of what each cell contains, not a profiler. They leave out costs every view pays anyway, like the sky and post-processing. So compare cells with each other, or one cell before and after a change. That's what you want for finding hotspots anyway.

## Every engine version draws shadows differently

An estimate is only useful if it's close, so the draw model was measured against the engine's real draw counts on every version from 5.4 to 5.8. That's where it gets interesting: the shadow cost of the same scene changed between versions.

```cpp
/**
 * Local-light shadow coefficients per engine version, measured with a -game camera sweep
 * (16 overlapping shadow-casting point lights over 9 boxes, net GNumDrawCallsRHI).
 */
const FShadowRow GShadowTable[] =
{
	// 5.4: VSM ~13 draws per light; point light shadow maps are one pass (~6 per light, casters don't matter).
	{ 4, 12.8f, 0.f, 0.f, 6.1f },
	// 5.5 - 5.8: VSM ~3 per light; shadow maps draw every caster section into each cube face
	// (5.5 measured 1.2 draws per caster section x face, 5.6 - 5.8 1.0).
	{ 5, 3.0f, 1.2f, 4.4f, 0.f },
	{ 6, 3.0f, 1.f, 4.4f, 0.f },
	{ 7, 3.0f, 1.f, 4.4f, 0.f },
	{ 8, 3.0f, 1.f, 4.4f, 0.f },
};
```

Each row is an engine minor version, then the measured costs: draws per shadow-casting light with virtual shadow maps, and the costs for regular shadow maps (per caster section and cube face, per shadow view, and per light). Read the comments and two things stand out:

- **[Virtual shadow maps](https://dev.epicgames.com/documentation/en-us/unreal-engine/virtual-shadow-maps-in-unreal-engine)** cost about 13 draws per shadow-casting local light on 5.4, and about 3 from 5.5 on.
- **Regular shadow maps** went the other way. On 5.4 a point light's shadow is one pass, about 6 draws whatever it covers. From 5.5, every shadow-casting mesh section is drawn into each face of the cube, so a point light over a busy area costs far more.

So a level can get noticeably cheaper or more expensive in draws just from an engine upgrade, depending on which shadow method you use. The heatmap follows `r.Shadow.Virtual.Enable` to pick the right model. In the test level it lands within about 10 draws of the real count for every hotspot type, on every version from 5.4 to 5.8.

## Plain-language issues, one-click fixes

A red cell is only useful if you know why. Each cell lists its issues ranked by cost, in plain language, like "16 shadow-casting lights overlap here", from 17 checks: 12 per cell and 5 for the whole level. Most come with a fix: Enable Nanite, Generate LODs, Turn off shadows, Set draw distance, Add Cull Distance Volume. Every fix asks first and is one Ctrl+Z to undo, and the heatmap updates as soon as it's applied.

![Shadows turned off on 11 overlapping street lights: the cell drops from 65 to 32 draws](../../assets/plugins/level-heatmap/03_after.webp)

It keeps up with you while you work, too. Move, add, delete or edit actors and the affected cells update without a rescan.

## World Partition without loading the world

Loading an entire World Partition map to check it defeats the point of World Partition. So on a World Partition map, a scan covers every actor, loaded or not, by reading what the world already knows about unloaded actors. In the default hybrid mode a 3,339-actor test world scans in well under a second and matched a fully loaded scan. Numbers read without loading an actor are marked with `~`, since things like instance counts aren't known until it loads, and **Load this cell** gets you the exact numbers for any one cell.

## Before a release

The point of a map is that you can check the whole level on purpose, not by accident. Some things that help with that:

- Budgets live in Project Settings, so the whole team colours against the same numbers.
- Intended issues can be ignored with a note. The ignore list is saved in `Config/LevelHeatmapIgnore.json`, so it goes into source control with everything else.
- From the editor console, `LevelHeatmap.Scan Mode=Hybrid Csv=<path>` writes the result to a CSV, so a level's cost can be tracked over time.

A scan of a normal level takes milliseconds (about 5 ms for 344 actors and 20,000 instances), and nothing runs until you ask for it.

## Closing

Profilers answer "why is this frame slow". Before you can ask that, you need to know which part of the level to stand in, and a top-down map of cost answers that in one scan. The shadow numbers are a good reminder too: re-check your hotspots after an engine upgrade, because the same scene isn't guaranteed to cost the same.

[Level Performance Heatmap](/products/level-heatmap/) is on [Fab](https://www.fab.com/listings/b2dfeb06-3556-4b59-be8d-bf9e3c10764d), and the [quick start](/docs/level-heatmap/quick-start/) is six steps from install to your first fix.
