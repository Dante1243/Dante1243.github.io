---
title: "Why AI MoveTo fails in Unreal Engine, and why a partial path reports Success"
description: "What MoveTo's results mean, why a move that stops short ends in Success, where the failure reasons are logged, and the navmesh, agent and filter causes of a missing path."
date: 2026-12-12T12:00:00Z
tags: ["AI", "Debugging"]
plugin: ai-pathfinding-doctor
draft: false
---

When an AI does not move, MoveTo returns a result code and nothing else. The reason is written only to the Visual Logger, and only while it records. A move that stops short of its goal on a partial path ends in Success, so it does not look like a failure at all. The AI Pathfinding Doctor plugin explains why a path between two points fails, and records every failed AI move while you play.

## How MoveTo reports a result

`AAIController::MoveTo` returns an `EPathFollowingRequestResult`: Failed, AlreadyAtGoal or RequestSuccessful. A request that starts ends later with an `EPathFollowingResult` in `OnMoveCompleted`:

| Result | Meaning |
|---|---|
| Success | The AI reached the end of its path |
| Blocked | The AI did not move: path following samples its position every 0.5 s and reports Blocked when 10 samples are within 10 cm of each other |
| OffPath | The AI left its path |
| Aborted | The move was stopped. A new MoveTo while one runs aborts the old one with the NewRequest flag |
| Invalid | The request was invalid. A failed request ends with Invalid |

The **AI MoveTo** node reports differently. When the request fails, for example with no path or a goal off the navmesh, the node fires **On Fail** with **Aborted** after 0.1 s, while the controller's `OnMoveCompleted` receives Invalid. A MoveTo called every tick aborts its own previous move each frame, and each of those also comes out as Aborted.

## Partial paths report Success

A partial path is the part of a path that gets closest to the goal when the goal can't be reached. Partial paths are allowed by default everywhere: in `FAIMoveRequest`, in `MoveToLocation` and `MoveToActor`, in the **AI MoveTo** node and in the Behavior Tree **Move To** task, which reads **Accept Partial Paths** (on) from **Project Settings > Engine > AI System**.

For a partial path, `UPathFollowingComponent::HasReachedDestination` uses the last point of the path as the destination, not the goal. The AI walks to that point and the move finishes with Success. The AI MoveTo node fires **On Success** and the Behavior Tree task succeeds. Only `UPathFollowingComponent::DidMoveReachGoal()` returns false, because the engine sets it to `Result.IsSuccess() && !HasPartialPath()`.

To make an unreachable goal fail, turn off **Allow Partial Path** on the node or task, or check `DidMoveReachGoal()` in `OnMoveCompleted`.

## Where the failure reason is logged

`AAIController::MoveTo` writes its reasons, such as "failed to project destination location to navmesh", with `UE_VLOG` to `LogAINavigation`. `UE_VLOG` writes to the [Visual Logger](https://dev.epicgames.com/documentation/en-us/unreal-engine/visual-logger-in-unreal-engine) only while it records, and not to the Output Log. To see them, open it with the `VisLog` console command and start recording before the move fails.

A MoveTo with a goal actor that no longer exists, or on a controller without a Path Following component, returns Failed with no event and no log line.

## Why there is no path

A path search needs the start and the goal on the navmesh, connected by polygons that the agent and the query filter allow:

| Cause | Engine detail |
|---|---|
| Start or goal off the navmesh | Points are projected with the navmesh's Default Query Extent, 50 x 50 x 250 cm. `MoveToLocation` in C++ does not project its goal by default (`bProjectDestinationToNavigation = false`). The AI MoveTo node does |
| No navmesh there | The area is outside every Nav Mesh Bounds Volume, or the navmesh is only generated around Navigation Invokers and none is near |
| Separate islands | Start and goal are on polygons with no connection: a gap, a step higher than **Agent Max Step Height** (35 cm), a slope steeper than **Agent Max Slope** (44 degrees), or a wall |
| A Null area | A Nav Modifier Volume with `NavArea_Null` removes the navmesh under it. Recast maps it to its null area, so no polygons are built there |
| The query filter | A filter that excludes an area removes those polygons from the search |
| The node limit | The search visits at most 2,048 nodes (`DefaultMaxSearchNodes`). It is a config value with no field in Project Settings: set it in `DefaultEngine.ini` under `[/Script/NavigationSystem.RecastNavMesh]` |
| A navmesh that is out of date | **Runtime Generation** defaults to Static, so a movable wall or door that moves at runtime does not change the navmesh |
| World Partition | With a World Partitioned navmesh, the navmesh is stored in chunk actors that stream with the world. A goal in an unloaded chunk has no navmesh |

Epic's [navigation mesh settings page](https://dev.epicgames.com/documentation/en-us/unreal-engine/navigation-mesh-settings-in-the-unreal-engine-project-settings) and the [page on modifying the navmesh](https://dev.epicgames.com/documentation/en-us/unreal-engine/overview-of-how-to-modify-the-navigation-mesh-in-unreal-engine) cover these settings.

## Agents and navmeshes

The default navmesh is generated for an agent with a radius of 34 cm and a height of 144 cm, in `BaseEngine.ini`. The default `ACharacter` capsule has a radius of 34 cm and a half-height of 88 cm, which makes a nav agent 176 cm tall. The navmesh keeps 144 cm of headroom, so it can lead a default character under a ceiling that its capsule does not fit under.

With more than one entry in **Supported Agents** (**Project Settings > Navigation System**), each agent size gets its own navmesh. An AI uses the navmesh whose agent fits it best by radius, then by height. On UE 5.8 the engine also skips agents whose Can Fly setting differs; 5.4 to 5.7 do not. An AI bigger than every Supported Agent gets the closest one, which has no room for it in narrow places. **Preferred Nav Data** on the agent compares the navmesh class only, so it can't choose between two Recast navmeshes.

## What the engine's debug tools show

| Tool | Shows | Does not show |
|---|---|---|
| **P** in the editor viewport (`show Navigation` in game) | The navmesh. In game it is drawn within 50 m only | Paths or why one fails |
| [Gameplay Debugger](https://dev.epicgames.com/documentation/en-us/unreal-engine/using-the-gameplay-debugger-in-unreal-engine), AI category | The AI's navmesh and path following status. Its path only with `ai.debug.DrawPaths 1` | Why a move failed |
| Gameplay Debugger, Navmesh category | The navmesh tiles around the player, dirty areas and the Supported Agents | Anything per move |
| Visual Logger | MoveTo's failure lines and path following events, if recording was on | Which polygon, ledge or volume is in the way |
| Navigation Testing Actor | Whether a path exists between two placed actors, if it is partial, and if the search ran out of nodes | Why |

Epic's [AI Debugging page](https://dev.epicgames.com/documentation/en-us/unreal-engine/ai-debugging-in-unreal-engine) covers the Gameplay Debugger categories for AI.

## How AI Pathfinding Doctor explains a failed path

Open **Tools > AI Pathfinding Doctor**. On **Point Check**, pick a start and a goal: click a spot in the viewport, an actor in the Outliner, or select two actors. Choose the agent (the default navmesh, a Supported Agent or a pawn from the level), a query filter and **Allow partial path**, as MoveTo would use them. The plugin lists the reasons, each with its evidence (distances, heights, the actor or volume involved) and a fix. The viewport shows both navmesh islands, the partial path and the gap between them.

![Point Check: the reason, the evidence and a fix, drawn in the viewport](../../assets/plugins/ai-pathfinding-doctor/01_pointcheck.webp)

The plugin can name 42 problems. They cover the causes above, the agent (too big for the route, bigger than every Supported Agent, on another navmesh than expected), collision that the navmesh ignores, and the partial path that ends in Success.

![Agent size, navmesh choice, query filter and partial paths, as MoveTo uses them](../../assets/plugins/ai-pathfinding-doctor/04_agent.webp)

**Health Scan** checks the whole level in one click: missing or overlapping Nav Mesh Bounds Volumes, small walled-in navmesh pockets with the actor they are inside, separate navmesh areas, movable objects on a Static navmesh, blocking collision that the navmesh ignores, and placed AIs standing off the navmesh. On our test PC a 1 km by 1 km level with two navmeshes and 45,000 navmesh polygons scanned in about 25 ms on UE 5.8 and 29 ms on 5.4.

![Health Scan: bounds volumes, walled-in pockets, ignored collision, AIs standing off the navmesh](../../assets/plugins/ai-pathfinding-doctor/03_healthscan.webp)

The **Live (PIE)** page lists every failed, aborted or stopped-short move of every AI controller while you play, with the reason worked out at the moment it failed: blocked on the way (with the actor in the way), off its path, replaced by another move request (counted, so a MoveTo on Tick shows as one row with a repeat count), stopped, path invalidated or goal off the navmesh. It covers AI MoveTo, Move To Location, Move To Actor, AI tasks and the Behavior Tree Move To task. **Recheck** runs a new check from where the AI stands.

![Live in Play In Editor: every failed AI move with the reason at the moment it failed](../../assets/plugins/ai-pathfinding-doctor/02_live.webp)

## Usage

| Command | Does |
|---|---|
| `PathfindingDoctor.Explain` | Explains the AI in front of the camera, or the selected one, on screen and in the Output Log |
| `PathfindingDoctor.Explain BP_Guard` | Explains an AI by name |
| `PathfindingDoctor.Open` | Opens the tab |

The Blueprint nodes are in **AI > Pathfinding Doctor**: **Explain Path Failure**, **Explain Move Failure**, **Get Last Move Failure**, **Get Main Reason** and two **To String** nodes. The Explain nodes also work in packaged games. In C++, add `PathfindingDoctor` to your module's dependencies. This controller logs the reason when a move fails or stops short:

```cpp
#include "PathfindingDoctorLibrary.h"

void AMyAIController::OnMoveCompleted(FAIRequestID RequestID, const FPathFollowingResult& Result)
{
	Super::OnMoveCompleted(RequestID, Result);

	FPathfindingDiagnosisResult Diagnosis;
	const bool bReachedGoal = Result.IsSuccess() && GetPathFollowingComponent()->DidMoveReachGoal();
	// LastGoal is the goal this controller passed to MoveTo.
	if (!bReachedGoal && UPathfindingDoctorLibrary::ExplainMoveFailure(this, LastGoal, nullptr, Diagnosis))
	{
		UE_LOG(LogTemp, Warning, TEXT("%s"), *Diagnosis.ToString());
	}
}
```

## Limits

- It analyses Recast navmeshes. Other navigation data gets the projection, path and agent checks only.
- A Null area is named only when it comes from a Nav Modifier Volume. From a component, a mesh's nav area or an obstacle, the result is "separate islands" without the actor.
- When AI MoveTo can't project its goal, the engine overwrites the goal, so the Live page says the goal isn't on the navmesh but can't show where it was. For the Behavior Tree Move To task the goal is read from its blackboard key.
- The Live page and Get Last Move Failure work in Play In Editor only. Moves made by a player controller are not recorded.
- Detour Crowd and RVO avoidance are not analysed.
- It was built and tested on Windows. Mac and Linux are listed but not tested.
