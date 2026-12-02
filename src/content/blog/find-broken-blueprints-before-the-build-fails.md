---
title: "Finding broken Blueprints before the build does"
description: "Why broken Blueprints stay hidden until something compiles them, the engine commandlet that checks them all, and how to scan without risking your editor."
date: 2026-12-03T12:51:00Z
tags: ["Blueprints", "Editor", "Debugging"]
plugin: blueprint-status-scanner
---

A broken Blueprint doesn't announce itself. It sits in the Content Browser looking fine until someone opens it, the cook reaches it, or a player hits it. Here's why that happens, the engine's own tool for checking every Blueprint at once, and how to run that check while you keep working.

## Why I wanted this

The pattern was always the same for us. After an engine upgrade or a bigger refactor, Blueprints broke, and we only found out one at a time, by opening them. Or worse: a packaged build failed, and the cause was one broken Blueprint somewhere among hundreds.

Before this plugin, the honest answer to "are all our Blueprints OK?" was: we'll find out when the build fails.

## Why broken Blueprints hide

The editor only knows a Blueprint is broken once it compiles it, and it only compiles a Blueprint when something loads it: you open it, a level that uses it loads, or the cook gets to it. Until then, it's just an asset on disk.

That's a problem, because the things that break Blueprints usually happen somewhere else:

- A C++ function or property gets renamed or removed, and every Blueprint calling it now has an error.
- A parent class or a referenced asset is deleted or moved.
- An engine upgrade changes or deprecates nodes.

None of that touches the Blueprint files themselves. So the Content Browser looks exactly the same, and the errors wait for whoever opens those Blueprints next.

## The engine already has a tool for this

Unreal ships a commandlet that loads and compiles every Blueprint in a project:

```text
UnrealEditor-Cmd.exe MyProject.uproject -run=CompileAllBlueprints -unattended -nullrhi
```

`UCompileAllBlueprintsCommandlet` returns the number of fatal compile issues plus failed loads as its exit code, in every version from 5.4 to 5.8. That makes it a perfect build-machine check: anything other than zero fails the build. On macOS and Linux, use the `UnrealEditor` executable with the same arguments.

For day-to-day work it's less friendly. It's a terminal command, its results are lines in a long log, and you end up opening each broken Blueprint by hand to see the message again.

## Scanning without risking your editor

Blueprint Status Scanner runs that same commandlet, but in a separate background copy of the editor, and turns its output into one list: every Blueprint with errors or warnings, its folder, and the compiler's own messages. Load warnings that explain an error, like a missing parent class or a missing asset, are shown in grey under the Blueprint they belong to.

![Every broken Blueprint in one list: 45 Blueprints compiled in 8 seconds, 2 errors and 2 warnings](../../assets/plugins/blueprint-status-scanner/01_results.webp)

Running it in a separate process matters more than it sounds. Some broken Blueprints don't just fail to compile, they crash the compiler. If that happened in your editor, you'd lose your session. In the background copy, only that copy crashes: the scanner marks the Blueprint as **Crashed the engine**, starts a new background copy with the Blueprints that are left, and carries on. It restarts up to 10 times per scan by default, and stops if the same Blueprint crashes twice. Opening a Blueprint that crashed the engine may crash your editor too, so it asks you before it does.

Your editor never loads or compiles any of the scanned Blueprints. The scan reads them as saved on disk, which is also why it offers to save your modified assets first. It runs at low priority on Windows and Linux, so the editor stays responsive while it works.

For scale: on the test project, 45 Blueprints took 8 seconds, and 331 Blueprints including engine content took 1 minute 40 seconds. Most of a short scan is the background editor starting up.

## Fixing what it finds

Results show up as they're found, with a progress bar, time left and Cancel. Double-click a Blueprint to open it. Right-click to show it in the Content Browser, copy its path and messages, or **Rescan** just the ones you've fixed and saved. Filters split errors, warnings, passed and not scanned, and the search box matches names, folders and message text.

You choose the scope: project content, project plugins, engine content, and folders to skip, like `/Game/Developers`. When a scan finishes, you can copy a plain-text report for a bug ticket or save everything as CSV, and the last scan's results are still there next time you open the editor.

## Using it

Open **Tools > Blueprint Status Scanner** (or type `BlueprintStatusScanner` in the console) and click **Scan**. That's it. It's worth running after every engine upgrade, every big C++ refactor, and before every release build. On your build machine, run the commandlet above directly, so a broken Blueprint fails the build there instead of on someone's desk.

## Closing

Broken Blueprints aren't hard to fix once you know which ones they are. The hard part is that nothing tells you until something compiles them. Compile them all on purpose, ideally somewhere a crash doesn't cost you anything, and the build stops being where you find out.

[Blueprint Status Scanner](/products/blueprint-status-scanner/) is on [Fab](https://www.fab.com/listings/f9071603-40b5-4f08-8fda-139a95b54144), and the [docs](/docs/blueprint-status-scanner/) cover scope, crash recovery and the CI setup. If your team just upgraded the engine, send them this before they open the project.
