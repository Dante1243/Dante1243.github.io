---
title: "Accurate server time in Unreal Engine, and why GetServerWorldTimeSeconds runs behind"
description: "On a client, Unreal's server time is behind by about half the ping. Adding ping/2 leaves 9 to 13 ms of error. How to get within about a millisecond."
date: 2026-12-03T12:55:00Z
tags: ["Multiplayer", "C++"]
plugin: precise-net-clock
---

Lag compensation, synced cooldowns and countdowns need a client to know the current time on the server. On a client, `GetServerWorldTimeSeconds` is behind by about half the round trip, and adding half the ping still left 9 to 13 ms of error in our measurements. The Precise Net Clock plugin estimates server time to within about a millisecond.

## Background

We needed lag compensation for our game. The server rewinds the world to the time the client fired, so the client and the server have to agree on that time. We had a basic server-synced clock of our own, and it was not accurate enough.

## How GetServerWorldTimeSeconds works

`AGameStateBase` handles server time. On the server, a timer copies `GetWorld()->GetTimeSeconds()` into a replicated property every 0.1 seconds (`ServerWorldTimeSecondsUpdateFrequency`). On a client, `OnRep_ReplicatedWorldTimeSecondsDouble` subtracts the client's world time from the received value and averages the difference over up to 250 updates. `GetServerWorldTimeSeconds()` adds that average to the client's world time.

This code has no correction for the time the value spent in transit. When the client receives a server time, the server's clock has already advanced by the one-way delay, plus the time the value waited for a frame on each side. On a client, `GetServerWorldTimeSeconds()` is behind the server by about half the round trip plus a frame.

## Adding half the ping

A common correction is to add half the ping. In our measurements this left an error of 9 to 13 ms. A ping measures a round trip. It does not show how the delay was split between the two directions, and each direction has jitter.

![One time request. The client sends, the server stamps its time, and the client receives the answer. The stamp was taken somewhere between sending and receiving, and the trip there can take longer than the trip back](../../assets/blog/precise-net-clock/01_ping-exchange.webp)

For scale, a character at the default `MaxWalkSpeed` of 600 cm/s moves 6 cm in 10 ms. At a 133 ms round trip, the engine's clock was 84 ms behind in our tests, which is 50 cm of movement at that speed.

## How Precise Net Clock estimates the offset

The client sends a ping. The server answers with its clock reading. The client records when the answer arrives.

A packet cannot arrive before it was sent. Each ping therefore gives two limits on the difference between the two clocks: the server's reading was taken after the ping left and before the answer arrived. The fastest pings give the tightest limits.

![Each ping limits the server clock from both sides. The clock is placed between the limits](../../assets/plugins/precise-net-clock/07_bounds.webp)

Precise Net Clock keeps the last five minutes of pings and fits a line between all of the limits. The slope of the line is the drift between the two machines' clocks, which run at slightly different rates. A slow or delayed ping gives a looser limit and does not move the estimate. Packet loss and jitter have little effect for the same reason.

Corrections are applied gradually, at most 5% faster or slower than real time. The clock does not jump and does not run backwards.

## Measured accuracy

The benchmark ran a dedicated server (30 Hz) and clients (60 fps) on one PC with network lag emulated in both directions. With both on one PC, the true server time was known and the error could be measured directly. Each link ran six times for three minutes on UE 5.8. The table shows the mean error, as the median over the runs.

| Link | Round trip | `GetServerWorldTimeSeconds` | With half the ping added | Precise Net Clock |
|---|---|---|---|---|
| LAN | 33 ms | 25 ms | 9.1 ms | 0.09 ms |
| 10 to 40 ms lag each way | 87 ms | 59 ms | 12 ms | 0.33 ms |
| 35 to 65 ms lag each way | 133 ms | 84 ms | 13 ms | 0.25 ms |
| 85 to 115 ms lag each way | 244 ms | 134 ms | 13 ms | 0.54 ms |
| 35 to 65 ms lag, 10% loss | 142 ms | 84 ms | 8.7 ms | 0.32 ms |
| 35 to 65 ms lag, client clock 200 ppm fast | 133 ms | 84 ms | 13 ms | 1.1 ms |

Runs on UE 5.4, with Iris replication and with a 60 Hz server gave similar results. The last row tests clock drift. 200 ppm is a large drift, and PC clocks are usually within about 100 ppm.

The charts below are one 120-second run of the 35 to 65 ms link, measured on every client frame.

![Error against the true server time over the first 60 seconds: GetServerWorldTimeSeconds about 84 ms behind, the half-ping correction about 12 ms behind, and Precise Net Clock within a fraction of a millisecond](../../assets/blog/precise-net-clock/02_error-over-time.webp)

![The error of each method over the whole run, with medians of -83.7 ms for GetServerWorldTimeSeconds, -12.2 ms with half the ping added, and +0.04 ms for Precise Net Clock](../../assets/blog/precise-net-clock/03_error-spread.webp)

The clock uses one 47-byte ping and one 60-byte answer twice a second, about 95 B/s up and 120 B/s down per client. A client is synced within about 2 seconds of joining (1.2 to 1.9 s in the benchmark).

![The first 10 seconds after a client connects. Precise Net Clock is on the server's time from its first sync at 1.7 seconds. The engine's value and the half-ping correction take about 4 seconds to settle at their usual errors](../../assets/blog/precise-net-clock/04_convergence.webp)

## Limits

If a connection is slower in one direction than the other, half of the difference looks the same as a clock offset. No clock based on pings can detect it. On typical connections the difference is small. The emulated links in the benchmark were slightly asymmetric, and the largest errors in single runs came from that.

The plugin reports a guaranteed worst-case error bound. It is about the size of the round trip. The typical error is the one in the table.

The plugin is a clock. Lag compensation has to be built on top of it. The server does not read or trust time stamps from clients for the clock, so a cheating client can change only its own clock. Your lag compensation should still limit how far back the server rewinds.

## Usage

The plugin needs no setup. The server adds the clock component to every player, and clients sync on their own. In Blueprint, replace **Get Server World Time Seconds** with **Get Precise Server Time**. Both follow the server's world time, including pause and time dilation. **Get Precise Server Real Time** returns the server's real-time clock, for logs and long timers that have to continue through a pause or a map change.

In C++, add `PreciseNetClock` to the module's dependencies:

```cpp
#include "PreciseNetClockSubsystem.h"

// Client: stamp the shot with server time, so the server knows which moment to rewind to.
if (UPreciseNetClockSubsystem* Clock = UPreciseNetClockSubsystem::Get(this))
{
	const double FireTime = Clock->GetServerTimeAtFrameStart(); // same value all frame
	ServerFire(Origin, Direction, FireTime);
}
```

`GetServerTimeAtFrameStart()` returns the server time at the start of the frame, the same instant `GetTimeSeconds()` refers to. Until the clock is synced, Get Precise Server Time returns the engine's value. **Wait For Precise Net Clock Sync** and the **On Clock Synced** event report when it is synced.

A countdown is a quick test. Replicate a `MatchStartTime` that the server sets to Get Precise Server Time plus 10, and show **Seconds Until Server Time** on every client. All clients reach zero at the same time, whatever their ping. With the engine's clock, each client reaches zero late by about half its ping. The [countdown example](/docs/precise-net-clock/example-a-countdown-that-ends-at-the-same-instant-everywhere/) has the steps. `PreciseNetClock.Debug` shows an overlay with the difference between the engine's clock and the plugin's clock on your connection. The [benchmark page](/docs/precise-net-clock/how-it-works-and-how-accurate-it-is/) has the full results, including UE 5.4.
