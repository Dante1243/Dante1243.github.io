---
title: "Reading Unreal Engine crash reports without a crash server"
description: "What Unreal writes when your game crashes, why only the exact build's PDB gives a real callstack, and how to read player crash reports in the editor."
date: 2026-12-03T12:58:00Z
tags: ["Debugging", "C++"]
plugin: crash-inspector
---

A player sends you a crash folder. Inside are a minidump, an XML file and maybe a log, and the part you actually need, the callstack, is a column of hex addresses. This post covers what Unreal writes when a game crashes, why the right PDB matters more than anything else, and how to get from that folder to a function, file and line without running a crash server.

## Why I wanted this

Every crash cost us time before we'd even looked at the bug. Collect the reports, work out which build each one came from, find the PDB for that build, load the dump into the IDE. Then you hit a symbol mismatch, Rider doesn't tell you, and you're lost.

We tried getting reports through a bug-reporting service. That fixes collection, but you're still the one organising a PDB for every build you've ever shipped. What I wanted was simpler: drop a crash folder into the editor and see the real callstack, checked against the build that crashed.

## What's in a crash folder

When an Unreal game crashes on Windows, it writes a folder named after the crash into `Saved/Crashes`. It holds three things:

- `CrashContext.runtime-xml`: the crash type, error message, engine and build version, the player's hardware, and two callstacks. `CallStack` is already symbolicated when the PDBs were sitting next to the executable, which is usually only true for editor crashes. `PCallStack` is the "portable" callstack: one line per frame, a module name and an offset. That's the one you'll actually have for a player's crash.
- `UEMinidump.dmp`: the minidump.
- The log, except in Shipping builds.

Where the folder ends up depends on the build:

| Build | Crash folders are in |
|---|---|
| Packaged Shipping | `%LOCALAPPDATA%\<YourProject>\Saved\Crashes` on the player's PC |
| Packaged Development / DebugGame | `<GameFolder>\<YourProject>\Saved\Crashes`, next to the game |
| Editor | `<YourProject>\Saved\Crashes` |

Two things surprised me here. First, you don't need the Crash Reporter in your packaged game to get these folders. In `WindowsPlatformCrashContext.cpp` the engine writes the XML, the minidump and the log first, and only then looks for `CrashReportClient.exe`. Turn **Include Crash Reporter** off in the packaging settings and the folder still gets written; the player just doesn't see a dialog.

If you do ship the Crash Reporter, check where it sends reports. `bSendUnattendedBugReports` defaults to true, and the engine only forces it off for licensee builds. A game packaged with the launcher engine doesn't count as one, so with `-unattended` (dedicated servers, automated runs) it can send reports without asking anyone.

Second, Shipping builds are quieter than you'd think. `NO_LOGGING` is on in Shipping unless you set `USE_LOGGING_IN_SHIPPING`, so there's no log in the folder at all. `check()` and `ensure()` are compiled out too, unless you set `USE_CHECKS_IN_SHIPPING`. A bug that asserts in Development can show up in Shipping as an access violation a few frames later, which is worth remembering when a Shipping callstack doesn't make sense.

## The PDB has to be from the exact build

A frame in that portable callstack is a module and an address. A PDB turns the address into a function, a file and a line, but only the PDB that was produced by the build that crashed. A PDB from another build, even one made a minute later from the same code, can map that address to the wrong function, and nothing about the output tells you it's wrong.

That's the trap. A confident, wrong callstack is worse than no callstack, because you go and fix the wrong code.

### How do you know it's the right PDB?

Every module in a minidump carries a CodeView record. For anything built with a modern Microsoft toolchain it starts with the signature `RSDS`, followed by a GUID, an "age" and the path of the PDB the linker wrote. The PDB stores the same GUID and age. If they match, the PDB belongs to that exact binary. If they don't, it doesn't, however similar the file names are.

This is the part of Crash Inspector that reads the record from the dump:

```cpp
if (Cv.Get<uint32>(0) != CiMinidumpLayout::CvSignatureRsds)
{
	return; // older NB10 records (pre-2002 toolchains) carry no GUID
}
FCiPdbId& Id = Module.PdbId;
Id.Data1 = Cv.Get<uint32>(4);
Id.Data2 = Cv.Get<uint16>(8);
Id.Data3 = Cv.Get<uint16>(10);
for (int32 Index = 0; Index < 8; ++Index)
{
	Id.Data4[Index] = Cv.Get<uint8>(12 + Index);
}
Id.Age = Cv.Get<uint32>(20);
```

A PDB is only used when its id matches. Every module in the callstack then says which case it's in: **verified** (the ids match), **best guess** (the crash had no minidump to check against, so the newest PDB with that name was used), **wrong PDB** (only other builds' PDBs were found, so the frames stay as module and address) or **none**.

![A crash with only other builds' PDBs available, before and after the right build's symbols are archived](../../assets/plugins/crash-inspector/03_symbols.webp)

When a module has no usable symbols, the crash view says why and what to do about it: archive the build that crashed, install the engine's editor symbols, or add another engine's or a plugin's binaries folder.

One thing to know if you use the launcher engine: engine frames in your packaged game get function names but no line numbers, because Epic's precompiled engine libraries don't carry line information. Your own code always gets file and line. A source-built engine gets lines everywhere.

## Keep every build's symbols

The real fix for "which PDB was that" is to never lose one. After you package, Crash Inspector copies the game's executable and PDB into a local symbol store. It uses the same `<store>/<name>.pdb/<id>/<name>.pdb` layout that Visual Studio and WinDbg read, so you can point those at it too. Each build gets a label from your project version and configuration, like `1.0.4 Shipping`, and that label shows on its crashes.

For builds made on a build server or another PC, **Archive Symbols** takes the packaged folder and finds the matching PDBs by the id recorded in each executable. Budget roughly one PDB per build, 100 to 400 MB each, and put the store on a big or shared drive if you release often.

## From hundreds of crashes to a list of bugs

Fifty crash reports are rarely fifty bugs. Crash Inspector treats two crashes as the same bug when their crash type and the top frames of your code match, whatever the build, configuration or engine version. On its test set, 64 crashes from two engine versions and two build configurations group into exactly 10 bugs, one per real bug.

Each bug gets a state (New, Investigating, Fixed or Ignored), notes, and the version the fix ships in. When a crash from that version or later comes in, the bug is flagged as regressed. The test inbox of 640 crash reports loads and symbolicates in under 10 seconds on a background thread, so the editor stays usable while it works.

![Crashes grouped into bugs, with states, notes and a fixed-in version](../../assets/plugins/crash-inspector/02_bugs.webp)

## A lone .dmp still gets a callstack

Sometimes all you get is the `.dmp`. With no crash context there's no portable callstack to read, so Crash Inspector walks the stack from the dump itself with its own x64 unwinder, for the crashing thread and every other thread. On the test set it matched the engine's own callstack on 1,424 of 1,424 frames. For an exact walk it needs the crashed build's executable, which the symbol store keeps by default.

## Crash files come from strangers

A crash folder comes off a player's PC, and you're opening it in your editor. It can be truncated, damaged or deliberately malformed. Crash Inspector reads the XML and the minidump with its own bounds-checked code, and is tested against more than 1,000 truncated and corrupted crash files, plus zips with harmful paths. A bad file gives you a message, not an editor crash. The player's dump never reaches Microsoft's debugging libraries; those only ever read your own PDBs.

Nothing leaves your machine. The only network option is Microsoft's public symbol server for Windows' own DLLs, and it's off by default.

## Using it

Open **Tools > Crash Reports > Crash Inspector**. Your project's own crashes are already listed. Drag in a crash folder, a zip or a `.dmp`, click a crash, and double-click any frame of your code to open that line in your IDE, whether that's Visual Studio, Rider or VS Code.

For a team, point the watched folder at a shared drive or a synced folder like Dropbox or OneDrive. New crashes show up by themselves, and bug states and notes are shared with everyone watching it. **Copy as Markdown** puts a crash or a bug on the clipboard for your bug tracker, with logins, machine ids and user names left out by default. The [quick start](/docs/crash-inspector/quick-start/) and the [symbols guide](/docs/crash-inspector/symbols-keep-every-build-readable/) cover the rest.

## Closing

Most of the pain with Unreal crash reports isn't reading a callstack. It's everything before it: finding the right symbols, trusting them, and sorting a pile of reports into actual bugs. Archive every build you ship, check PDB ids instead of file names, and group crashes by your own frames, and crash reports stop being a chore.

[Crash Inspector](/products/crash-inspector/) does all of that in the editor, and it's on [Fab](https://www.fab.com/listings/c4215b66-bb3d-4443-bf41-1be9e920a4a0).
