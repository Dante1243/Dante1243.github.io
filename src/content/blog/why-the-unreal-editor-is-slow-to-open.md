---
title: "Why the Unreal Editor is slow to open, measured per plugin"
description: "The editor log gives one startup total. Where Unreal Editor startup time goes, what the log and a trace leave out, and how to measure it per plugin, module and asset."
date: 2026-12-07T12:00:00Z
tags: ["Editor", "Performance"]
plugin: editor-startup-doctor
draft: true
---

Opening the Unreal Editor loads the modules of every enabled plugin, starts the Derived Data Cache, compiles shaders, loads the startup map and runs Python startup scripts. The log reports one total, `Total Editor Startup Time`, and does not say which plugin or step used the time. The Editor Startup Doctor plugin measures a startup in a second editor and breaks the time down by plugin, module and asset.

## Background

Our editor took minutes to open, and we could not tell which plugin or step caused it. The log has a total and a trace has the detail, but neither one gives the time per plugin.

## What happens during editor startup

The engine loads modules in phases. Each module in a `.uplugin` or `.uproject` has a `LoadingPhase`, one of the values of `ELoadingPhase` in `ModuleDescriptor.h`. Most project and plugin modules load in the PreDefault, Default and PostDefault phases in `FEngineLoop::LoadStartupModules`. Modules set to PostEngineInit load later, in `FEngineLoop::Init`. Loading a module loads its DLL and then calls its `StartupModule()`. Any work in `StartupModule()`, such as loading assets or waiting for a service, adds its time to startup.

The rest of startup includes:

- The [Derived Data Cache](https://dev.epicgames.com/documentation/en-us/unreal-engine/using-derived-data-cache-in-unreal-engine). When the local cache is [Zen](https://dev.epicgames.com/documentation/en-us/unreal-engine/zen-storage-server-for-unreal-engine), the editor starts a local Zen server.
- Shaders that the startup content needs.
- The startup map, set by **Editor Startup Map** in Project Settings and **Load Level at Startup** in Editor Preferences.
- Python: `init_unreal.py` and the **Startup Scripts** setting of the [Python plugin](https://dev.epicgames.com/documentation/en-us/unreal-engine/scripting-the-unreal-editor-using-python).
- The [Asset Registry](https://dev.epicgames.com/documentation/en-us/unreal-engine/asset-registry-in-unreal-engine) scan, which runs on a background thread and continues after the editor window opens.

When the editor is initialized, `FUnrealEdMisc::OnInit` logs the total startup time, adds an `Editor Startup` bookmark to the trace and broadcasts `FEditorDelegates::OnEditorInitialized`.

## What the log shows

The log has a few summary lines:

| Log line | Measures | Versions |
|---|---|---|
| `LogLoad: (Engine Initialization) Total time:` | Engine initialization | 5.4 to 5.8 |
| `LogUnrealEdMisc: Total Editor Startup Time, took` | Startup until the editor is initialized | 5.4 to 5.8 |
| `LogZenServiceInstance: Local ZenServer AutoLaunch initialization completed in` | Starting the local Zen server | 5.5 to 5.8 |
| `LogShaderCompilers: Shaders Compiled:` | Shader compile summary | 5.4 to 5.8 |
| `AssetRegistryGather time` | The Asset Registry scan, with wall time from 5.5 | 5.4 to 5.8 |

Per-module lines depend on the engine version. `ModuleManager.cpp` does not log `InternalLoadLibrary` in 5.4, logs it at Verbose in 5.5 to 5.7 and at Log in 5.8. A module whose DLL was already loaded as a dependency of another module has no line. The first lines of the log have no timestamps. In one 5.8 log, 664 of 756 module loads had a timestamp.

The total also leaves out work done after the editor reports that it is initialized. When `Intermediate/TargetInfo.json` is missing or out of date, `FDesktopPlatformBase::GetTargetsForProject` runs UnrealBuildTool with `-Mode=QueryTargets` after the `Editor Startup` bookmark. In one measured run on UE 5.8 that query took 11.2 seconds. The log reported a startup of 56.9 seconds, and the editor drew its first frame at 69.2 seconds.

## Traces and restart loops

[Unreal Insights](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-insights-in-unreal-engine) has the detail. `ModuleManager.cpp` emits `LoadModule` and `StartupModule` trace scopes for every module, and the `loadtime` and `assetloadtime` channels record asset loads. Tracing has to start with the process, so the editor is launched with `-trace=` and the channels listed in the [Insights reference](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-insights-reference-in-unreal-engine-5). The result is a timeline of scopes. Adding up the modules of one plugin and the assets they load is done by hand.

The other common method is to turn plugins off one at a time and restart. Two starts of the same project on UE 5.4 showed the editor after 14.8 and 16.7 seconds, and were ready to work after 16.1 and 25.3 seconds. A one or two second change from turning off a plugin is inside that spread.

## Cold and warm starts

The first start after a reboot or a sync costs much more than the next one. Measured on the plugin's test project on UE 5.8:

| Start | Logged startup | First frame | Ready to work |
|---|---|---|---|
| Empty OS file cache | 56.9 s | 69.2 s | 71.7 s |
| Started again straight after | 13.5 s | 14.4 s | 16.6 s |

The largest differences between a cold and a warm start in these measurements were starting Zen (19.1 s cold, 4.8 s warm), loading DLLs (9.2 s and 0.2 s), hashing shader sources (6.5 s and 0.2 s) and loading culture data (2.8 s and 0.09 s).

With an empty Derived Data Cache, the same project was ready to work after 827 seconds. 694.6 seconds of that was one wait for shaders while the default materials loaded. The editor compiled 5,015 shaders on 8 shader workers.

## How Editor Startup Doctor measures

**Measure Startup** opens a second, hidden editor of the same project with tracing on, waits until it is ready to work, closes it and reads the trace. You keep working in your own editor during the measurement.

![The report of a measured startup, with the time of each plugin, module and step](../../assets/plugins/editor-startup-doctor/01_hero.webp)

The report has three times: engine ready, editor visible and ready to work. Below them is a breakdown whose rows add up to the startup:

- each plugin, with its modules and, for each module, the DLL load, `StartupModule()` and the assets it loaded
- the startup map, Python, shaders and asset compiles
- the Asset Registry, the Derived Data Cache and Zen, localization, the RHI and the editor window

In the plugin's tests, 98.5 to 99.3% of the startup time was inside traced scopes. The rest is listed as untraced. The `Editor Startup` bookmark matched the logged total within 0.02 seconds. The traces were 5 to 32 MB and took 0.4 to 1.9 seconds to read.

![A demo plugin that loads 177 engine assets in StartupModule(), with each asset and its load time](../../assets/plugins/editor-startup-doctor/03_breakdown.webp)

A measurement can also run with an empty cache, using a separate Zen cache so the project's own cache is not touched, or take the median of up to 5 runs.

**Read Last Startup** reads the log of the editor you have open and needs no second editor. Its per-module estimates need the module lines that 5.8 logs by default. On 5.8 its top 12 modules matched the trace within 1 ms. On 5.4 it shows the totals only.

## Culprits and fixes

The report lists the slowest items as cards, ranked by time. A card is marked Major when the item takes 2 seconds or more, or a tenth of the startup. Each card states the fix and links to the Epic documentation for it.

![Ranked culprits with their fixes: a slow plugin, Python startup scripts, asset loads, shader compiles, the Asset Registry and the DDC](../../assets/plugins/editor-startup-doctor/02_culprits.webp)

For a plugin, **Turn it off** checks which enabled plugins depend on it, backs up the `.uproject`, turns the plugin off and offers **Restart now** and **Undo**. That is the only change the plugin makes to a project. The other fixes are instructions.

Turning a plugin off is a change to the `.uproject`, made through `IProjectManager`. The engine's Plugins window uses the same `SetPluginEnabled` call:

```cpp
FText FailReason;
if (!IProjectManager::Get().SetPluginEnabled(PluginName, /*bEnabled*/ false, FailReason)
	|| !IProjectManager::Get().SaveCurrentProjectToDisk(FailReason))
{
	OutError = FText::Format(LOCTEXT("OffFailed", "Couldn't save the project file: {0} (If it's under source control, check it out first.)"), FailReason);
	return false;
}
return true;
```

The plugin's demo project has made-up plugins with slow startups. One of them, Telemetry Kit, waits 2.4 seconds in `StartupModule()`. Two warm measurements on UE 5.8.4, before and after turning it off:

| | Before | After |
|---|---|---|
| Engine ready | 14.53 s | 12.89 s |
| Editor visible | 15.35 s | 13.77 s |
| Ready to work | 18.53 s | 16.97 s |

The other rows changed by up to 0.22 seconds between the two runs.

![The Compare view of the two runs: the editor opened 1.59 s sooner after Telemetry Kit was turned off](../../assets/plugins/editor-startup-doctor/06_compare.webp)

## Usage

Open **Tools > Editor Startup Doctor** and click **Measure Startup**. The arrow next to it has the empty-cache option and the number of runs. **History** keeps earlier runs for the project, and **Compare** shows two of them side by side. Reports are saved in `Saved/EditorStartupDoctor` and can be exported as Markdown or CSV.

Settings are in **Editor Preferences > Plugins > Editor Startup Doctor**: the timeout (60 minutes by default), runs per measurement, runs to keep and the notification when a measurement is done. The console commands are `EditorStartupDoctor.Measure` (with `-cold` for an empty cache), `EditorStartupDoctor.LastStartup`, `EditorStartupDoctor.History` and `EditorStartupDoctor.Cancel`.

## Limits

- A measurement is a warm start: the operating system's file cache is filled and Zen is already running. After a real cold start, **Read Last Startup** shows the cold costs.
- The machine needs memory for two editors, and a C++ project needs its editor binaries built.
- An empty-cache measurement of a large project takes many minutes. One test took 13.8 minutes.
- The plugin measures opening the editor. It does not measure the time to start Play In Editor or to cook.
