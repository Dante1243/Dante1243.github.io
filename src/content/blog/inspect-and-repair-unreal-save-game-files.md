---
title: "The Unreal Engine save file format, and how to repair a broken save"
description: "How UGameplayStatics writes a .sav file, which class changes make old saves lose values without an error, and how to inspect and repair saves in the editor."
date: 2026-12-03T12:53:00Z
tags: ["Debugging", "Editor"]
plugin: save-game-inspector
---

A `.sav` file written by `UGameplayStatics` is a header followed by a list of tagged properties. Some changes to the save class make old saves lose values without an error. The Save Game Inspector & Repair plugin shows the contents of a save in the editor and repairs it.

## Background

A tester's save stopped loading, and we had no way to see what was in the file. We debugged saves with temporary print code: load the save, print values to the log, remove the code afterwards. We wrote that code again for every save problem.

## Contents of a .sav file

[`UGameplayStatics::SaveGameToSlot`](https://dev.epicgames.com/documentation/en-us/unreal-engine/saving-and-loading-your-game-in-unreal-engine) writes the bytes produced by `SaveGameToMemory`. They start with a header, `FSaveGameHeader`:

- A file tag. `GameplayStatics.cpp` defines `UE_SAVEGAME_FILE_TYPE_TAG = 0x53415647` with the comment "SAVG". It is written as a little-endian `int32`, so the first four bytes of the file are `GVAS`.
- The save format version, the engine and package versions, and the custom versions.
- The class name of the save game object, which the engine uses to create the object on load.

The save object follows the header. It is serialized through `FObjectAndNameAsStringProxyArchive`. Each property is written with a tag that contains its name, type and size. A reader can go through the file tag by tag without the save class.

![The start of a test save written on UE 5.8.4, with each field labelled: the GVAS tag, the save, package and engine versions, the custom versions, the save class name, then two properties with their name, type, size, flags and value](../../assets/blog/save-game-inspector/01_sav-layout.webp)

Saving is delta serialization against the class defaults. A value identical to its default is not written. A save from a new game contains few properties, and a property the player never changed is not in the file.

![Six properties of a test save class and the save file. The five that differ from their defaults are written, and the one still at its default value is not](../../assets/blog/save-game-inspector/02_defaults.webp)

## Changes that break old saves

A save is a list of named, typed values. Changing a name or a type in the class breaks the match with old saves, and the engine does not report an error for it.

| Change to the class | Effect on an old save |
|---|---|
| Property removed or renamed in C++ | The loader skips the tag and the value is lost. A property redirect keeps a renamed value. |
| Blueprint variable renamed | The value is kept. The tag has a property GUID, and the loader resolves it to the current name (`FindPropertyNameFromGuid` in `Class.cpp`). |
| Type changed | The loader tries to convert the value. If it cannot, the property loads its default. |
| Default changed | Values equal to the old default were not written, so those saves load the new default. |

![An old save loaded into a changed class. A removed property and a C++ rename without a redirect lose their values, a renamed Blueprint variable is kept by its GUID, an int changed to float is converted, and a string changed to int loads its default](../../assets/blog/save-game-inspector/03_class-changes.webp)

A save written by a newer engine version than the one loading it uses versions the older build does not know.

A save that loads with lost values looks the same to the game as a save that loads correctly.

## Detecting the file format

Some games compress their saves, put their own header in front of them or encrypt them. Save Game Inspector identifies the format before it reads the file:

```cpp
if (MatchesAt(0, "GVAS"))
{
	Save.Kind = ESgiFileKind::Gvas;            // a normal UGameplayStatics save
	return;
}
// A game may put its own header in front of a normal save.
for (int32 At = 1; At <= SearchEnd; ++At)
{
	if (MatchesAt(At, "GVAS")) { Save.Kind = ESgiFileKind::GvasWrapped; Save.GvasOffset = At; return; }
}
if (B[0] == 0x1F && B[1] == 0x8B)                                        { Save.Kind = ESgiFileKind::Gzip; return; }
if ((B[0] & 0x0F) == 8 && ((B[0] << 8) | B[1]) % 31 == 0)               { Save.Kind = ESgiFileKind::Zlib; return; }
if (B[0] == 0xC1 && B[1] == 0x83 && B[2] == 0x2A && B[3] == 0x9E)       { Save.Kind = ESgiFileKind::UECompressed; return; }
```

1. `GVAS` at offset 0 is a normal save.
2. `GVAS` at a later offset means the game wrote its own bytes first. The inspector reads the save that follows and keeps the game's bytes when it writes the file back.
3. `1F 8B` is the gzip signature.
4. A zlib stream starts with two bytes. The low four bits of the first are 8 (deflate), and the two bytes read as a 16-bit number are divisible by 31.
5. `C1 83 2A 9E` is the engine's `PACKAGE_FILE_TAG` (`0x9E2A83C1`) in little-endian order. Unreal's compressed archives start with it.

Other files get a specific message. A text file is reported as a custom format, and unrecognised bytes are reported as not a save, or as encrypted.

## The inspector

Save Game Inspector & Repair shows the save as a tree of properties: numbers, strings, names, texts, enums, structs, arrays, sets, maps, and object and soft references. Each row shows the type and the value's offset and size in the file. Properties left out of the file because they equal their default are listed in grey with the value the game will load. Values can be edited, array, set and map elements can be added or removed, and every change can be undone.

The plugin reads files with its own bounds-checked reader. A wrong size field, a truncated file or invalid data in an array is reported with the property and the byte offset. Reading continues after the damaged part and recovers the values that follow it.

![A save compared with the current save class. Two properties are no longer in the class and one changed type](../../assets/plugins/save-game-inspector/04_classcheck.webp)

The class check compares a save with the current save class. It lists removed and renamed properties, changed types, unknown enum values and missing assets. For each one it states what the engine does on load and which values would be lost. Blueprint renames are matched by property GUID, as in the engine.

Repair has a **Fix Everything Safe** action and single actions: drop damaged values, convert a type, rename a property, or point the save at a renamed class. **Test Load in Engine** loads the edited save through `UGameplayStatics::LoadGameFromMemory` and shows what the engine reported. Before the plugin writes a file, it keeps the previous one next to it as `<Slot>.<date>.sav.bak`.

## Usage

Open **Tools > Save Games > Save Game Inspector**. It lists the saves in `Saved/SaveGames`, which is where Play In Editor writes them. Select one, or drop a `.sav` file on the tab. **Packaged game saves** lists the saves of a packaged Windows build of the project from `%LOCALAPPDATA%\<Project>\Saved\SaveGames`.

The **Save Game Diff** tab compares two saves down to single struct fields. During Play In Editor, **Live Saves** opens a snapshot of a save object in memory and can apply edited values back to the running game.

Saves compressed with zlib, gzip or Unreal's compressed archives are decoded and written back in the same format. For an encrypted or custom format, implement the header-only `ISaveGameInspectorCodec` interface. The plugin reads saves written by UE 5.4 and newer. Saves from UE 5.3 and earlier use an older property format and are reported as not supported.
