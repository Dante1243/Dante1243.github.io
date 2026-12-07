---
title: "Why an Unreal Engine replay file won't play, and repairing cut-off replays"
description: "The .replay file format of Unreal's local file streamer, why a replay is refused by another build or after a crash, and how to inspect and repair replay files in the editor."
date: 2026-12-07T12:02:00Z
tags: ["Multiplayer", "Debugging"]
plugin: replay-file-inspector
draft: true
---

Unreal's replay system saves recordings as `.replay` files. When a file does not play, the engine stops at the first problem and reports `Demo file is corrupt` or that the replay was not found. A replay recorded by a newer build, or cut off by a crash, fails in this way. The Replay File Inspector plugin opens a `.replay` file in the editor, shows what is in it, says whether it will play in the current build and repairs cut-off replays to a copy.

## How replays are recorded

The console commands `DEMOREC`, `DEMOPLAY` and `DEMOSTOP`, and `UReplaySubsystem::RecordReplay` and `PlayReplay` in code, record and play a replay. The default streamer is the local file streamer, `LocalFileNetworkReplayStreaming`, which writes `.replay` files to `Saved/Demos`. `DefaultFactoryName` in the `[NetworkReplayStreaming]` section of the engine config selects a different streamer. Epic's pages on [the replay system](https://dev.epicgames.com/documentation/en-us/unreal-engine/using-the-replay-system-in-unreal-engine) and on [DemoNetDriver and streamers](https://dev.epicgames.com/documentation/en-us/unreal-engine/demonetdriver-and-streamers-in-unreal-engine) cover the setup.

The file format is not documented. In `LocalFileNetworkReplayStreaming.cpp` and `ReplayTypes.h` it is:

| Part | Contents |
|---|---|
| File info | Magic number `0x1CA2E27F`, the file version (7 in UE 5.4 to 5.8), length in milliseconds, network version, changelist, a friendly name, a live flag, a timestamp, and the compressed and encrypted flags |
| Chunks, to the end of the file | A type (header, replay data, checkpoint or event), a size and the data |
| Demo header, inside the header chunk | Magic number `0x2CF5A13D`, the replay version (13 to 19), the custom versions, flags, the levels of the replay and game-specific data |

While the game records, the streamer appends a data chunk every 20 seconds (`localReplay.ChunkUploadDelayInSeconds`) and rewrites the file info with the new length. The demo net driver writes a checkpoint every 30 seconds (`demo.CheckpointUploadDelayInSeconds`). The live flag stays set until `StopStreaming` writes the final length and clears it.

## Why another build refuses a replay

The demo header stores the custom versions the replay was recorded with. One of them is the engine network version, which went up in every engine release from 5.4 to 5.8:

| Engine | Latest `EngineNetworkVersion` |
|---|---|
| 5.4 | 34 |
| 5.5 | 36 |
| 5.6 | 42 |
| 5.7 | 43 |
| 5.8 | 44 |

The engine reads replays with older versions and refuses replays with newer ones. Opening a 5.8 replay in 5.4 logs that `EngineNetworkVersion` is 44 where 34 is the maximum expected, followed by `Demo file is corrupt`.

The values of the current build come from `FNetworkVersion::GetReplayVersion` and the engine config. Replay File Inspector collects them like this. `OnProcessGameSpecificDemoHeader` is bound when the game checks its own header data:

```cpp
Env.EngineVersion = FEngineVersion::Current().ToString();
const FNetworkReplayVersion ReplayVersion = FNetworkVersion::GetReplayVersion();
Env.NetworkVersion = ReplayVersion.NetworkVersion;
Env.ReplayChangelist = ReplayVersion.Changelist;
if (GConfig)
{
	GConfig->GetString(TEXT("NetworkReplayStreaming"), TEXT("DefaultFactoryName"), Env.StreamerFactory, GEngineIni);
}
Env.bGameHandlesHeaderData = FNetworkReplayDelegates::OnProcessGameSpecificDemoHeader.IsBound();
```

![A UE 5.8 replay opened in UE 5.4: network version 44 against 34, so the engine refuses it](../../assets/plugins/replay-file-inspector/04_newer.webp)

Other checks can stop playback:

- **The map.** `UDemoNetDriver` checks the replay's map with `MakeSureMapNameIsValid`. A failed map load calls `UGameInstance::HandleDemoPlaybackFailure`, and the default implementation of that function is empty. Without an override in your game instance, nothing on screen says that playback failed.
- **Game code.** A game can refuse a replay through `FNetworkReplayDelegates::OnProcessGameSpecificDemoHeader`.
- **Compression and encryption.** The local file streamer's compression and encryption functions return false. Data written compressed by another streamer logs "Replay is marked compressed but streamer does not support it."

The network version and changelist in the file info do not block playback. They filter the in-game list of replays that `EnumerateStreams` returns.

## Cut-off replays

A crash or a killed process during recording leaves the live flag set and the length from the last flush. What happens next depends on where the file ends:

- **Inside a chunk.** `ReadReplayInfo` rejects the whole file with "Invalid chunk size". The demo net driver reports `ReplayNotFound`, and `EnumerateStreams` leaves the file out of the in-game list.
- **On a chunk boundary.** The file opens as a live replay. With `demo.JumpToEndOfLiveReplay` at its default of 1, playback of a live replay longer than 15 seconds jumps to near the end.

`ReadReplayInfo` also rejects the whole file for a custom version that is newer or missing, more than one header chunk, data chunks that overlap, a repeated checkpoint id, and a finished replay marked encrypted without a key.

## How Replay File Inspector reads a file

**Tools > Replay File Inspector** lists the replays in `Saved/Demos`. The **Packaged game replays** option lists the replays of a packaged Windows build of the project instead, and other files can be dropped on the tab.

![A replay with its header, timeline, checkpoints and 81 events, and whether it will play here](../../assets/plugins/replay-file-inspector/01_hero.webp)

The banner at the top states whether the replay will play in this build: "Will play here", "Should play here, but…" or "Won't play here", with the reason. It comes from checks of the file, its structure, its format, the demo header, the network versions, the map, and compression and encryption. Below it are a timeline with the data rate per chunk, the checkpoints and the events, and views of the events, chunks, header and problems, each problem with its byte offset.

The reader reads the chunk list and the headers and skips the replay data. A 2.21 GB test file with 90,731 chunks was read in 0.43 seconds, with 37 MB read from disk, and the panel showed it in 0.9 seconds. The reader was also run on 28,983 corrupted variations of the test replays.

From the timeline, a replay plays in Play In Editor from the start, from a checkpoint or from 2 seconds before an event. When playback fails, the tab shows the reason the engine gave within about 2 seconds.

## Repairing a cut-off replay

**Repair to a copy** writes `<name>_Repaired.replay`. The copy is cut at the last complete chunk, marked as finished and given the correct length. A duplicate header chunk and repeated checkpoint ids are cleared. The plugin reads the copy back and checks it. It does not write to the original file and does not overwrite an existing file.

![A cut-off replay repaired to a copy: cut at the last complete chunk and marked finished](../../assets/plugins/replay-file-inspector/03_repair.webp)

In the plugin's tests, copies of the test replays were cut at many points. 1,107 of the cuts were repaired, and 432 were refused as not repairable. One UE 5.8 replay cut at 100,000 bytes became a 91,360-byte, 6.0-second replay that played and seeked in Play In Editor. A cut copy of 1.55 GB was repaired in 1.95 seconds.

## Usage

Open **Tools > Replay File Inspector**. The console commands are `ReplayInspector.Open [path]`, `ReplayInspector.Play <path> [seconds]` and `ReplayInspector.Check <path>`. A report can be exported as JSON or CSV or copied as text.

The checks can also run from your own editor code. Add `ReplayInspector` to the module's dependencies:

```cpp
ReplayInspector::FReplayFile Replay;
if (ReplayInspector::ReadReplayFile(Path, Replay))
{
	const ReplayInspector::FCompatibilityReport Report =
		ReplayInspector::CheckCompatibility(Replay, ReplayInspector::GetCurrentEnvironment());
	UE_LOG(LogTemp, Display, TEXT("%s"), *Report.Summary());
}
```

## Limits

- The plugin reads `.replay` files from the local file streamer. The memory and HTTP streamers do not write files.
- It does not decode actor and property data.
- Data compressed or encrypted by a game's own streamer cannot be read. Everything around it is shown.
- Replays with a demo header version below 13 are reported as too old.
- Standalone playback starts from the beginning of the replay.
- A replay cut off around its first data chunk, in about the first 20 seconds, does not play after repair. The plugin warns about it.
- The plugin runs in the editor only.
