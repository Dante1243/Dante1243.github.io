---
title: "Per-actor network bandwidth in Unreal Engine, measured while the game runs"
description: "Which actor, property or RPC uses your bandwidth? What the engine's tools show, and how Live Replication Debugger shows it per actor while you play."
date: 2026-12-03T12:56:00Z
tags: ["Multiplayer", "Replication", "Debugging", "C++"]
plugin: replication-debugger
---

When a multiplayer game sends too much data, you need to know which actor sends it and which property or RPC is responsible. This post lists what the engine's tools show, describes how the Live Replication Debugger plugin shows bandwidth per actor during play, and explains a C++ technique it uses to read a private engine member.

## Background

Most of my bandwidth questions are small. I add a replicated property or a new actor class and want to know what it costs. [Unreal Insights](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-insights-in-unreal-engine) can answer that, but it is a lot of setup for a small check, and it is complicated to read. The Network Profiler has the same workflow: record first, then open the recording.

I wanted the numbers on screen above the actors while playing.

## Built-in tools

- `stat net` shows totals such as rates, packets and loss.
- [Networking Insights](https://dev.epicgames.com/documentation/en-us/unreal-engine/networking-insights-in-unreal-engine) shows packets, objects and properties. You start the game with `-NetTrace=1` and the `net` trace channel and open the trace in Unreal Insights. It works on a recording, so you find the moment during play and then find it again in the trace.
- The Network Profiler (`netprofile`) is the older tool. It also records to a file that you open afterwards.

All three are useful for a detailed investigation. None of them shows a per-actor number during play.

## In-world labels

Live Replication Debugger draws a label above each replicated actor. The label shows bytes per second sent (on the server) or received (on a client), updates per second, the number of connections the actor is relevant to, and its most expensive properties and RPCs. The label colour compares the actor to a budget per actor and per connection: green below half the budget, yellow from half, red above it. The default budget is 2048 bytes per second. You can change it in Project Settings or with `RepDbg.Budget`.

![Labels above replicated actors with bytes per second and the most expensive properties](../../assets/plugins/replication-debugger/01_hero.webp)

The server shows what it sends to each connection. A client shows what it receives. In PIE, each window shows its own world.

The dashboard (**Tools > Replication Debugger**) has a 60-second bandwidth graph, a sortable actor table, warnings, and a row per connection with saturation, lag and packet loss. When the dashboard is paused, clicking the graph shows all values as they were at that second.

![Bytes per second over 60 seconds for the five actors that sent the most in the demo scene: the inventory at about 10.4 kB/s, the scoreboard at about 2.4 kB/s with one spike to 6.6 kB/s from a multicast RPC, and three bots at about 650 B/s](../../assets/blog/replication-debugger/02_bandwidth-over-time.webp)

The chart above is the plugin's per-actor data from 60 seconds of the demo scene on UE 5.8.4, with a listen server and one client. The spike is one reliable multicast RPC that sends 1,000 integers.

## Property and RPC breakdown

With the breakdown turned on, each actor lists its replicated properties and RPCs in bytes per second and calls per second. Array elements are counted under their array property. Properties of replicated subobjects, such as inventory items, are counted under the actor that owns them.

![The breakdown of one actor, with a multicast RPC at 2.0 KB per second](../../assets/plugins/replication-debugger/03_breakdown.webp)

The line `(headers / unnamed)` holds traffic that the engine does not attach to a named field. That includes packet and bunch headers and the header in front of each replicated subobject. On the sending side it also includes queued unreliable multicast RPCs, which the engine names on the receiving side only. Their names are visible on a client.

![The demo scoreboard's bytes per second by property and RPC, as received by a client: MulticastKillFeed 2,017 B/s, headers and unnamed 91 B/s, MulticastRoundSummary 67 B/s, MulticastRoundEvent 11 B/s and Score 8 B/s](../../assets/blog/replication-debugger/03_actor-breakdown.webp)

## How it measures

The plugin needs no engine changes and no project changes. At runtime it replaces the actor channel class with a subclass that counts the data passing through. The data sent over the network is unchanged. With [Iris](https://dev.epicgames.com/documentation/en-us/unreal-engine/iris-replication-system-in-unreal-engine), on UE 5.6 and newer, it wraps Iris's replication stream in the same way. If a project already has its own actor channel class, the plugin leaves that class in place, shows a notice and reports connection totals only.

![Replicated properties and RPCs add up per actor, and actors plus packet overhead add up to each client connection's total. The plugin reads bytes at all three levels](../../assets/blog/replication-debugger/01_where-measured.webp)

Property and RPC names come from the engine's network trace instrumentation, which Networking Insights also uses. In `NetTraceConfig.h`, `UE_NET_TRACE_ENABLED` is 1 when the build is not Shipping and tracing is compiled in. The plugin's module is excluded from Shipping builds.

## Reading a private engine member

The engine collects trace events in `FNetTraceCollector`, declared in `Net/Core/Trace/Private/NetTraceInternal.h`. Its event count is a private member, and `FNetTrace` is its only friend. A plugin for the launcher engine cannot edit that header.

The plugin reads the member with explicit template instantiation:

```cpp
// FNetTraceCollector keeps its event count private. This is the standard explicit-instantiation trick to read a
// private member without editing engine headers: explicit template instantiation may name private members.
// If the member is renamed or changes type, this fails to compile (it never reads the wrong memory silently).
template <typename Tag, typename Tag::Type Member>
struct TPrivateAccess
{
	friend typename Tag::Type GetPrivate(Tag) { return Member; }
};

struct FCollectorEventCountTag
{
	using Type = uint32 FNetTraceCollector::*;
	friend Type GetPrivate(FCollectorEventCountTag);
};
template struct TPrivateAccess<FCollectorEventCountTag, &FNetTraceCollector::EventCount>;
```

The C++ standard does not apply access checks to names used in an explicit template instantiation. The last line can therefore take the address of the private member `&FNetTraceCollector::EventCount` and pass it as a template argument. The instantiated template defines the friend function `GetPrivate`, which returns that member pointer. Code that can see the tag type can call `GetPrivate` and read the value through the pointer.

If Epic renames `EventCount` or changes its type, this code stops compiling. It cannot read the wrong memory. The plugin also checks the trace event layout with `static_assert` and compiles this path only for engine versions with a known layout.

This is a workaround for a missing public API. It belongs in one place in the code, so that an engine change breaks one file.

## Cost

The dashboard shows the debugger's own cost. Measured on UE 5.8:

| Part | Cost |
|---|---|
| Capture, with the breakdown on | about 0.2 ms per second |
| Labels | 15 to 20 microseconds per label per frame |
| Dashboard, while open | about 3 ms per second |

The table is the time spent in the plugin's own code. I also measured the whole server frame on UE 5.8.4, with a listen server, 2 clients and 100 to 1,000 bots that move every frame. With capture on, the frame time was the same as with the plugin off, within the run-to-run variation. With the breakdown on, the frame took 0.13 to 0.28 ms longer. The breakdown turns on the engine's network trace collection, which then runs inside the engine's replication code, and that time is included.

![Server game thread time per frame with the debugger off, on, and on with the breakdown: 1.63, 1.59 and 1.76 ms at 100 actors, 3.48, 3.48 and 3.76 ms at 500, and 5.21, 5.17 and 5.36 ms at 1,000](../../assets/blog/replication-debugger/04_overhead.webp)

In Development and Test builds the module loads and shows nothing until you open the dashboard or turn on labels.

## Usage

1. In the Play options, set **Number of Players** to 2 and **Net Mode** to **Play As Listen Server**.
2. Press Play and open **Tools > Replication Debugger**.
3. Tick **Labels in viewport** and **Property / RPC breakdown**.

In a `-game` run or a Development build, open the console and type `RepDbg.Dashboard`. Per-actor data works with the default replication system and with Replication Graph on UE 5.4 to 5.8, and with Iris on UE 5.6 and newer. With Iris on 5.4 and 5.5, the dashboard shows connection totals and a note with the reason. See the [quick start](/docs/replication-debugger/quick-start/) and [what it can and cannot measure](/docs/replication-debugger/what-it-can-and-cannot-measure/).
