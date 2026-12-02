---
title: "Accurate server time in Unreal Engine, and why GetServerWorldTimeSeconds runs behind"
description: "Why a client's server time in Unreal is behind by about half the ping, why adding ping/2 still leaves 9 to 13 ms, and how to get it to within a millisecond."
date: 2026-12-03T12:55:00Z
tags: ["Multiplayer", "C++"]
plugin: precise-net-clock
---

Lag compensation, synced cooldowns, countdowns that end at the same moment for everyone: they all need a client to know what time it is on the server. This post looks at what `GetServerWorldTimeSeconds` actually does, why it runs behind, why the usual fix only half works, and how close you can really get.

## Why I needed it

We needed lag compensation, which means rewinding: the server has to look at the world as it was when the client fired. That only works if the client and the server agree on what time it was.

Before this we had a very basic server-synced clock of our own, and it wasn't accurate enough. Here's how far off the usual options actually are, and why.

## Why GetServerWorldTimeSeconds runs behind

`AGameStateBase` handles server time. On the server, a timer copies `GetWorld()->GetTimeSeconds()` into a replicated property every 0.1 seconds (`ServerWorldTimeSecondsUpdateFrequency`). On a client, `OnRep_ReplicatedWorldTimeSecondsDouble` subtracts its own world time from the value that arrived, averages that difference over up to 250 updates, and `GetServerWorldTimeSeconds()` adds it back on.

Nothing in that path accounts for how long the value took to get there. By the time a client reads "the server's time is 100.0", the server is already past it by the one-way trip, plus however long the value waited for a frame on either side. So on a client, `GetServerWorldTimeSeconds()` reads behind by about half the round trip plus a frame, and it's behind consistently, not just noisily.

That's not a bug as such. For a lot of games, being 30 ms behind doesn't matter. For rewinding hits, it matters a lot.

## Why adding half the ping isn't enough

The common fix is to add half the ping. It helps, but in our measurements it still left the clock 9 to 13 ms off. A ping is a single round trip, with jitter in both directions, and it can't tell you how much of the delay was on the way there and how much on the way back. Averaging helps, but the error doesn't go away.

To put a number on why that matters: a character at the default `MaxWalkSpeed` of 600 cm/s moves 6 cm in 10 ms. At a 130 ms round trip, where the engine's clock was 84 ms behind in our tests, the same character is 50 cm away from where a rewind based on that clock would look. That's the difference between a hit and a miss.

## How Precise Net Clock works

The idea is old and simple, and it comes from one fact: no packet can arrive before it was sent.

A client sends a small ping. The server answers with its clock reading. The client notes when the answer arrives. Whatever the delays were, that single exchange puts two hard limits on the difference between the two clocks: the server's reading can't be later than "now", and it can't be earlier than when the ping left. Every ping gives you a pair of limits, and the fastest pings give the tightest ones.

![Every ping sets limits on the server clock from both sides; the fastest ones box the true time in](../../assets/plugins/precise-net-clock/07_bounds.webp)

Precise Net Clock keeps the last five minutes of pings and fits the clock between all of those limits. The fit is a line, not a point, because two PCs' clocks also run at slightly different rates; the slope of the line is that drift. A slow or delayed ping can only loosen a limit, never pull the clock off, which is why packet loss and jitter barely move it.

On top of that, corrections are slewed in gradually, at most 5% faster or slower than real time, so the clock never jumps and never runs backwards. That matters as much as accuracy: gameplay code tends to break in strange ways when time goes backwards.

## How accurate it is

Measuring a clock needs the true answer, so the benchmark ran a dedicated server (30 Hz) and clients (60 fps) on one PC, with network lag emulated in both directions, so the real server time was known exactly. Each link ran six times for three minutes on UE 5.8. Mean error, median over runs:

| Link | Round trip | `GetServerWorldTimeSeconds` | + half the ping | Precise Net Clock |
|---|---|---|---|---|
| LAN | 33 ms | 25 ms | 9.1 ms | 0.09 ms |
| 10 to 40 ms lag each way | 87 ms | 59 ms | 12 ms | 0.33 ms |
| 35 to 65 ms lag each way | 133 ms | 84 ms | 13 ms | 0.25 ms |
| 85 to 115 ms lag each way | 244 ms | 134 ms | 13 ms | 0.54 ms |
| 35 to 65 ms lag, 10% loss | 142 ms | 84 ms | 8.7 ms | 0.32 ms |
| 35 to 65 ms lag, client clock 200 ppm fast | 133 ms | 84 ms | 13 ms | 1.1 ms |

UE 5.4 gave the same picture, and so did Iris replication and a 60 Hz server. The last row is the drift test: 200 ppm is an extreme clock difference, and real PCs are usually within about 100.

The cost is small: one 47-byte ping and one 60-byte answer, twice a second, which comes to about 95 B/s up and 120 B/s down per client. Clients sync within about 2 seconds of joining (1.2 to 1.9 s in the benchmark).

## The limits

There's one thing no ping-based clock can fix, and I'd rather say it up front. If a connection is slower in one direction than the other, half of that difference looks exactly like a clock offset, and there's no way to tell them apart from the client. On typical connections it's small. The benchmark includes it, because emulated links aren't perfectly symmetric either, and the largest single-run errors came from exactly that.

The plugin also reports a guaranteed worst-case error bound. It's about the round trip, which sounds large, but it's a guarantee, not the typical error.

Two more things worth being clear about. It's a clock, not lag compensation; you build lag compensation on top of it. And the server never reads or trusts time stamps from clients for the clock itself, so a cheating client can only change its own clock. Your lag compensation should still cap how far back the server is willing to rewind.

## Using it

There's no setup. With the plugin enabled, the server adds the clock to every player and clients sync on their own. In Blueprint, use **Get Precise Server Time** wherever you used **Get Server World Time Seconds**: it's the same clock, so it pauses and slows down with the server's world, just without the error. **Get Precise Server Real Time** is the server's real-time clock, for logs and long timers that must survive a pause or a map change.

In C++, add `PreciseNetClock` to your module's dependencies:

```cpp
#include "PreciseNetClockSubsystem.h"

// Client: stamp the shot with server time, so the server knows which moment to rewind to.
if (UPreciseNetClockSubsystem* Clock = UPreciseNetClockSubsystem::Get(this))
{
	const double FireTime = Clock->GetServerTimeAtFrameStart(); // same value all frame
	ServerFire(Origin, Direction, FireTime);
}
```

`GetServerTimeAtFrameStart()` matches the instant `GetTimeSeconds()` refers to, which is what you want for anything that happened this frame. Until the clock is synced, Get Precise Server Time returns the engine's value; **Wait For Precise Net Clock Sync** and the **On Clock Synced** event tell you when it's ready.

The simplest test is a countdown. Replicate a `MatchStartTime` set on the server to Get Precise Server Time + 10, and show **Seconds Until Server Time** on every client. Every client hits zero at the same instant, whatever its ping. With the engine's clock, each one ends late by about half its own ping. The [countdown example](/docs/precise-net-clock/example-a-countdown-that-ends-at-the-same-instant-everywhere/) walks through it, and `PreciseNetClock.Debug` shows a live overlay with how far the engine's clock is behind on your own connection.

## Closing

`GetServerWorldTimeSeconds` is fine for "roughly what time is it". For rewinding hits, timed abilities or anything players compare between screens, being 25 to 134 ms behind is too much, and adding half the ping only gets you to about 10.

[Precise Net Clock](/products/precise-net-clock/) is on [Fab](https://www.fab.com/listings/e712502b-ce8e-4bbc-b310-dbfe16cbe602), and the [docs](/docs/precise-net-clock/how-it-works-and-how-accurate-it-is/) have the full benchmark, including UE 5.4. If someone on your team is building lag compensation right now, send them this before they pick a clock.
