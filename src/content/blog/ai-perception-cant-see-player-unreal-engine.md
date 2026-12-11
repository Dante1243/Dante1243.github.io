---
title: "Why an AI can't see or hear the player in Unreal Engine"
description: "How the AI Perception component decides what an AI senses: detection by affiliation and teams, stimuli source registration, the 3D sight cone, the sight trace, noises and stimulus age."
date: 2026-12-11T12:00:00Z
tags: ["AI", "Debugging"]
plugin: ai-perception-debugger
draft: true
---

An AI with an AI Perception component and the default sight and hearing settings does not perceive a default player pawn. Sight treats the player as neutral and hearing treats the player as friendly, and both senses detect enemies only. Other causes are a target that never registered for sight, a view cone that is measured in 3D and a trace that something else blocks. The engine's debug views show what an AI perceives but not why it does not perceive a target. The AI Perception Debugger plugin names the reason for an AI and a target, with the numbers and a fix.

## How the AI Perception component works

The [AI Perception component](https://dev.epicgames.com/documentation/en-us/unreal-engine/ai-perception-in-unreal-engine) is a listener. It holds a list of sense configs (sight, hearing, damage, touch, team and prediction), and the perception system matches it against stimuli sources and reported events. The component goes on the AI controller. On a pawn, sight and hearing still work, but the damage, touch and prediction events look for the controller and do not reach it.

A pawn gets its AI controller only if **Auto Possess AI** matches how the pawn was created. The default is **Placed in World**, so a pawn spawned during play has no AI controller, and no perception if the component is on the controller, unless the setting is **Spawned** or **Placed in World or Spawned**.

Perception runs where the AI system exists. `UWorld::CreateAISystem` does not create it on a client unless `bInstantiateAISystemOnClient` is set in `DefaultEngine.ini`, so in multiplayer an AI perceives on the server.

The sight and hearing defaults come from `BaseGame.ini`, with one exception:

| Setting | Default | Where it comes from |
|---|---|---|
| Sight Radius | 3,000 cm | `BaseGame.ini` |
| Lose Sight Radius | 3,500 cm | `BaseGame.ini` |
| Peripheral Vision Half Angle | 90 degrees (180 degrees in total) | `BaseGame.ini` |
| Detection By Affiliation, sight and hearing | Enemies only | `BaseGame.ini` |
| Hearing Range | 3,000 cm | The `UAISenseConfig_Hearing` constructor |
| Max Age | 0 (never expires) | `UAISenseConfig` |

`BaseGame.ini` also has `HearingRange=768` in the hearing config section, but `HearingRange` is not a config property in UE 5.4 to 5.8, so the engine ignores that line and the default stays 3,000 cm.

## Detection by affiliation and teams

Each sense filters targets by attitude: hostile, neutral or friendly. Sight works out the attitude once, when it pairs an AI with a target, and a pair that fails the filter gets no sight query. No cone test or trace runs for it, and no event fires.

Sight asks the AI's team agent for its attitude towards the target actor. The team agent is the component's owner, and `AAIController` implements `IGenericTeamAgentInterface`. The default `GetTeamAttitudeTowards` returns Neutral when the other actor does not implement the interface, and `APawn`, `ACharacter` and `APlayerController` do not implement it. A default player pawn is therefore neutral to sight, and the default filter only detects enemies.

Hearing and touch compare team IDs. An actor without the interface has `FGenericTeamId::NoTeam`, which is 255, and the default attitude solver returns Hostile for two different IDs and Friendly for two equal ones. An AI controller with no team and a player with no team are both 255, so hearing treats the player as friendly. An AI on team 1 hears the same player, because 1 and 255 are different, while its sight still treats the player as neutral.

The fixes:

- Implement `IGenericTeamAgentInterface` on the player pawn in C++ and give the AI and the player different team IDs. The team must be on the pawn: `FGenericTeamId::GetTeamIdentifier` casts the actor itself, so a team set on the player's controller is not used.
- For a prototype, tick **Detect Neutrals** on the sight config and **Detect Friendlies** on the hearing config.
- After changing a team at runtime, call **Request Stimuli Listener Update** on the perception component. `AAIController::SetGenericTeamId` does not tell the perception system, and sight keeps the queries it built with the old team.

## Stimuli source registration

Sight only tests targets that are registered as stimuli sources for sight. `UAISense_Sight` sets `bAutoRegisterAllPawnsAsSources` to true, so every pawn registers at the start of play and every new pawn registers in `BeginPlay`. The setting is `[/Script/AIModule.AISense_Sight]` in `DefaultGame.ini`.

An actor that is not a pawn needs an **AI Perception Stimuli Source** component. Its **Auto Register as Source** is off by default, and **Register as Source for Senses** must list sight. Registration is queued and runs at the start of the next perception tick, so a target created this frame is not tested until then.

Hearing, damage, touch and team do not use stimuli source registration. They process the events that are reported.

## The sight test

`UAISense_Sight` tests each AI and target pair in this order:

1. **Auto Success Range From Last Seen Location.** If it is set and the target is within that distance of where it was last seen, the target is visible and nothing else is tested. The default is -1 (off).
2. **Range.** The distance must be within Sight Radius, or Lose Sight Radius if the target was visible on the last test. It is measured from the eye pulled back by **Point Of View Backward Offset**, and it must be more than **Near Clipping Radius**.
3. **Cone.** The angle between the view direction and the direction to the target must be less than the half angle. The test is 3D and the view direction includes pitch, so a target above or below the AI's eye level can be outside the cone while it is straight ahead on the map.
4. **Can Be Seen From.** If the target implements `IAISightTargetInterface`, its `CanBeSeenFrom` decides. From UE 5.5 a component that implements the interface is used before the actor. On 5.4 only the actor is asked.
5. **Trace.** A line trace from the AI's eye to the target's actor location, which is the capsule centre for a character. It uses the **Default Sight Collision Channel** in **Project Settings > Engine > AI System**, which is Visibility by default, and it ignores the AI's own pawn. A hit on the target or on something the target owns counts as visible. A hit on anything else counts as blocked.

The eye is `GetActorEyesViewPoint`: the pawn's location plus **Base Eye Height** (64 cm by default), with the controller's control rotation.

Sight is time-sliced. By default it runs at most 6 traces per tick (`MaxTracesPerTick`) and spends at most 5 ms per tick (`MaxTimeSlicePerTick`), and it orders the queries by age and distance. With many AIs and targets, the result for one pair can be several frames old.

Sight reports changes only. A target that was never seen has no perception entry, and **On Target Perception Updated** never fires for it.

## Hearing

A noise is reported with **Report Noise Event** or an actor's **Make Noise**. Make Noise only runs on the server, and when AI Perception hearing is in use it does not need a Pawn Noise Emitter component.

An AI hears a noise when the distance from its eye is within Hearing Range multiplied by the noise's **Loudness**, within **Max Range** multiplied by Loudness if Max Range is set, and the team filter passes. There is no line of sight test. A noise without an **Instigator** is processed, but its stimulus has no source actor and the perception component drops it.

## Events and stimulus age

**On Target Perception Updated** fires per actor and sense when the stimulus changes. **On Perception Updated** fires once with the list of updated actors. With **Max Age** 0 a stimulus never expires, so after one noise the target stays perceived by hearing. A target whose stimuli have all expired is forgotten only when **Forget Stale Actors** is on, in **Project Settings > Engine > AI System**. Engine comments call it a perception system setting, but it is on `UAISystem`. From UE 5.6, **On Target Perception Forgotten** also fires for `ForgetActor` and `ForgetAll`.

## What the engine's debug tools show

| Tool | Shows | Does not show |
|---|---|---|
| [Gameplay Debugger](https://dev.epicgames.com/documentation/en-us/unreal-engine/using-the-gameplay-debugger-in-unreal-engine), Perception category (apostrophe key) | Each sensed stimulus with its strength and age, the sense ranges and the sight angle | Targets that were never sensed, pairs removed by the affiliation filter, unregistered targets, or a reason |
| Gameplay Debugger, PerceptionSystem category | Listener count, sight targets and queries | Anything per pair |
| [Visual Logger](https://dev.epicgames.com/documentation/en-us/unreal-engine/visual-logger-in-unreal-engine) | A few perception system log lines | Sight traces: sight's visual logging is compiled out (`DO_SIGHT_VLOGGING` is 0) |
| `LogAIPerception` | Warnings | Messages below Warning, which is the default verbosity |

The sight angle in the Gameplay Debugger is drawn as a flat wedge, while the test is a 3D cone, so a target can be inside the drawing and outside the cone. The sight range cylinders are drawn at the eye without the backward offset. On 5.5 and later, the message that a perception component is not on an AI controller is logged at Log level, which `LogAIPerception` hides by default. On 5.4 it is a warning. Epic's [AI Debugging page](https://dev.epicgames.com/documentation/en-us/unreal-engine/ai-debugging-in-unreal-engine) covers the Gameplay Debugger categories for AI.

## How AI Perception Debugger explains a target

Open **Tools > AI Perception Debugger**. On **Point Check**, pick an AI (its pawn or its AI controller) and a target, and choose one sense or all of them. The plugin lists every reason, worst first, with its evidence (distances, angles, radii, teams, the blocking actor and component, the events seen) and a fix. The viewport shows the AI's eye, the view cone, the ranges, the sight trace and where it was blocked. In the editor it estimates from the AI's class defaults. While playing it reads the perception system.

![Point Check: every reason for one AI and target, with the numbers and the fix, drawn in the viewport](../../assets/plugins/ai-perception-debugger/01_pointcheck.webp)

The plugin can name 42 reasons. They cover the sight steps above, affiliation and teams, stimuli source registration, noises, the damage, touch, team and prediction events, the AI's own setup (no AI controller, no senses, a sense disabled, nothing bound to the perception events) and the world (no AI system, players-only mode).

![Team problems: the attitude, a target with no team, a team set only on the controller](../../assets/plugins/ai-perception-debugger/05_teams.webp)

The **Live (PIE)** page lists every AI with a perception component and how many actors it perceives. Select an AI to see its targets with the sense that perceives each one, or the main reason it does not. A log lists every sense gained, lost or expired. In multiplayer it reads the server's world.

![Live in Play In Editor: what each AI perceives, the main reason for the rest, and the gained and lost log](../../assets/plugins/ai-perception-debugger/02_live.webp)

**Project Check** checks every AI controller and pawn class with an AI Perception component, C++ and Blueprint. It reports missing or disabled senses, impossible ranges, a Lose Sight Radius smaller than the Sight Radius, the component on the pawn, sight or hearing settings that drop the default player pawn because of teams, and Blueprints that bind no perception event.

![Project Check: missing senses, impossible ranges, teams that drop the player and unbound events](../../assets/plugins/ai-perception-debugger/04_projectcheck.webp)

The plugin's benchmark had 50 AIs and 10 targets in Play In Editor on UE 5.4 and 5.8. One check of all six senses took 20 microseconds, a check of every pair took 10 ms, and the Live page refreshed in under 0.5 ms, 4 times a second. Nothing runs while the tab is closed.

## Usage

The console commands work in Play In Editor:

| Command | Does |
|---|---|
| `PerceptionDebugger.Explain` | Explains the AI under the crosshair (or the selected AI) and your pawn, on screen and in the Output Log, and opens the Live page |
| `PerceptionDebugger.Explain Guard` | Explains the first AI whose name contains "Guard" |
| `PerceptionDebugger.Explain <AI> <target>` | Explains an AI and a target by name |
| `PerceptionDebugger.Open` | Opens the tab |

In Blueprint, **Explain Perception** (in **AI > Perception Debugger**) returns the result for an AI and a target, and **Get Main Reason** and the two **To String** nodes turn it into text. These nodes also work in packaged games. In C++, add `PerceptionDebugger` to your module's dependencies:

```cpp
#include "PerceptionDiagnosis.h"
#include "Perception/AISense_Sight.h"

const FPerceptionDiagnosisResult Result =
	FPerceptionDiagnosis::Run(GuardController, PlayerPawn, UAISense_Sight::StaticClass());
if (!Result.bPerceived)
{
	UE_LOG(LogTemp, Warning, TEXT("%s"), *Result.ToString()); // one reason per line, worst first
	FPerceptionDiagnosis::Draw(GetWorld(), Result, 5.f);       // draws nothing in Shipping
}
```

## Limits

- Results in the editor are an estimate from class defaults and the level as placed. `CanBeSeenFrom`, runtime teams, noises, events and stimulus age need Play In Editor.
- Custom senses get generic checks only. A subclass of an engine sense is checked as that sense.
- It reads one AI Perception component per actor. Mass AI and other perception systems are not covered.
- In multiplayer it reads the server's world. Client perception is covered only with `bInstantiateAISystemOnClient`.
- The event history covers what the plugin saw since the world started, and there is no event capture in Shipping builds.
- It was built and tested on Windows. Mac and Linux are listed but not tested.
