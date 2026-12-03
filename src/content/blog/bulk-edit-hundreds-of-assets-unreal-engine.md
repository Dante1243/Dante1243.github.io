---
title: "Bulk editing hundreds of assets in Unreal Engine, beyond the Property Matrix"
description: "The Property Matrix sets one property on many assets. Generating LODs, adding collision and renaming are operations. How to run those on a whole selection."
date: 2026-12-03T12:50:00Z
tags: ["Editor", "Performance"]
plugin: bulk-asset-actions
---

The Property Matrix sets a property on many assets at once. Generating LODs, adding collision, removing material slots and renaming assets are operations, and the Property Matrix does not run them. The Bulk Asset Actions plugin runs such operations on a selection of assets. Generate LODs is the example used here.

## Background

We made the same setting changes on hundreds of assets by hand: texture compression, collision, LODs and Nanite. Many of these changes cannot be made with bulk edit in the Property Matrix.

We also wrote Editor Utility Widgets for some of these jobs. We wanted one set of actions that works in every project from the right-click menu.

## Limits of the Property Matrix

The [Property Matrix](https://dev.epicgames.com/documentation/en-us/unreal-engine/property-matrix-in-unreal-engine) edits properties that the selected assets have in common. These tasks need more than a property change:

- Generating LODs runs mesh reduction and rebuilds the mesh.
- Adding collision generates convex hulls.
- Removing unused material slots remaps the mesh sections that use later slots.
- Applying a naming convention renames assets and fixes references to them.
- Re-parenting a Blueprint recompiles it with a new parent class.

![The Property Matrix sets one property value on many assets. Generating LODs, adding collision, removing material slots, renaming with reference fixes and re-parenting Blueprints need an operation](../../assets/blog/bulk-asset-actions/03_property-vs-operation.webp)

## Generate LODs

My favourite action is **Generate LODs**. Select the meshes, choose the action and enter the number of LODs. Each mesh gets LOD 0 and a series of reduced LODs. The action calls the engine's `UStaticMeshEditorSubsystem::SetLods` with these options:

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

With the default of 4 LODs, the triangle percentages are 100%, 50%, 25% and 12.5%.

![The engine's material preview mesh after Generate LODs, with 58,540, 29,270, 14,634 and 7,318 triangles at LOD 0 to LOD 3](../../assets/blog/bulk-asset-actions/01_lod-chain.webp)

 `bAutoComputeLODScreenSize` makes the engine calculate the screen size at which each LOD is used. **Generate LODs And Enable Streaming** also makes the LODs streamable. **Set LOD Group** applies one of the engine's [LOD group presets](https://dev.epicgames.com/documentation/en-us/unreal-engine/static-mesh-automatic-lod-generation-in-unreal-engine).

A mesh that already has the requested number of LODs is skipped. It is not modified, not rebuilt and not checked out of source control.

## Action list

The plugin has 108 actions in the **Scripted Asset Actions** submenu of the Content Browser's right-click menu. The menu shows the actions that apply to the selected asset types.

| Asset type | Examples |
|---|---|
| Textures | Presets for normal maps, masks, UI and pixel art; compression, sRGB, max size, LOD bias, mips, filtering; flip the green channel of normal maps (DirectX and OpenGL conventions) |
| Static meshes | Nanite on or off with fallback settings, LODs, collision complexity and presets, replace materials, remove unused material slots, lightmap resolution, distance fields, ray tracing |
| Materials and instances | Blend mode, shading model, usage flags, parent, and scalar, vector, texture and static switch parameters |
| Animation and audio | Looping, root motion, compression, sound classes, attenuation |
| Any asset | Naming convention prefixes (`SM_`, `T_`, `M_`, `MI_`, `BP_`, `WBP_` and others, editable in Project Settings), add or remove a prefix or suffix, find and replace in names |

![The options dialog of an action. The values are applied to every selected asset](../../assets/plugins/bulk-asset-actions/04_dialog.webp)

Unreal reads normal maps in the DirectX convention. A normal map made in the OpenGL convention has its green channel inverted, so raised details look dented under light. **Flip Green Channel** converts the selected textures.

![A normal map with raised bumps made in the OpenGL convention, before and after Flip Green Channel, on a plane lit from the top. The bumps look dented before the flip and raised after it](../../assets/blog/bulk-asset-actions/04_normal-flip.webp)

Material usage flags are one case where a bulk action prevents a problem in the packaged game. In the editor, a material used on a mesh type without the matching usage flag gets the flag set and is recompiled. A packaged game cannot do that and renders the default material, as a comment in `Material.cpp` states. Setting the flags on all affected materials before cooking avoids this.

![A material without the skeletal mesh usage flag. In the editor the flag is set and the material recompiles. In a packaged game the mesh renders with the default material](../../assets/blog/bulk-asset-actions/05_usage-flags.webp)

## Undo, source control and results

- Each action is one undo step for all the assets it changed. Rename actions are the exception. They work like a rename in the Content Browser: references are fixed, the assets are saved and the rename cannot be undone with Ctrl+Z.
- An asset that already has the requested value is not modified and not checked out of source control.
- After each run, a notification shows a summary such as "42 changed, 7 already set, 3 skipped". The Bulk Asset Actions message log lists each skipped or failed asset with the reason and a link to the asset.
- Invalid input is skipped with an explanation. Examples are an incompatible skeleton, a missing parameter, a wrong asset type or a value out of range.
- Long runs show a progress bar with a Cancel button.

Run times on UE 5.8.4 for three actions on generated 512 x 512 textures and 9,800-triangle meshes are below. Each time runs until the engine has finished recompiling the changed textures and meshes. Add prefix includes fixing references and saving.

![Run time on a log scale for 10, 100 and 500 assets. Compression to BC7: 0.5 s, 4.5 s and 21 s. Generate LODs: 5.2 s, 42 s and 3.3 min. Add prefix: 0.5 s, 3.6 s and 40 s](../../assets/blog/bulk-asset-actions/02_run-time.webp)

## Usage

Select assets in the Content Browser. The selection can contain several asset types, and each action applies to the types it supports. Right-click, open **Scripted Asset Actions**, choose an action, set its options and press OK. Run an action on a few assets and check the result before running it on a whole folder. The [action reference](/docs/bulk-asset-actions/action-reference/) lists all 108 actions.
