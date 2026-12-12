---
title: How to Fix ENOSPC System limit for number of file watchers reached in Linux
description: >-
  Learn how to fix ENOSPC: System limit for number of file watchers reached on Linux, Docker, Vite, Next.js, and VS Code by tuning inotify max_user_watches.
category: Systems & Servers
tags:
  - Linux
  - Docker
  - Node.js
  - Vite
  - Sysctl
readTime: 6 min
date: '2026-12-12'
---

The **`ENOSPC: System limit for number of file watchers reached`** error occurs when dev servers, build tools, or editors such as Node.js, Vite, Next.js, Webpack, Python, Docker, or VS Code attempt to monitor more files and directories concurrently than the Linux kernel's **`inotify`** subsystem permits. Even though `ENOSPC` normally means *No space left on device*, here **your disk is not full**—your user has simply exhausted its kernel file-watcher quota.

## Quick Diagnostics

| Cause | Solution |
|---|---|
| **`fs.inotify.max_user_watches` quota too low (default 8192 or 65536)** | Raise the limit permanently in `/etc/sysctl.d/99-inotify.conf` to `524288` |
| **`fs.inotify.max_user_instances` exhausted (default 128)** | Increase `max_user_instances` to `512` or `1024` for multi-container setups |
| **Vite, Webpack, or VS Code watching `node_modules`, `.venv`, or `.git`** | Exclude heavy directories in `files.watcherExclude` and `server.watch.ignored` |
| **Docker container failing inside an isolated runtime** | Apply `sysctl` on the **Linux host** (or WSL2 host), not inside the container |

---

## How `inotify` Works in the Linux Kernel and Why It Runs Out

Whenever you launch `npm run dev` in Vite/Next.js, `uvicorn --reload`, or open a monorepo in VS Code, the tool asks the Linux kernel to attach an `inotify` watch to each directory it tracks for Hot Module Replacement (HMR) and live reload.

Unlike regular open file descriptors (`ulimit -n`), `inotify` enforces two separate per-user kernel limits:

1. **`fs.inotify.max_user_watches`:** Total number of watched paths allowed per UID. Many distros default to `65536` or even `8192`, which a single repository with `node_modules`, `.next`, or `.venv` can consume immediately.
2. **`fs.inotify.max_user_instances`:** Maximum number of separate `inotify` instances per UID (defaulting to `128`). Running multiple Docker Compose dev containers or editor windows simultaneously often exhausts instances even before watches run out.

---

## Step-by-Step Solution for Linux, Docker, and WSL2

### Step 1: Check Current `inotify` Limits and Top Consumers

Inspect your active kernel quotas before changing them:

```bash
cat /proc/sys/fs/inotify/max_user_watches
cat /proc/sys/fs/inotify/max_user_instances
```

To see which running processes currently hold the most `inotify` descriptors:

```bash
find /proc/*/fd -lname anon_inode:inotify 2>/dev/null | cut -d/ -f3 | xargs -r ps -o pid,comm -p | sort | uniq -c | sort -nr | head -n 15
```

### Step 2: Raise `max_user_watches` and `max_user_instances` Permanently

On modern systemd-based Linux distributions (Ubuntu, Debian, Arch, Fedora, Rocky), create a dedicated drop-in file under `/etc/sysctl.d/` rather than appending to legacy `/etc/sysctl.conf`:

```bash
sudo tee /etc/sysctl.d/99-inotify.conf >/dev/null <<'EOF'
fs.inotify.max_user_watches = 524288
fs.inotify.max_user_instances = 1024
EOF
```

Load the new kernel parameters immediately without rebooting:

```bash
sudo sysctl --system
```

Confirm the active values:

```bash
sysctl fs.inotify.max_user_watches fs.inotify.max_user_instances
```

### Step 3: Fix `ENOSPC` Inside Docker Containers and WSL2

Docker containers **share the host Linux kernel**, so `inotify` limits cannot normally be raised from inside a `Dockerfile`:

* **Linux Docker hosts:** Run Step 2 directly on the **host machine**, then restart only the affected dev container (`docker compose restart app`).
* **Windows + WSL2:** Open your WSL2 distro terminal (e.g., Ubuntu), add `/etc/sysctl.d/99-inotify.conf`, and run `sudo sysctl --system` (or run `wsl --shutdown` from PowerShell if systemd is disabled so WSL reloads kernel config).

### Step 4: Exclude Heavy Directories in Vite, Next.js, and VS Code

Increasing kernel quotas fixes the crash immediately, while excluding generated directories prevents wasted kernel memory:

1. **In VS Code / Cursor (`settings.json`):**

```json
{
  "files.watcherExclude": {
    "**/.git/objects/**": true,
    "**/.git/subtree-cache/**": true,
    "**/node_modules/**": true,
    "**/.venv/**": true,
    "**/dist/**": true,
    "**/.next/**": true
  }
}
```

2. **In Vite (`vite.config.ts`):**

```ts
import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    watch: {
      ignored: ['**/node_modules/**', '**/.git/**', '**/dist/**']
    }
  }
});
```

---

## Frequently Asked Questions

### Does setting `max_user_watches` to `524288` reserve 512 MB of RAM immediately?
No. Each active watch uses roughly **1 KB of unswappable kernel memory** on 64-bit Linux, allocated on demand. Setting the ceiling to `524288` only allows processes to register up to half a million watches if actually needed.

### Why do I get `ENOSPC` when `df -h` shows plenty of free disk space?
In Linux POSIX APIs, the `inotify` subsystem reuses error code `ENOSPC` (`errno 28`) to signal that the kernel watcher table quota has been reached—not disk block or inode exhaustion.

### What if the project lives on an NFS or cross-OS network share?
Network filesystems such as NFS and SMB do not forward `inotify` events from the remote host to the client. When file changes go undetected on network mounts, enable polling explicitly (`server.watch.usePolling: true` in Vite or `WATCHPACK_POLLING=true` in Next.js).

---

## Prevention Advice

* Store custom kernel overrides in `/etc/sysctl.d/` drop-in files (e.g., `99-inotify.conf`) so OS package upgrades never overwrite your tuning.
* Keep large Python virtual environments (`.venv`) or build artifacts excluded from recursive live-reload watchers.
* Only enable polling (`usePolling: true`) on network filesystems or Windows-mounted WSL2 paths—leave native `inotify` enabled on local SSD/NVMe drives to avoid constant CPU overhead.
