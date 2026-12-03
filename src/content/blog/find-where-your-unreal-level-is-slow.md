---
title: "Finding where your Unreal level is expensive to render"
description: "Stat commands and Unreal Insights measure the current view. How to estimate render cost per area of a level, and how shadow draw cost differs by version."
date: 2026-12-03T12:52:00Z
tags: ["Performance", "World Partition"]
plugin: level-heatmap
---

Stat commands and Unreal Insights measure the view the camera has at that moment. They do not show which areas of a level are expensive. The Level Performance Heatmap plugin estimates render cost for every area of a level. Its measurements also show that the number of shadow draw calls for the same scene differs between UE 5.4 and 5.8.

## Background

Our level ran badly in some areas. We found them by flying through the level with `stat unit` on screen and watching for the frame time to rise. Unreal Insights showed what was expensive in a captured frame, but it did not show where in the level the expensive areas were. Before a release we wanted to check the whole level, including areas nobody had walked through recently.

## What stat commands and Insights show

[Stat commands](https://dev.epicgames.com/documentation/en-us/unreal-engine/stat-commands-in-unreal-engine) such as `stat unit` and `stat gpu` report the cost of the current view. [Unreal Insights](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-insights-in-unreal-engine) reports which passes and tasks took time in a captured frame. Both need the camera to be in the expensive area already.

A large level has many possible camera positions. Expensive areas include places with many overlapping lights, streets where every prop casts a shadow, and fields of meshes without LODs. Some of them are rarely visited during development.

## Cost per grid cell

Level Performance Heatmap divides the level into a top-down grid. The default cell size is 50 m. For each cell it adds up estimated draws, triangles, Nanite triangles, primitives, shadow-casting lights and translucent sections. Each cell is coloured against a budget: yellow from half the budget and red at or above it. The default budgets per cell are 300 estimated draws, 2 million triangles and 4 shadow-casting lights. Budgets are set in Project Settings.

![One grid cell: the draws, triangles and shadow-casting lights of the actors in it are added up and compared with the budget per cell, and the cell is coloured by the metric you pick](../../assets/blog/level-heatmap/01_cell-sum.webp)

The result is shown in a panel and in the viewport, as a flat grid over the level or projected onto the level's surfaces. The scan reads the level's contents and does not need the game to run.

![A level with cells coloured by estimated cost, drawn onto the level in the viewport](../../assets/plugins/level-heatmap/01_hero.webp)

The numbers are estimates of what each cell contains. They are not profiler measurements. They leave out costs that every view pays, such as the sky and post-processing. Use them to compare cells with each other, or one cell before and after a change.

## Shadow draw cost by engine version

The draw estimate was checked against the engine's draw call counter on UE 5.4 to 5.8. The shadow cost of the same scene differs between versions, so the plugin has one row of measured values per engine version:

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

Each row holds the engine minor version, the draws per shadow-casting light with virtual shadow maps, and three values for regular shadow maps: draws per caster section and cube face, draws per shadow view, and draws per light.

- With [virtual shadow maps](https://dev.epicgames.com/documentation/en-us/unreal-engine/virtual-shadow-maps-in-unreal-engine), a shadow-casting local light cost about 13 draws on 5.4 and about 3 on 5.5 to 5.8.
- With regular shadow maps, a point light's shadow on 5.4 was one pass of about 6 draws, whatever it covered. On 5.5 to 5.8, every shadow-casting mesh section is drawn into each face of the cube, so the cost grows with the number of casters.

![Draws per shadow-casting point light in the test scene of 16 lights over 9 boxes. With virtual shadow maps: 13.0 on UE 5.4 and 3.3 to 3.4 on 5.5 to 5.8. With shadow maps: 6.4 on 5.4 and 83.4 to 97.4 on 5.5 to 5.8](../../assets/blog/level-heatmap/02_shadow-by-version.webp)

The values per light include the few draws of the boxes themselves. With shadow maps on 5.5 to 5.8 they depend on the number of casters in the scene, so they apply to this scene only.

The same level can therefore have a different draw count after an engine upgrade. The plugin picks the model from `r.Shadow.Virtual.Enable`. In the plugin's test level, the estimate was within about 10 draws of the measured count for every type of hotspot on each version. The coefficients were measured on this level.

![Estimated and measured draws for each hotspot type in the test level on UE 5.8: high-poly 8 and 10, skinned 32 and 32, Nanite 2 and 2, HISM 22 and 20, ISM 2 and 2, lights 52 and 53, glass 248 and 248, empty 4 and 2](../../assets/blog/level-heatmap/03_estimate-vs-measured.webp)

## Issues and fixes

Each cell lists its issues in order of cost, for example "16 shadow-casting lights overlap here". There are 17 checks: 12 per cell and 5 for the whole level. Most issues have a fix button, such as Enable Nanite, Generate LODs, Turn off shadows, Set draw distance or Add Cull Distance Volume. A fix asks for confirmation and is one undo step.

![A cell before and after shadows were turned off on 11 overlapping street lights. The cell goes from 65 to 32 estimated draws](../../assets/plugins/level-heatmap/03_after.webp)

After a scan, the heatmap updates when actors are added, moved, deleted or edited. A new scan is not needed for those changes.

In the plugin's demo town, with a budget of 50 estimated draws per cell, 7 of 140 cells were over budget. After the one-click fixes for the whole-level issues, 1 cell was over budget, and the estimated draws for the level went from 2,078 to 1,649. The translucent glass panels were left as they were, because that fix needs manual work.

![The demo town's heatmap before and after the one-click fixes: 7 cells over the budget before and 1 after](../../assets/blog/level-heatmap/04_level-before-after.webp)

## World Partition

On a World Partition map, a scan covers loaded and unloaded actors. It reads unloaded actors from World Partition's actor data and does not load them. In the default hybrid mode, a test world with 3,339 actors scanned in under a second, and the result matched a scan with everything loaded. Values read without loading an actor are marked with `~`, because instance counts and per-actor overrides are not known until the actor loads. **Load this cell** loads one cell and shows exact numbers.

![Scan time on a log scale. A Hybrid scan of a World Partition map with nothing loaded took 190, 203 and 319 ms for 339, 3,339 and 30,339 actors. A scan with every actor loaded took 3.1, 11 and 90 ms](../../assets/blog/level-heatmap/05_scan-time.webp)

Loading every actor of the 30,339-actor map in the editor took 14.7 seconds before that 90 ms scan could run.

## Budgets, ignore list and CSV export

- Budgets are stored in Project Settings and shared by the team.
- An issue that is intended can be ignored with a note. The ignore list is saved in `Config/LevelHeatmapIgnore.json`, which can be committed to source control.
- `LevelHeatmap.Scan Mode=Hybrid Csv=<path>` in the editor console writes the result to a CSV file.

A scan of a level with 344 actors and 20,000 instances took about 5 ms. The plugin does no work until a scan is started. The [quick start](/docs/level-heatmap/quick-start/) has six steps.
