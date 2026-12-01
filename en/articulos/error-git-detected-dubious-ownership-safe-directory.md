---
title: How to Fix Git fatal detected dubious ownership in repository (safe.directory)
description: >-
  Learn how to fix Git fatal: detected dubious ownership in repository on Linux, Docker, WSL2, CI/CD pipelines, and NTFS drives using chown and safe.directory.
category: Web & Code
tags:
  - Git
  - Linux
  - Docker
  - WSL2
  - CI/CD
readTime: 6 min
date: '2026-12-01'
---

The **`fatal: detected dubious ownership in repository at '/path/to/repo'`** error occurs when you run any Git command (`git status`, `git pull`, `git commit`) inside a directory owned by a different OS user than the one invoking Git. This safeguard was introduced in Git `2.35.2` to patch **CVE-2022-24765**, preventing untrusted repositories in shared directories from executing arbitrary commands through local `.git/config` settings or hooks.

## Quick Diagnostics

| Cause | Solution |
|---|---|
| **Directory or `.git` owned by another user (e.g., cloned with `sudo`)** | Reclaim ownership with `sudo chown -R "$USER:$USER" /path/to/repo` |
| **Docker container or CI/CD runner mounting a host volume** | Mark the container workspace safe via `git config --global --add safe.directory /app` |
| **NTFS / exFAT partition mounted on Linux without POSIX ownership** | Whitelist the exact mount path with `safe.directory` or mount with `uid=1000,gid=1000` |
| **Windows repository accessed across WSL2 (`\\wsl.localhost` or `/mnt/c`)** | Add the exact normalized path using `git config --global --add safe.directory` |

---

## Why Git Triggers Detected Dubious Ownership

Prior to Git `2.35.2`, the CLI automatically trusted any `.git/config` discovered while traversing parent directories. On multi-user systems or shared mounts, an attacker could plant a malicious repository in a parent folder and wait for another user to run a Git command, triggering arbitrary execution via `core.fsmonitor` or aliases.

To eliminate that risk, Git compares the **UID** of the process running `git` against the **UID owner** of both the repository root and the `.git` directory. When they differ:

1. **Immediate abort:** Git halts before parsing `.git/config` or running any hooks.
2. **Expected environments affected:** Docker containers (`root` UID `0` reading host files owned by UID `1000`), NTFS/exFAT partitions mounted as `root`, and cross-OS WSL2 paths all trigger this check even when read/write permissions are wide open.

---

## Step-by-Step Solution for Linux, Docker, and WSL2

### Step 1: Inspect the Current Owner of the Working Tree and `.git`

Before bypassing the check, verify whether the mismatch is simply caused by accidental `root` ownership on a native Linux filesystem:

```bash
# Print your current user UID and GID
id

# Check ownership of the repository root and .git folder
ls -ld . .git
```

If `ls -ld` shows `root root` or another user on an `ext4`, `btrfs`, or `xfs` partition, fixing ownership directly is cleaner and safer than adding global exclusions.

### Step 2: Fix Ownership on Native Linux Filesystems

If a repository was cloned or extracted with `sudo`, restore ownership back to your regular user account:

```bash
sudo chown -R "$(id -un):$(id -gn)" /full/path/to/repository
```

Run `git status` afterward to verify that Git accepts the repository cleanly.

### Step 3: Add the Repository to `safe.directory` (NTFS, exFAT, and WSL2)

On NTFS or exFAT drives mounted on Linux (where `chown` has no effect) or when accessing Windows folders from WSL2 (`/mnt/c/...`), explicitly mark the exact directory as safe:

```bash
# Omit any trailing slash at the end of the path
git config --global --add safe.directory '/mnt/data/projects/my-repo'
```

If you run Git on Windows against a WSL2 UNC network path (`\\wsl.localhost\Ubuntu\...`), use forward slashes with the `%(prefix)/` notation:

```bash
git config --global --add safe.directory '%(prefix)///wsl.localhost/Ubuntu/home/username/my-repo'
```

List all currently trusted directories with:

```bash
git config --global --get-all safe.directory
```

### Step 4: Configure `safe.directory` Inside Docker and CI/CD Pipelines

When building inside Docker containers or CI runners where the container user (`root`) differs from the host user owning the mounted source directory:

```dockerfile
FROM node:22-alpine
WORKDIR /app

# Trust the container build workspace inside an ephemeral image
RUN git config --system --add safe.directory /app
```

Alternatively, pass your host UID/GID directly to `docker run` or `docker compose` so container processes match host file ownership natively:

```bash
docker run --rm -it --user "$(id -u):$(id -g)" -v "$PWD:/app" -w /app alpine/git status
```

---

## Frequently Asked Questions

### Should I run `git config --global --add safe.directory '*'`?
Only use the `'*'` wildcard inside **ephemeral CI/CD containers or single-purpose build images** where no untrusted users exist. On a personal workstation or shared server, `'*'` disables the **CVE-2022-24765** protection globally; whitelisting specific repository paths or fixing `chown` ownership is strongly recommended.

### Why does the error reappear when I run `sudo git`?
Running `sudo` switches your effective UID to `0` (`root`), which no longer matches your regular user UID (`1000`), and reads `/root/.gitconfig` instead of your user `~/.gitconfig`. Avoid invoking `git` with `sudo`.

### Why does `safe.directory` still fail if I included a trailing `/`?
Git matches the normalized path literally without a trailing slash. Passing `/path/to/repo/` instead of `/path/to/repo` will fail the check and keep throwing the dubious ownership error.

---

## Prevention Advice

* Never run `git clone`, `git pull`, or `git init` with `sudo`; keep all working repositories under your regular user account in `$HOME`.
* When mounting shared NTFS or exFAT drives via `/etc/fstab` on Linux, include `uid=1000,gid=1000` mount options so files map natively to your user account.
* In local Docker Compose workflows, set `user: "${UID}:${GID}"` on dev containers so files written inside the container do not end up owned by `root`.
