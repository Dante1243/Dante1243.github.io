---
title: "Git LFS file locking in Unreal Engine, without freezing the editor"
description: "Why Unreal assets need file locks, why locking from inside the editor tends to freeze it, and how to check out 500 assets in under 0.2 seconds."
date: 2026-12-03T12:57:00Z
tags: ["Source Control", "Editor"]
plugin: team-git
---

Git works fine for an Unreal project right up until two people edit the same `.uasset`. Here's why binary assets need file locking, why locking from inside the editor tends to freeze it, and how checking out 500 assets got down to under 0.2 seconds of editor time.

## Why we built it

Our team uses Git for our game, on GitHub or Azure DevOps depending on the project. We kept losing work the same way: two people change the same Blueprint or map, one of them pushes first, and the other person's changes are gone.

Perforce is the usual answer, and for a small team it always felt like overkill. We wanted to stay on Git and get proper locking inside the editor, without the editor stopping every time it talked to the server. Team Git started as our in-house plugin for exactly that.

## Binary assets can't be merged

A `.uasset` or `.umap` is a binary file. Git can merge two edits to a C++ file line by line; it can't merge two edits to a Blueprint. If two people change one, somebody's work gets thrown away.

The fix is to stop both edits from happening. [Git LFS](https://git-lfs.com/) has a [file locking API](https://github.com/git-lfs/git-lfs/wiki/File-Locking) for exactly this: a file marked `lockable` can be locked on the server by one person, and with `lfs.locksverify` on, `git push` refuses a change to a file someone else has locked. The minimum `.gitattributes` for an Unreal project looks like this:

```text
*.uasset filter=lfs diff=lfs merge=lfs -text lockable
*.umap filter=lfs diff=lfs merge=lfs -text lockable
```

Your host has to support the locking API. GitHub, GitLab (every tier), Azure DevOps, Gitea, Forgejo and Bitbucket Data Center do. Bitbucket Cloud doesn't. And if you're on Azure DevOps like us, use an HTTPS remote: Azure doesn't support Git LFS over SSH.

Unreal's own Git plugin doesn't help here. `FGitSourceControlProvider::UsesCheckout()` returns `false` in every version from 5.4 to 5.8, so there's no checkout and no locking at all.

## Why locking freezes the editor

The editor talks to revision control through `ISourceControlProvider::Execute`, and its default concurrency is `EConcurrency::Synchronous`. When you edit an asset and accept the checkout prompt, the editor waits for the provider to finish. If the provider takes the lock on the server before returning, the editor sits frozen for every `git lfs lock` round trip.

We measured that on UE 5.8 with Team Git itself, in its optional blocking mode, which waits for the server like any synchronous locker. The Git LFS server ran on the same PC, so these are best-case numbers; a real host only adds latency:

| Checkout | Editor frozen, waiting for the server | Editor frozen, Team Git default |
|---|---|---|
| 1 asset | 1.08 s | 0.09 s |
| 50 assets | 1.9 s | 0.09 s |
| 500 assets | 12.8 s | 0.17 s |

Twelve seconds of a frozen editor because you selected a folder of textures is the kind of thing that makes people stop checking files out at all, and then you're back to losing work.

## Why checking out 500 assets doesn't freeze the editor

In Team Git's default mode, checkout makes the files writable at once and returns. The locks are taken on the server in the background, in batches of parallel `git lfs lock` processes (up to 6 at a time, 40 files each by default), and then confirmed against the server's lock list. While a lock is on its way, the asset's tooltip says so.

The batching decides when a batch goes out:

```cpp
// A request on its own goes at once (requests made in the same frame still share a batch). One that follows another
// closely waits until the burst is over, so the burst still goes in one batch.
const bool bOnItsOwn = LastRequestTime - PreviousRequestTime >= BatchDelaySeconds;
const bool bBatchDue = UnsentRequests >= MaxFilesPerBatch || bOnItsOwn || Now - LastRequestTime >= BatchDelaySeconds;
if (UnsentRequests > 0 && RunningBatches.Num() < MaxBatchesInFlight && Now >= NextBatchTime && bBatchDue)
{
	LaunchBatch();
}
```

A single checkout goes out on the next tick. A burst of requests that arrive close together is gathered until it's over and sent as one batch. Two batches can run at once, so a small checkout never queues behind a big one.

![Two hundred assets checked out and writable while their locks are taken in the background](../../assets/plugins/team-git/02_checkout.webp)

The locks don't arrive later because of this. In the same benchmark, all 500 locks were on the server after 11.6 seconds, against 13.4 seconds in blocking mode. The only difference is that you didn't spend those seconds staring at a frozen editor.

What if somebody else locked a file a moment before you? The lock fails, Team Git tells you which files, and makes them read-only again, so nothing gets changed without its lock. If your team would rather wait for the server, set **Lock Mode** to **Blocking**.

## Status refreshes add up

The editor asks for file status constantly, including on selection changes. Team Git answers repeated requests from the last known status for files that haven't changed on disk, and only sends new or changed files to `git`. A repeated status refresh of 2,000 files takes 16 ms, against 143 ms with the engine's Git plugin.

To be fair about it, the first refresh is slightly slower than the engine's plugin, because Team Git also reads lock and branch state. Both are far below anything you'd notice as a stall.

## Seeing who has it

Locks only work if people can see them. A file someone else holds shows a lock icon in the Content Browser and the Outliner, and the tooltip names the owner and how long ago they locked it. From there you can copy a "please unlock this" message for your team chat, or ask to be notified when the lock is gone.

![Hovering a locked asset shows who holds it and since when](../../assets/plugins/team-git/03_whohasit.webp)

A **Locks** window lists every lock on the server, with a search box and a force unlock for admins. The server decides who may force unlock; on GitLab that's the Maintainer role. Automatic lock release also gives back your locks on files you didn't change and have nothing unpushed for, so a forgotten checkout doesn't block anyone. If the lock list can't be read (server down, expired login), Team Git shows an error instead of an empty list, so nobody assumes a file is free when it isn't.

World Partition maps with one file per actor lock actor by actor, so two people can work in the same map as long as they move different actors. The Locks window names them like `Cube_037 (StaticMeshActor) in Map_OFPA` instead of by their hashed file names.

## Setting it up

You need Git for Windows, which includes Git LFS: git 2.31 or newer and git-lfs 3.0 or newer. Enable the plugin, pick **Team Git** in **Revision Control > Connect to Revision Control**, and the setup check opens on its own. It tests git, git-lfs, your repository, your commit name and email, `.gitattributes`, the remote, whether your host supports locking, your credential helper, and a real lock request, and most fixes are one click.

The credential helper matters more than people expect. Locks, pushes and fetches run in the background, where nobody can type a password, so Git needs a stored login. Git for Windows ships Git Credential Manager; if the check says no helper is set, run this once and log in with a normal `git fetch`:

```text
git config --global credential.helper manager
```

The [locking setup guide](/docs/team-git/setting-up-git-lfs-locking/) walks through the host table, `.gitattributes`, the credential helper and lock verification step by step.

## Closing

Git is a perfectly good choice for an Unreal team, as long as binary assets are locked and locking never gets in the way. The engine's synchronous revision control calls are what make most locking setups painful. Moving the server work off the editor's thread fixes that, without giving up any safety.

[Team Git](/products/team-git/) is on [Fab](https://www.fab.com/listings/7e09091f-9d51-469d-a95a-42daa5fa72df), and the [docs](/docs/team-git/) cover every setting. If your team is one lost Blueprint away from switching to Perforce, send them this first.
