---
title: "Why an Animation Montage doesn't play, show or finish in Unreal Engine"
description: "When Montage_Play refuses a montage, why a playing montage can show nothing, what stops a montage early, and why the Play Montage node gives no signal when the play fails."
date: 2026-12-11T12:01:00Z
tags: ["Animation", "Debugging"]
plugin: montage-debugger
draft: false
---

A montage that does nothing on screen has one of three causes. The engine refused to play it, it played without showing because no active Slot node draws it, or something stopped it. A refused play is often silent, and the Play Montage node's On Interrupted pin does not run when the play fails. The Montage Debugger plugin records every montage play in Play In Editor with what happened to it and why.

## How a montage plays

`UAnimInstance::Montage_Play` creates a montage instance on the anim instance and returns the montage's length, or 0 if it refused. **Play Anim Montage** on a character calls `Montage_Play` on the anim instance of the character's **Mesh** and nothing else. The **Play Montage** node does the same through `UPlayMontageCallbackProxy`.

The montage instance advances on the game thread every frame, fires its notifies and ends on its own. Its pose enters the animation only where a **Slot** node in the Anim Blueprint asks for it. These two parts are independent: a montage can play, fire events and end with no Slot node drawing it.

A new montage gets one track on `DefaultGroup.DefaultSlot`, Blend In and Blend Out of 0.25 s, and **Enable Auto Blend Out** on.

## Refused plays

`Montage_PlayInternal` plays a montage only if all of these hold, in UE 5.4 to 5.8:

| Check | When it fails | Log |
|---|---|---|
| A montage was given | Montage To Play is None | None |
| The length is more than 0 | A montage with no animation in it | None |
| Valid slot setup | Two tracks on the same slot, or tracks from different slot groups | `LogAnimMontage` warning: "Montage '...' not properly setup. Slot named '...' is already used in this Montage" or "Slot's group '...' is different than the Montage's group" |
| A skeleton on both sides | The anim instance or the montage has no skeleton | `LogAnimMontage` warning: "Playing a Montage (...) for the wrong Skeleton" |

From UE 5.5 a fifth case returns 0 with no log: the anim instance is being uninitialized, controlled by `a.Montage.EarlyOutMontageWhenUninitialized` (default on).

**Play Anim Montage** also returns 0 with no log when the character has no Mesh or the Mesh has no anim instance. A refused play broadcasts none of the montage delegates, because `OnMontageStarted` and the others belong to the instance that was never created.

The play rate is not checked. A montage played at rate 0 starts and never moves.

## The Play Montage node and failed plays

The Play Montage node is an async node. When the play fails, the proxy broadcasts **On Interrupted** inside the function that creates it, before the node has bound its output pins. The Blueprint never receives that broadcast: a failed play runs **Then** and nothing else.

**Play Montage And Wait** in the Gameplay Ability System binds its pins before the task starts, so a failed play reaches Blueprint as **On Cancelled**, with a warning in the log.

## Plays that don't show

A montage that plays but does not show has no active Slot node for its slot:

- **No Slot node** for the montage's slot in the Anim Blueprint. Epic's [Animation Slots page](https://dev.epicgames.com/documentation/en-us/unreal-engine/animation-slots-in-unreal-engine) states that montages require Slots in the Anim Graph.
- **A Slot node that isn't connected** to the Output Pose. The Anim Blueprint compiler removes nodes that are not reached from a root, so the node does not exist at runtime.
- **A Slot node in a state that isn't active**, or in a branch of a blend that is blended out.
- **A Slot node only in a linked Anim Blueprint or the post process Anim Blueprint.** **Play Anim Montage** and the Play Montage node play on the mesh's main anim instance. A linked instance reads the main instance's montages only when its **Use Main Instance Montage Evaluation Data** is on. With it off, the montage must be played on the linked instance itself.

**Is Slot Active** does not detect this. It checks the montage data, so it is true while a montage on that slot plays, even when the Anim Blueprint has no Slot node for it.

The mesh can also stop the montage from showing:

- **Animation Mode** set to **Use Animation Asset** plays one animation and has no slots.
- A mesh with a **Leader Pose Component** draws its leader's bones, so a montage on its own anim instance plays and does not show.
- A mesh that does not tick its pose: component tick off, or **Visibility Based Anim Tick Option** set to **Only Tick Pose When Rendered** while it is not rendered. `ACharacter` sets its Mesh to **Always Tick Pose**.
- **Pause Anims** or **No Skeleton Update** on the mesh.

## What stops a montage early

With **Stop All Montages** on (the default), playing a montage stops every montage in the same slot group. They stop as interrupted and blend out with the new montage's blend-in settings. Playing the same montage again stops the running one in the same way.

**Montage Stop** with a montage stops that montage. With Montage set to None it stops every active montage.

Changing the Anim Blueprint with **Set Anim Instance Class** replaces the anim instance. On UE 5.5 and later the old instance stops its montages: they blend out as interrupted, and **On Montage Ended** never fires. On 5.4 the montages are discarded without any event. From 5.7, calling it while the animation is updating logs a warning and does nothing.

A second montage with root motion, in another slot group, does not stop the first one. With the default **Root Motion Mode** (Root Motion from Montages Only), root motion comes from one montage instance, and the newer one takes over. The first montage keeps playing without moving the character. The engine's code to stop the older root motion montage depends on two montage properties that are hidden in the editor and marked deprecated since UE 4.5.

With **Enable Auto Blend Out** off, the montage stops at the end of its last section and holds its last pose. It does not blend out and **On Montage Ended** does not fire until something stops it.

## Multiplayer

`Montage_Play` and **Play Anim Montage** are not replicated. A montage played on the server does not play on clients, and the [Animation Montage page](https://dev.epicgames.com/documentation/en-us/unreal-engine/animation-montage-in-unreal-engine) says to replicate the play with an RPC. `ACharacter` replicates root motion montage data to simulated proxies, but only to correct a root motion montage that the client already plays. Montages played through the Gameplay Ability System component are replicated by that component.

## What the engine's debug tools show

| Tool | Shows | Does not show |
|---|---|---|
| `ShowDebug Animation` | The main anim instance's montages with section and weight, and the graph's Slot nodes with their weights | Refused plays, why a montage stopped, montages on linked or post process instances |
| [Animation Insights](https://dev.epicgames.com/documentation/en-us/unreal-engine/animation-insights-in-unreal-engine) and the Rewind Debugger | A track per montage with its weight, position and sections over time | Why the weight fell. A refused play leaves no track |
| `Log LogAnimMontage Verbose` | Every `Montage_Play` and stop, plus the refusal warnings | Silent refusals, plays that don't show |
| Pose Watch | The pose of one node in the Anim Blueprint | Montage state |

`ShowDebugToggleSubCategory Montages` turns the montage part of `ShowDebug Animation` on and off. Epic's [Animation Shortcuts and Tips page](https://dev.epicgames.com/documentation/en-us/unreal-engine/animation-shortcuts-and-tips-unreal-engine) lists these commands.

## How Montage Debugger explains a play

Press Play and open **Tools > Montage Debugger**. The **Live** page lists every montage play on every character with its outcome: Playing, Completed, Interrupted, Refused, Not showing or Stuck. Each play has the reason, the evidence (slots, states, groups, positions) and a fix. It shows how the montage was played and from where, for example "Play Anim Montage in BP_Hero.Attack", and what stopped it. In multiplayer Play In Editor a picker switches between the server and each client, and a play that ran on the server and on no client is flagged.

![Live in Play In Editor: every montage play on every character, with the reason, the evidence and the fix](../../assets/plugins/montage-debugger/01_live.webp)

Refused Blueprint plays are recorded because the plugin hooks the Blueprint montage play and stop functions while Play In Editor runs. The calls go to the same engine code, and the hooks are removed when play ends. A setting turns the hooks off.

![Refused plays caught from Blueprint: duplicate slot tracks, mixed slot groups, no mesh or anim instance, with the Blueprint that called it](../../assets/plugins/montage-debugger/03_refused.webp)

The **Explain** page takes a mesh and a montage and checks the setup the way the engine plays it: the slot setup, the slots in the compiled Anim Blueprint, linked and post process Anim Blueprints, the mesh's mode, its leader and its tick settings. In the editor it cannot know which state is active, so a slot inside a state gets a note.

![Explain: pick a mesh and a montage, and the plugin reads the Anim Blueprint the way the engine plays it](../../assets/plugins/montage-debugger/04_explain.webp)

**Project Check** reads every montage and Anim Blueprint in a folder. It reports montages the engine refuses, montage slots that no Anim Blueprint for their skeleton has, Slot nodes that are not connected, and linked or post process Anim Blueprints that do not see the main instance's montages. A project with 1,000 montages and 100 Anim Blueprints took 1.08 s the first time on UE 5.8, most of it loading the assets.

![Project Check: refused setups, slots no Anim Blueprint has, unconnected Slot nodes, linked and post process graphs](../../assets/plugins/montage-debugger/05_projectcheck.webp)

The plugin's capture cost was measured with 100 characters each playing a montage from C++ every 0.5 s: 0.07 ms a frame on UE 5.8 and 0.073 ms on 5.4.

## Usage

| Command | Does |
|---|---|
| `MontageDebugger.Explain` | Explains the last montage played by the selected character, the one you look at, or your pawn |
| `MontageDebugger.Explain AM_Attack` | Explains that montage on the same target |
| `MontageDebugger.Open` | Opens the tab |

The Blueprint nodes are in **Animation > Montage > Montage Debugger**: **Explain Montage**, **Get Last Montage Play** and three **To String** nodes. **Explain Montage** also works in packaged games. In C++, add `MontageDebugger` to your module's dependencies and call it when a play returns 0:

```cpp
#include "MontageDebuggerLibrary.h"

if (PlayAnimMontage(AttackMontage) <= 0.f)
{
	TArray<FMontageReason> Reasons;
	if (UMontageDebuggerLibrary::ExplainMontage(this, AttackMontage, Reasons)) // true if it found a problem
	{
		UE_LOG(LogTemp, Warning, TEXT("%s"), *UMontageDebuggerLibrary::ReasonsToString(Reasons));
	}
}
```

## Limits

- Montages played from C++, including Play Montage And Wait, are not hooked. A C++ play that starts is recorded. A refused C++ play is seen only when the engine logs it, so call **Explain Montage** after a play returns 0.
- Live records exist only in Play In Editor. The tab and the capture do not run in standalone or packaged games.
- Explain outside Play In Editor cannot know the active state, the blend weights or the play rate.
- For a Layered Blend per Bone it lists the bones the montage can show, and does not check whether the montage moves them.
- It was built and tested on Windows. Mac and Linux are listed but not tested.
