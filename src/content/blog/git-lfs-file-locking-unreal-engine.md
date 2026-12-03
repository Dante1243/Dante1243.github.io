---
title: "Git LFS file locking in Unreal Engine without freezing the editor"
description: "How Git LFS file locking protects Unreal assets, why taking locks from the editor freezes it, and how Team Git checks out 500 assets in under 0.2 seconds."
date: 2026-12-03T12:57:00Z
tags: ["Source Control", "Editor"]
plugin: team-git
---

Unreal assets are binary files, and Git cannot merge two versions of one. When two people edit the same `.uasset`, one of them loses their work. Git LFS file locking prevents that. This post covers how locking works, why taking locks from the editor freezes it, and how the Team Git plugin takes locks in the background.

## Background

Our team uses Git for our game, hosted on GitHub or Azure DevOps depending on the project. We lost work several times when two people changed the same Blueprint or map. The engine's Git plugin has no file locking, and the locking setup we tried was too slow for daily use.

Perforce has locking, but it was more than a team of our size needed. We wrote our own Git plugin for the editor, and Team Git is that plugin turned into a product.

## Why assets need locks

Git merges text files line by line. It cannot merge a `.uasset` or a `.umap`. If two people commit changes to the same asset, one version replaces the other.

![Without a lock, two people change the same asset and one change is lost. With a lock, the second person sees that the first has the asset before editing](../../assets/blog/team-git/01_why-locks.webp)

[Git LFS](https://git-lfs.com/) has a [file locking API](https://github.com/git-lfs/git-lfs/wiki/File-Locking). A file marked `lockable` can be locked on the server by one person at a time. With `lfs.locksverify` turned on, `git push` refuses a change to a file that someone else has locked. The minimum `.gitattributes` for an Unreal project is:

```text
*.uasset filter=lfs diff=lfs merge=lfs -text lockable
*.umap filter=lfs diff=lfs merge=lfs -text lockable
```

The Git host has to support the locking API. GitHub, GitLab (every tier), Azure DevOps, Gitea, Forgejo and Bitbucket Data Center support it. Bitbucket Cloud does not. On Azure DevOps, use an HTTPS remote, because Azure DevOps does not support Git LFS over SSH.

The engine's Git plugin does not use locks. `FGitSourceControlProvider::UsesCheckout()` returns `false` in UE 5.4 to 5.8, so the editor has no checkout step with that provider.

## Why locking freezes the editor

The editor calls revision control through `ISourceControlProvider::Execute`. The default concurrency of that function is `EConcurrency::Synchronous`, and the checkout prompt waits for the provider to return. A provider that takes the lock on the server before it returns keeps the editor frozen for the duration of each `git lfs lock` request.

We measured this on UE 5.8 with Team Git in its blocking mode, which waits for the server, and in its default mode. The Git LFS server ran on the same PC, so a remote host adds network latency to the blocking numbers. Each value is the median of 3 runs on a test project with 2,113 tracked files.

![Time the editor is frozen when checking out 1, 50 and 500 assets: 0.09, 0.09 and 0.17 seconds in the default mode, and 1.1, 1.9 and 12.8 seconds in blocking mode](../../assets/blog/team-git/03_editor-blocked.webp)

## Background locking in Team Git

In the default mode, a checkout makes the files writable and returns. The locks are taken on the server in the background, in batches of parallel `git lfs lock` processes. The defaults are up to 6 processes with 40 files each. After a batch, Team Git reads the server's lock list to confirm the locks. An asset's tooltip shows when its lock is still being taken.

![A checkout of one asset blocks the editor for 0.09 seconds and makes the asset writable. The lock request goes to the Git server in the background, and the lock is on the server after about 1.1 seconds](../../assets/blog/team-git/02_lock-flow.webp)

This code decides when a batch is sent:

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

A single request is sent on the next tick. Requests that arrive close together are collected and sent as one batch. Two batches can run at the same time, so a small checkout does not wait for a large one to finish.

![200 assets checked out and writable while their locks are taken in the background](../../assets/plugins/team-git/02_checkout.webp)

The locks reach the server in about the same time in both modes. In the benchmark, all 500 locks were on the server after 11.6 seconds in the default mode and 13.4 seconds in blocking mode.

If a lock fails, for example because a teammate locked the file first, Team Git lists the files and makes them read-only again. To wait for the server on every checkout, set **Lock Mode** to **Blocking**.

## Status refreshes

The editor requests file status often, including when the selection changes. Team Git answers a repeated request from the last known status for files that have not changed on disk, and sends only new or changed files to `git`.

| Status refresh, 2,000 files | Engine Git plugin | Team Git |
|---|---|---|
| First refresh | 138 ms | 234 ms |
| Repeated refresh | 143 ms | 16 ms |

The first refresh is slower in Team Git because it also reads lock and branch state.

![Time the editor is blocked by a status refresh of 1, 50, 500 and 2,000 files in Team Git: 79 to 234 ms the first time, and 5 to 16 ms when the same files are refreshed again](../../assets/blog/team-git/04_status-refresh.webp)

## Lock owners and the Locks window

A file locked by someone else has a lock icon in the Content Browser and the Outliner. The tooltip shows the owner and how long ago they locked it. The right-click menu can copy an unlock request for the team chat, or notify you when the lock is released.

![The tooltip of a locked asset shows the owner and when it was locked](../../assets/plugins/team-git/03_whohasit.webp)

The **Locks** window lists every lock on the server and has a search box. Admins can force unlock from it. The server decides who is allowed to, which on GitLab is the Maintainer role. Automatic lock release returns your locks on files you did not change and have nothing unpushed for. If the lock list cannot be read, because the server is down or the login expired, Team Git shows an error and does not show an empty list.

In World Partition maps with one file per actor, each actor is locked separately. Two people can work in the same map if they change different actors. The Locks window shows an actor as `Cube_037 (StaticMeshActor) in Map_OFPA`, not as its hashed file name.

## Setup

Team Git needs Git for Windows, which includes Git LFS. The minimum versions are git 2.31 and git-lfs 3.0. Enable the plugin and choose **Team Git** in **Revision Control > Connect to Revision Control**. The setup check opens the first time. It tests git, git-lfs, the repository, your commit name and email, `.gitattributes`, the remote, the host's locking support and the credential helper, and it sends one lock list request to the server. Most of the fixes it offers are one click.

Background requests cannot ask for a password, so Git needs a credential helper with a stored login. Git for Windows includes Git Credential Manager. If the setup check reports that no helper is set, run this once and then log in with a `git fetch` in a terminal:

```text
git config --global credential.helper manager
```

The [locking setup guide](/docs/team-git/setting-up-git-lfs-locking/) covers the host table, `.gitattributes`, the credential helper and lock verification.
