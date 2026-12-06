---
title: "Reading Unreal Engine crash reports without a crash server"
description: "What Unreal writes when a game crashes on Windows, why only the PDB from the same build gives a correct callstack, and how to read crash reports in the editor."
date: 2026-12-03T12:58:00Z
tags: ["Debugging", "C++"]
plugin: crash-inspector
---

When an Unreal game crashes on Windows, it writes a crash folder with a minidump, an XML file and usually a log. The callstack in a player's crash report is a list of module names and addresses. Only the PDB from the build that crashed turns those into correct function names and lines. The Crash Inspector plugin finds that PDB and reads crash reports in the editor.

## Background

Handling a crash report took us a long time before we could look at the bug. We had to collect the reports, find out which build each one came from, find the PDB for that build and load the dump in the IDE. When the PDB did not match the build, Rider did not report the mismatch, and we lost more time on a callstack that made no sense.

We also collected reports through a bug-reporting service. We still had to store and organise a PDB for every build ourselves.

## Contents of a crash folder

The game writes one folder per crash into `Saved/Crashes`. The folder contains:

- `CrashContext.runtime-xml`: the crash type, the error message, the engine and build version, the player's hardware and two callstacks. `CallStack` has function names when the PDBs were next to the executable, which is normally the case for editor crashes. `PCallStack` is the portable callstack: one line per frame with a module name and an offset. A player's crash report normally has only the portable one.
- `UEMinidump.dmp`: the minidump.
- The log, except in Shipping builds.

![The files in one crash folder from a packaged Development build: CrashContext.runtime-xml (27 KB), UEMinidump.dmp (583 KB), the game's log (61 KB) and CrashReportClient.ini (1 KB)](../../assets/blog/crash-inspector/01_crash-folder.webp)

The location depends on the build:

| Build | Crash folders are in |
|---|---|
| Packaged Shipping | `%LOCALAPPDATA%\<YourProject>\Saved\Crashes` on the player's PC |
| Packaged Development / DebugGame | `<GameFolder>\<YourProject>\Saved\Crashes`, next to the game |
| Editor | `<YourProject>\Saved\Crashes` |

The Crash Reporter is not needed for the folder. In `WindowsPlatformCrashContext.cpp` the engine writes the XML, the minidump and the log before it looks for `CrashReportClient.exe`. With **Include Crash Reporter** turned off in the packaging settings, the folder is still written and the player sees no crash dialog.

If you ship the Crash Reporter, check where it sends reports. `bSendUnattendedBugReports` defaults to true. The engine sets it to false for licensee builds, and a game packaged with the launcher engine is not treated as a licensee build. When such a game runs with `-unattended` (dedicated servers, automated runs), the Crash Reporter can send reports without showing a dialog.

Shipping builds write less. `NO_LOGGING` is defined in Shipping unless `USE_LOGGING_IN_SHIPPING` is set, so a Shipping crash folder has no log. `check()` and `ensure()` are compiled out unless `USE_CHECKS_IN_SHIPPING` is set. A bug that asserts in a Development build can appear in Shipping as an access violation later in the code.

## Matching the PDB to the build

A frame in the portable callstack is a module and an address. A PDB maps the address to a function, a file and a line. The result is correct only with the PDB produced by the build that crashed. A PDB from another build of the same code can map the address to a different function, and the output does not show that it is wrong.

![The same callstack from a test project crash, as module and offset on the left and as function, file and line after the build's PDB is loaded on the right](../../assets/blog/crash-inspector/04_before-after-stack.webp)

### The PDB id in the minidump

Each module in a minidump has a CodeView record. For binaries built with current Microsoft toolchains, the record starts with the signature `RSDS`, followed by a GUID, an age and the path of the PDB. The PDB contains the same GUID and age. A PDB belongs to a binary when both values match.

![The minidump records the PDB id of HostProject.exe. The PDB from another build has a different id and is rejected, and the PDB from the build that crashed has the same id and is used](../../assets/blog/crash-inspector/02_pdb-match.webp)

Crash Inspector reads the record from the minidump:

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

It uses a PDB only when the id matches. Each module in the callstack shows one of four states:

| State | Meaning |
|---|---|
| verified | The PDB id matches the minidump. |
| best guess | The crash has no minidump to check against. The newest PDB with that name was used. |
| wrong PDB | Only PDBs from other builds were found. The frames stay as module and address. |
| none | No PDB was found. |

![A crash shown with PDBs from other builds, and the same crash after the matching build's symbols were archived](../../assets/plugins/crash-inspector/03_symbols.webp)

For a module without symbols, the crash view gives the reason and the fix: archive the build that crashed, install the engine's editor symbols, or add the binaries folder of another engine version or a plugin.

With the launcher engine, engine frames in a packaged game have function names and no line numbers, because Epic's precompiled engine libraries have no line information. Game code has file and line. A source-built engine has line numbers for engine frames too.

## Archiving symbols for every build

After you package, Crash Inspector copies the game's executable and PDB into a local symbol store. The store uses the `<store>/<name>.pdb/<id>/<name>.pdb` layout, which Visual Studio and WinDbg also read. Each build gets a label made from the project version and the configuration, for example `1.0.4 Shipping`. The label is shown on that build's crashes.

![Five steps: package the build, archive its symbols, a player sends the crash, Crash Inspector matches the PDB id, and the callstack becomes readable](../../assets/blog/crash-inspector/03_symbol-flow.webp)

For a build made on a build server or another PC, **Archive Symbols** takes the packaged build folder and finds the PDBs by the id recorded in each executable. Each archived build takes about as much space as its PDB, 100 to 400 MB.

## Grouping crashes into bugs

Crash Inspector treats two crashes as the same bug when the crash type and the top frames of your code match. The build, the configuration and the engine version do not affect the grouping. The number of frames compared is a setting, with a default of 4. On the plugin's test set, 64 crashes from two engine versions and two build configurations group into 10 bugs, one for each bug in the test game.

![64 test crash reports grouped into 10 bugs: six bugs with 8 reports each, and four with 4 reports each that crash only Development builds](../../assets/blog/crash-inspector/05_grouping.webp)

Four of the bugs have no Shipping crashes, because Shipping compiles out `check()`, `checkf()`, `ensure()` and the array bounds check.

Each bug has a state (New, Investigating, Fixed or Ignored), notes and the version the fix ships in. A crash from that version or a later one marks the bug as regressed. Crashes are read on a background thread. The test inbox of 640 crash reports loads in under 10 seconds.

![Crashes grouped into bugs, with a state, notes and a fixed-in version for each](../../assets/plugins/crash-inspector/02_bugs.webp)

## Minidumps without a crash folder

A `.dmp` file without its crash folder has no portable callstack. Crash Inspector walks the stack from the dump with its own x64 unwinder, for the crashing thread and every other thread. On the test set, the result matched the engine's callstack on 1,424 of 1,424 frames. An exact walk needs the executable of the crashed build, which the symbol store keeps by default.

## Reading files from players

A crash folder comes from a player's PC and can be truncated or corrupted. Crash Inspector reads the XML and the minidump with its own bounds-checked code. It is tested against more than 1,000 truncated and corrupted crash files and against zips with harmful paths. A bad file produces an error message. The player's dump is not passed to Microsoft's debugging libraries, which read only your own PDBs.

Crash reports, symbols and notes stay on your machine. The one network option is Microsoft's public symbol server for Windows DLLs, and it is off by default.

## Usage

Open **Tools > Crash Reports > Crash Inspector**. The project's own crashes are listed. Drag a crash folder, a zip or a `.dmp` file onto the tab and select a crash. Double-clicking a frame of your code opens that line in the IDE set in the editor (Visual Studio, Rider or VS Code).

For a team, set the watched folder to a shared drive or a synced folder such as Dropbox or OneDrive. New crashes in that folder appear in everyone's list, and bug states and notes are stored there. **Copy as Markdown** copies a crash or a bug for a bug tracker. Logins, machine ids and user names are left out by default. The [quick start](/docs/crash-inspector/quick-start/) and the [symbols page](/docs/crash-inspector/symbols-keep-every-build-readable/) cover setup.
