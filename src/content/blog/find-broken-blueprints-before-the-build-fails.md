---
title: "Finding broken Blueprints before the build fails"
description: "The editor compiles a Blueprint only when it loads it, so errors stay hidden. How to compile every Blueprint in a separate process and list the errors."
date: 2026-12-03T12:51:00Z
tags: ["Blueprints", "Editor", "Debugging"]
plugin: blueprint-status-scanner
---

The editor compiles a Blueprint when it loads it. A Blueprint that was broken by a change somewhere else shows no error until it is opened, cooked or used at runtime. The engine has a commandlet that compiles every Blueprint. The Blueprint Status Scanner plugin runs it in a separate process and lists the results.

## Background

After an engine upgrade or a large refactor, some of our Blueprints were broken. We found them one at a time when someone opened them. We also had packaged builds fail because of one broken Blueprint among hundreds. Before this plugin, we found broken Blueprints when the build failed.

## When the editor compiles a Blueprint

The editor compiles a Blueprint when something loads it: you open it, a level that uses it is loaded, or the cook reaches it. Until then the Blueprint is a file on disk and its status is unknown.

Common causes of a broken Blueprint are changes to other files:

- A C++ function or property that the Blueprint uses was renamed or removed.
- A parent class or a referenced asset was deleted or moved.
- An engine upgrade changed or deprecated a node.

These changes do not modify the Blueprint asset, so the Content Browser shows nothing.

## The CompileAllBlueprints commandlet

The engine has a commandlet that loads and compiles every Blueprint in a project:

```text
UnrealEditor-Cmd.exe MyProject.uproject -run=CompileAllBlueprints -unattended -nullrhi
```

In UE 5.4 to 5.8, `UCompileAllBlueprintsCommandlet` returns the number of fatal compile issues plus the number of failed loads as its exit code. A build machine can run it and fail the build on a non-zero result. On macOS and Linux, use the `UnrealEditor` executable with the same arguments.

The commandlet writes its results to the log. To see a Blueprint's errors again, you search the log or open the Blueprint.

## Running the scan in a separate process

Blueprint Status Scanner starts that commandlet in a second editor process and reads its output. The panel lists each Blueprint that has errors or warnings, with its folder and the compiler's messages. Load warnings for a Blueprint, such as a missing parent class or a missing asset, are shown in grey under it.

![The results of a scan of 45 Blueprints: 2 with errors and 2 with warnings, with the compiler messages](../../assets/plugins/blueprint-status-scanner/01_results.webp)

Some broken Blueprints crash the Blueprint compiler. In the scan, that crash ends the second process and the editor you are working in keeps running. The scanner marks the Blueprint as **Crashed the engine**, starts a new process for the remaining Blueprints and continues. By default it restarts up to 10 times per scan, and it stops if the same Blueprint crashes twice. Opening a Blueprint marked this way can crash the editor too, so the scanner asks first.

The scan reads Blueprints as they are saved on disk, and it offers to save modified assets before it starts. Your editor does not load or compile the scanned Blueprints. On Windows and Linux the second process runs at low priority.

On the plugin's test project, 45 Blueprints took 8 seconds, and 331 Blueprints including engine content took 1 minute 40 seconds. The second editor process needs a few seconds to start.

## Working with the results

Results are added to the list during the scan, with a progress bar, the time left and a Cancel button. Double-clicking a Blueprint opens it. The right-click menu shows it in the Content Browser, copies its path and messages, or rescans the selected Blueprints after you have fixed and saved them. Filters show or hide errors, warnings, passed and not scanned. The search box matches names, folders and message text.

The scope can include project content, project plugins and engine content, and it can skip folders such as `/Game/Developers`. The results can be copied as plain text or saved as CSV. The results of the last scan are kept between editor sessions.

## Usage

Open **Tools > Blueprint Status Scanner**, or type `BlueprintStatusScanner` in the console, and click **Scan**. Useful times to run it are after an engine upgrade, after a large C++ refactor and before a release build. On a build machine, run the commandlet directly, as shown above. The [command line and CI page](/docs/blueprint-status-scanner/command-line-and-ci/) has the details.
