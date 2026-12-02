---
title: "Bulk editing hundreds of assets in Unreal Engine, beyond the Property Matrix"
description: "The Property Matrix handles plain properties. LODs, collision, material slots and naming conventions aren't. Here's how to batch them in Unreal Engine."
date: 2026-12-03T12:50:00Z
tags: ["Editor", "Performance"]
plugin: bulk-asset-actions
---

Sooner or later every Unreal project needs the same change made to hundreds of assets: every texture in a pack set to the right compression, every prop mesh given LODs, every material instance pointed at a new parent. This post looks at what the editor gives you for that, where it stops, and my favourite bulk action.

## Why I wanted this

We kept making the same setting change on hundreds of assets by hand: texture compression, collision, LODs, Nanite. Open the asset, change the value, save, next one. Some of it can be done with bulk edit in the Property Matrix, but a lot of it can't.

The other option was writing Editor Utility Widgets. They work, but every job became another script, and they piled up in whichever project we wrote them in. What I wanted was one set of actions that works on any project, from the right-click menu.

## Where the Property Matrix stops

The [Property Matrix](https://dev.epicgames.com/documentation/en-us/unreal-engine/property-matrix-in-unreal-engine) is good at what it does: select some assets, pick a property, set it on all of them. Plenty of the jobs you actually need aren't a single property, though:

- Generating LODs runs the mesh reduction and rebuilds the mesh.
- Adding collision means generating convex hulls.
- Removing unused material slots means remapping the sections that use the slots after it.
- A naming convention means renaming assets and fixing every reference to them.
- Re-parenting a Blueprint means recompiling it against a new parent class.

Those are operations, not properties, and that's where you end up opening assets one by one again.

## LODs on 500 meshes in one click

My favourite action is the LOD one, because it replaces the most clicking. Select every mesh in a folder, pick **Generate LODs**, and each mesh gets LOD 0 plus a chain of reductions. Under the hood it's the engine's own `UStaticMeshEditorSubsystem::SetLods`, the same reduction the Static Mesh editor uses, with these settings:

```cpp
/** LOD 0 at 100%, then each LOD halves the triangle count. Screen sizes are computed automatically. */
FStaticMeshReductionOptions MakeReductionOptions(const int32 NumLODs)
{
	FStaticMeshReductionOptions Options;
	Options.bAutoComputeLODScreenSize = true;
	float Percent = 1.f;
	for (int32 LOD = 0; LOD < NumLODs; ++LOD)
	{
		FStaticMeshReductionSettings Settings;
		Settings.PercentTriangles = Percent;
		Options.ReductionSettings.Add(Settings);
		Percent *= 0.5f;
	}
	return Options;
}
```

With the default of 4, that's 100%, 50%, 25% and 12.5% of the triangles. `bAutoComputeLODScreenSize` lets the engine pick when each LOD switches in, instead of you guessing screen sizes for every mesh. There's also a **Generate LODs And Enable Streaming** version that makes all of them streamable in the same pass, and a **Set LOD Group** action if you'd rather use the engine's [LOD group presets](https://dev.epicgames.com/documentation/en-us/unreal-engine/static-mesh-automatic-lod-generation-in-unreal-engine).

Meshes that already have that many LODs are left alone. That matters more than it sounds: they're not modified, not rebuilt, and not checked out of source control.

## 108 actions, by asset type

That's the idea behind all 108 actions: settings you'd normally change one asset at a time, available on a whole selection from **Scripted Asset Actions** in the Content Browser's right-click menu. A few groups:

- **Textures:** one-click presets for normal maps, masks, UI and pixel art, compression, sRGB, max size, LOD bias, mips, filtering, and flipping the green channel for normal maps made for the other convention (DirectX or OpenGL).
- **Static meshes:** Nanite on or off with fallback settings, LODs, collision complexity and presets, replacing materials, removing unused material slots, lightmap resolution, distance fields, ray tracing.
- **Materials and instances:** blend mode, shading model, usage flags, parent, and scalar, vector, texture and static switch parameters.
- **Animation and audio:** looping, root motion, compression, sound classes, attenuation, and more.
- **Any asset:** a naming convention (`SM_`, `T_`, `M_`, `MI_`, `BP_`, `WBP_` and more, configurable in Project Settings), prefixes, suffixes and find and replace in names.

![Every action asks for its settings first, then applies them to the whole selection](../../assets/plugins/bulk-asset-actions/04_dialog.webp)

One of those deserves a note: material usage flags. In the editor, a material used on, say, a skeletal mesh without the matching usage flag gets the flag set and recompiles automatically. In a packaged game it can't do that, so the engine renders the default material instead; the comment in `Material.cpp` says exactly that. Setting usage flags in bulk before you cook avoids default-material surprises in the shipped build.

## Built for real projects

Bulk edits are only useful if you trust them, so every action is careful about a few things:

- **Undo:** each action is one Ctrl+Z, however many assets it changed. Renames are the exception: they work like renaming in the Content Browser, fixing references and saving, so you rename back instead.
- **Only what changes:** assets that already have the value aren't modified or checked out. With Perforce or Git locking, that's the difference between touching 7 files and touching 300.
- **Clear results:** every run ends with a summary like "42 changed, 7 already set, 3 skipped", and the Bulk Asset Actions message log lists every skipped or failed asset with the reason and a link to it.
- **Validation:** incompatible skeletons, missing parameters, wrong asset types and out-of-range values are skipped with an explanation instead of breaking assets.
- **Speed:** long runs show progress with a Cancel button, and 500 textures take well under a second.

## Using it

Select assets in the Content Browser (mixed types are fine, since each action only applies to the types it supports), right-click, and open **Scripted Asset Actions**. Pick an action, set its options, and press OK. My advice is the same as the docs': try an action on a few assets first, check the result, then run it on the whole folder.

## Closing

Most bulk work in Unreal isn't hard, it's just repetitive, and the Property Matrix only covers the part that's a single property. For everything else, having the operation itself in the right-click menu turns an afternoon of clicking into a minute.

[Bulk Asset Actions](/products/bulk-asset-actions/) is on [Fab](https://www.fab.com/listings/d6dcfc01-6503-4c9c-a836-51a1f883b067), and the [action reference](/docs/bulk-asset-actions/action-reference/) lists all 108. If there's a bulk edit you keep doing by hand that isn't in there, tell me at uedondev@gmail.com.
