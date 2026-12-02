---
title: "Finding what uses your bandwidth in an Unreal multiplayer game"
description: "The engine tells you how much your game sends. It doesn't easily tell you which actor, property or RPC sends it, live, while you play. Here's how to see it."
date: 2026-12-03T12:56:00Z
tags: ["Multiplayer", "Replication", "Debugging", "C++"]
plugin: replication-debugger
---

When a multiplayer game sends too much data, the question is always the same: which actor, and which property? Below is what the engine gives you to answer that, why I wanted the answer live in the game instead of in a recording, and a C++ trick for reading data the engine keeps private.

## Why I wanted this

Most of the time I don't need a full profiling session. I need a quick answer: I added a replicated property, or a new actor type, and I want to know what it costs. [Unreal Insights](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-insights-in-unreal-engine) can answer that, but for a small check it's too much, and it's complicated to set up and read. The old Network Profiler has the same problem: you record first and look later.

What I wanted was to play the game and see the numbers above the actors, the way you'd watch `stat unit` while you play.

## What the engine gives you

There are three built-in options, and they're all useful for different things.

- **`stat net`** shows totals: rates, packets, loss. Good for "is something wrong?", no help with "what is it?".
- **[Networking Insights](https://dev.epicgames.com/documentation/en-us/unreal-engine/networking-insights-in-unreal-engine)** is the detailed one. Start the game with `-NetTrace=1` and the `net` trace channel, open the trace in Unreal Insights, and you can drill down to packets, objects and properties. It's a recording, though. You find the moment, stop, open the trace, find the moment again.
- **The Network Profiler** (`netprofile`) is the older tool that works the same way: record, then open the file.

All three are fine for a full investigation. None of them gives you a per-actor answer while you're still playing.

## Labels above every actor

Live Replication Debugger draws a label above each replicated actor with what it costs right now: bytes per second out (on the server) or in (on a client), updates per second, how many connections it's relevant to, and its most expensive properties and RPCs. Labels are coloured against a per-actor, per-connection budget: green below half of it, yellow from half, red above. The default budget is 2048 bytes per second, and you can change it in Project Settings or with `RepDbg.Budget`.

![Labels above replicated actors with live bytes per second and their most expensive properties](../../assets/plugins/replication-debugger/01_hero.webp)

The server sees what it sends to each connection; every client sees what it receives. In PIE each window shows its own world, so you can watch both sides at once.

There's also a dashboard (**Tools > Replication Debugger**) with a 60-second bandwidth graph, a sortable actor table, per-connection rows with saturation, lag and packet loss, and warnings for actors over budget, saturated connections and packet loss. Pause it and click anywhere on the graph to see every number as it was at that second, which is handy when a spike is over before you could look.

## Down to the property and RPC

Turn on the breakdown and each actor lists its replicated properties and RPCs, in bytes per second and calls per second. Array elements are counted under their array property, and properties of replicated subobjects, like inventory items, are counted under the actor that owns them.

![The property and RPC breakdown of one actor: a multicast RPC sending 2 KB per second](../../assets/plugins/replication-debugger/03_breakdown.webp)

You'll also see a line called `(headers / unnamed)`. That's traffic the engine doesn't attach to a named field: packet and bunch headers, the small header in front of each replicated subobject in every update, and, on the sending side, queued unreliable multicast RPCs. The engine only names those on the receiving side, so look at a client to see which RPC they are.

## How it measures without engine changes

It needs no engine changes and no project changes. At runtime it swaps in a measuring subclass of the actor channel, so it sees every bunch as it goes through. Nothing sent over the network changes. Under [Iris](https://dev.epicgames.com/documentation/en-us/unreal-engine/iris-replication-system-in-unreal-engine), on UE 5.6 and newer, it wraps Iris's replication stream instead, again as a pass-through. If your project already has its own actor channel class, it leaves it alone, says so on screen, and still shows connection totals.

The property and RPC names come from the engine's network trace instrumentation, the same data Networking Insights uses. That instrumentation only exists outside Shipping: in `NetTraceConfig.h`, `UE_NET_TRACE_ENABLED` is on only when the build isn't Shipping and tracing is compiled in. The plugin's module is excluded from Shipping builds anyway, so nothing ships to players.

## Reading what the engine keeps private

Using that trace data from a plugin, on the launcher engine, with no source changes, comes with one problem. The collector the engine fills, `FNetTraceCollector` in `Net/Core/Trace/Private/NetTraceInternal.h`, keeps its event count private, and only `FNetTrace` is a friend.

C++ has a well-known way around that, and it's one of my favourite tricks in this plugin:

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

The C++ standard says the usual access checks don't apply to the names used in an explicit template instantiation. So the last line is allowed to take the address of a private member, `&FNetTraceCollector::EventCount`, and pass it as a template argument. The instantiated template defines a friend function, `GetPrivate`, that hands that member pointer back, and any code that can see the tag can call it and read the value through the pointer.

What I like about it is how it fails. If Epic renames `EventCount` or changes its type, the plugin stops compiling instead of quietly reading the wrong memory. The trace layout it relies on is also checked with `static_assert`s, and the whole path is only compiled for engine versions whose layout is known.

It's still a sharp tool. Reach for it only when there's no public API, and keep it in one place, so there's exactly one thing to fix when the engine changes.

## What it costs

A profiler that skews what it measures isn't much use, so the dashboard shows the debugger's own cost live. Measured on UE 5.8: capture is about 0.2 ms per second with the property breakdown on, labels about 15 to 20 microseconds per label per frame, and the dashboard about 3 ms per second while it's open. In Development and Test builds the module loads but does nothing visible until you open the dashboard or turn labels on.

## Using it

1. In the Play options, set **Number of Players** to 2 and **Net Mode** to **Play As Listen Server**.
2. Press Play and open **Tools > Replication Debugger**.
3. Tick **Labels in viewport**, then **Property / RPC breakdown**.

Outside the editor, in a `-game` run or a Development build, open the console and type `RepDbg.Dashboard`. It works with the generic replication system and Replication Graph on every supported version, and with Iris on 5.6 and newer. On 5.4 and 5.5 with Iris you get connection totals and a note explaining why. The [quick start](/docs/replication-debugger/quick-start/) and [what it can and cannot measure](/docs/replication-debugger/what-it-can-and-cannot-measure/) have the details.

## Closing

Networking Insights is still the tool for a deep investigation, and it's worth learning. But most bandwidth problems are found faster by just looking: play the game, watch the labels, see which actor turns red and which property is the reason.

[Live Replication Debugger](/products/replication-debugger/) is on [Fab](https://www.fab.com/listings/857c4531-cef7-45d8-9326-693d5c5573c5), and the [docs](/docs/replication-debugger/) list every setting and console variable.
