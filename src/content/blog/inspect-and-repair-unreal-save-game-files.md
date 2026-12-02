---
title: "What's inside an Unreal Engine save file, and how to fix a broken one"
description: "How UGameplayStatics writes a .sav file, the changes that silently break old saves, and how to inspect, compare and repair saves in the editor."
date: 2026-12-03T12:53:00Z
tags: ["Debugging", "Editor"]
plugin: save-game-inspector
---

A player's save stops loading, or a new build quietly resets everyone's progress, and all you have is a `.sav` file you can't read. Here's what Unreal actually writes into a save, the changes that break old saves without an error, and how to look inside one, and fix it, in the editor.

## Why I wanted this

When a tester's save stopped loading, we had no way to see what was in the file. The only option was what everyone does: write some temporary print code, load the save, dump the values to the log, guess, delete the print code. Then do it again next time.

That's a terrible loop for something as important as players' progress. I wanted to open a save the way you'd open any asset: see every value, change one, and know whether the game will load it.

## What's in a .sav file

[`UGameplayStatics::SaveGameToSlot`](https://dev.epicgames.com/documentation/en-us/unreal-engine/saving-and-loading-your-game-in-unreal-engine) writes the bytes from `SaveGameToMemory`, and those start with a header, `FSaveGameHeader`:

- A file tag. In `GameplayStatics.cpp` it's `UE_SAVEGAME_FILE_TYPE_TAG = 0x53415647`, commented as "SAVG". It's written as a little-endian `int32`, so on disk the first four bytes read `GVAS`.
- The save format version, the engine and package versions, and the custom versions.
- The save game class name, so the engine knows what to create when loading.

After the header comes your save object, serialized through `FObjectAndNameAsStringProxyArchive`. Every property is written with a tag that holds its name, its type and its size, which is what makes a save readable without the class: you can walk it tag by tag.

One detail surprises people. Saving is delta serialization against the class defaults: when a value is identical to the default, the engine doesn't write it at all. A fresh save is mostly empty, and a value you never changed isn't in the file.

## The changes that break old saves

Because a save is a list of named, typed values, anything that changes a name or a type breaks the link to old saves. None of these give you an error.

- **Removing or renaming a property.** On load, a tag whose name the class no longer has is skipped. The value is just gone. Blueprint variables are the exception: their tags also carry a property GUID, and the loader resolves that GUID to the current name first (`FindPropertyNameFromGuid` in `Class.cpp`), so a Blueprint rename survives. A C++ rename needs a property redirect.
- **Changing a type.** The loader tries to convert the stored value. Some conversions work; others are dropped and the property loads its default.
- **Changing a default.** Since values equal to the old default were never written, every old save that didn't touch that property now loads the new default. That's usually what you want, until it isn't.
- **Loading in an older build.** A save written by a newer engine than the one loading it uses versions the older build doesn't know.

The worst part is that "the save loaded" and "the save loaded correctly" look the same from the outside. You find out when a player tells you their inventory is empty.

## Is this even a save file?

Real games don't always write plain saves. Some compress them, some put their own header with a version or checksum in front, some encrypt them. So before Save Game Inspector reads anything, it works out what the file actually is:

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

Line by line:

1. `GVAS` at the start is a normal save.
2. `GVAS` a little further in means the game wrote its own bytes first. The save inside is read, and the game's bytes are kept when writing back.
3. `1F 8B` is the gzip signature.
4. A zlib stream starts with two bytes where the low four bits of the first say "deflate" (8), and the two bytes together, as a 16-bit number, divide by 31. That's the check from the zlib spec.
5. `C1 83 2A 9E` is the engine's own `PACKAGE_FILE_TAG` (`0x9E2A83C1`, little-endian again). Unreal's compressed archives start with it, so that's a save the game compressed with the engine's own functions.

Anything else gets a specific message instead of a generic "failed to load". A text file is reported as "your game writes its own format", and garbage as "this isn't a save, or it's encrypted".

## Opening a save in the editor

Save Game Inspector & Repair shows the whole save as a tree: numbers, strings, names, texts, enums, structs, arrays, sets, maps, and object and soft references, with each value's type and its offset and size in the file. Properties that aren't in the file because they equal their default are listed too, greyed, with the value the game will load. You can edit any value, add or remove array, set and map elements, and undo everything.

It reads files with its own bounds-checked reader, so a damaged save can't crash the editor. A wrong size field, a cut-off file or garbage in an array is reported with the property and byte offset, and reading continues past the damage to recover everything after it.

![A save checked against the current save class: renamed and removed properties and the values players would lose](../../assets/plugins/save-game-inspector/04_classcheck.webp)

The class check is the part I'd show any team that ships updates. It compares a save with your current save class and lists removed and renamed properties, changed types, unknown enum values and missing assets, with what the engine will do on load and which values players would lose. Blueprint renames are matched by property GUID, the same way the engine does it.

Then there's repair: one click for **Fix Everything Safe**, or single actions to drop damaged values, convert types, rename properties or point the save at a renamed class. **Test Load in Engine** runs the result through `UGameplayStatics::LoadGameFromMemory`, the way your game loads it, before you send the file back to the player. And saving always keeps the previous file next to it as `<Slot>.<date>.sav.bak` first.

## Using it

Open **Tools > Save Games > Save Game Inspector**. It lists the saves in `Saved/SaveGames`, the ones Play In Editor writes. Click one, or drop any `.sav` file on the tab. Ticking **Packaged game saves** lists the saves of a packaged Windows build of the project instead, from `%LOCALAPPDATA%\<Project>\Saved\SaveGames`.

The **Save Game Diff** tab compares two saves down to single struct fields, which is the quickest way to see what a build changed. During Play In Editor, **Live Saves** opens a snapshot of a save object in memory, lets you edit it, and applies the values back to the running game.

Compressed saves (zlib, gzip and Unreal's compressed archives) are decoded and written back in the same format. If your game encrypts its saves, a small header-only interface, `ISaveGameInspectorCodec`, lets you plug in your own decoding. It reads saves written by UE 5.4 and newer; saves from 5.3 and earlier use an older property format and are reported as not supported.

## Closing

Save bugs are some of the worst a player can hit, because the damage is done before anyone notices. Knowing that a save is a list of tagged values, written as deltas against the class defaults, explains most of them. Being able to open the file explains the rest.

[Save Game Inspector & Repair](/products/save-game-inspector/) is on [Fab](https://www.fab.com/listings/caa28cf5-3790-44f8-8773-6999652e1598), and the [docs](/docs/save-game-inspector/) cover every repair action. If you've got a save it can't make sense of, send it to uedondev@gmail.com; odd save formats are exactly what I want to see.
