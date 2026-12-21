---
title: Solución Error ENOSPC System limit for number of file watchers reached en Linux
description: >-
  Cómo solucionar el error ENOSPC: System limit for number of file watchers reached en Linux, Docker, Vite, Next.js y VS Code aumentando inotify max_user_watches.
category: Sistemas y Servidores
tags:
  - Linux
  - Docker
  - Node.js
  - Vite
  - Sysctl
readTime: 6 min
date: '2026-12-12'
---

El error **`ENOSPC: System limit for number of file watchers reached`** aparece cuando herramientas de desarrollo, servidores web o editores como Node.js, Vite, Next.js, Webpack, Python, Docker o VS Code intentan monitorizar más directorios simultáneamente de los que permite el subsistema **`inotify`** del kernel Linux. Aunque el mensaje dice `ENOSPC` (*No space left on device*), **no significa que tu disco duro esté lleno**, sino que se agotó la cuota de observadores de archivos en memoria.

## Diagnóstico Rápido

| Causa | Solución |
|---|---|
| **Cuota `fs.inotify.max_user_watches` demasiado baja (8192 o 65536 por defecto)** | Aumentar el límite de forma permanente en `/etc/sysctl.d/99-inotify.conf` a `524288` |
| **Límite de instancias `fs.inotify.max_user_instances` agotado (por defecto 128)** | Subir `max_user_instances` a `512` o `1024` cuando corren múltiples contenedores o IDEs |
| **Vite, Webpack o VS Code vigilando `node_modules`, `.venv` o `.git`** | Excluir carpetas pesadas en `files.watcherExclude` y `server.watch.ignored` |
| **Contenedor Docker fallando dentro del entorno aislado** | Aplicar `sysctl` en el **host Linux** (o en el host WSL2), nunca dentro del contenedor |

---

## Cómo Funciona `inotify` en el Kernel Linux y Por Qué se Agota

Cada vez que ejecutas `npm run dev` en Vite/Next.js, `uvicorn --reload`, o abres un repositorio grande en VS Code, el programa solicita al kernel Linux registrar un *watch* por cada subcarpeta que necesita vigilar para recargar cambios en caliente (*Hot Module Replacement*).

A diferencia de los descriptores de archivos comunes (`ulimit -n`), el kernel controla `inotify` mediante dos parámetros independientes por usuario:

1. **`fs.inotify.max_user_watches`:** Número máximo de archivos/directorios que un usuario puede observar en total. En muchas distribuciones viene fijado en `65536` o incluso `8192`. Un solo proyecto con `node_modules`, `.next` o `.venv` puede consumir decenas de miles de *watches*.
2. **`fs.inotify.max_user_instances`:** Número máximo de instancias `inotify` independientes por UID (por defecto `128`). Si levantas varios microservicios en Docker Compose o abres varias ventanas del editor a la vez, puedes agotar las instancias aunque sobren *watches*.

---

## Solución Paso a Paso en Linux, Docker y WSL2

### Paso 1: Consultar los límites actuales y qué proceso consume los watchers

Comprueba los valores activos en el kernel antes de modificarlos:

```bash
cat /proc/sys/fs/inotify/max_user_watches
cat /proc/sys/fs/inotify/max_user_instances
```

Si quieres identificar qué procesos están consumiendo más instancias o *watches* en este momento:

```bash
find /proc/*/fd -lname anon_inode:inotify 2>/dev/null | cut -d/ -f3 | xargs -r ps -o pid,comm -p | sort | uniq -c | sort -nr | head -n 15
```

### Paso 2: Aumentar `max_user_watches` y `max_user_instances` de forma permanente

En distribuciones modernas basadas en systemd (Ubuntu, Debian, Arch, Fedora, Rocky), evita editar `/etc/sysctl.conf` directamente si está obsoleto y crea un archivo dedicado en `/etc/sysctl.d/`:

```bash
sudo tee /etc/sysctl.d/99-inotify.conf >/dev/null <<'EOF'
fs.inotify.max_user_watches = 524288
fs.inotify.max_user_instances = 1024
EOF
```

Aplica la configuración del kernel al instante sin reiniciar:

```bash
sudo sysctl --system
```

Verifica que los nuevos valores quedaron activos:

```bash
sysctl fs.inotify.max_user_watches fs.inotify.max_user_instances
```

### Paso 3: Solucionar el error cuando ocurre dentro de Docker o WSL2

Los contenedores Docker **comparten el kernel del host**, por lo que `inotify` no se configura dentro del `Dockerfile`:

* **En servidores Linux con Docker:** ejecuta el Paso 2 directamente en la terminal del **host**, y luego reinicia únicamente tu contenedor de desarrollo (`docker compose restart app`).
* **En Windows con WSL2:** abre la terminal de tu distribución WSL2 (por ejemplo Ubuntu), aplica el archivo `/etc/sysctl.d/99-inotify.conf` o ejecuta `sudo sysctl -w fs.inotify.max_user_watches=524288` y reinicia WSL con `wsl --shutdown` desde PowerShell si añadiste la configuración en `/etc/wsl.conf` o `sysctl.d`.

### Paso 4: Excluir carpetas pesadas en Vite, Next.js y VS Code

Subir el límite resuelve el bloqueo inmediato, pero ignorar directorios que nunca editas a mano evita desperdiciar memoria del kernel (~1 KB por watch en 64 bits):

1. **En VS Code / Cursor (`settings.json`):**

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

2. **En Vite (`vite.config.ts`):**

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

## Preguntas Frecuentes

### ¿Consume mucha memoria RAM subir `max_user_watches` a `524288`?
No de forma preventiva. Cada *watch* activo ocupa aproximadamente **1 KB de memoria no paginable del kernel** en sistemas de 64 bits. Fijar el tope en `524288` no reserva 512 MB al instante; solo permite crecer hasta ese máximo si los programas realmente registran medio millón de observadores simultáneos.

### ¿Por qué me sale `ENOSPC` si `df -h` muestra espacio libre en disco?
Porque en la API POSIX de Linux, el subsistema `inotify` reutiliza el código de error `ENOSPC` (`errno 28`) para indicar que se alcanzó la cuota de observadores en la tabla del kernel, no la capacidad física del disco ni de los inodos.

### ¿Qué pasa si ejecuto Node o Vite en un montaje de red (NFS o carpeta compartida)?
Los sistemas de archivos de red como NFS o SMB no propagan eventos `inotify` del servidor hacia el cliente. Si el watcher falla o no detecta cambios en un volumen montado por red, activa `usePolling: true` en Vite (`server.watch.usePolling: true`) o `WATCHPACK_POLLING=true` en Next.js.

---

## Consejo de Prevención

* Utiliza archivos modulares en `/etc/sysctl.d/` (como `99-inotify.conf`) para que las actualizaciones del paquete base del sistema no sobrescriban tus ajustes del kernel.
* Mantén los entornos virtuales de Python (`.venv`) o artefactos de compilación pesados fuera de las rutas observadas en caliente por servidores de desarrollo.
* Evita activar `usePolling: true` en discos locales rápidos (`ext4`, `btrfs`), ya que el polling consume CPU constantemente; úsalo únicamente en montajes de red o volúmenes Windows→WSL2 que no emiten eventos `inotify`.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Solución Error Too many open files en Linux, Systemd y Docker (ulimit y LimitNOFILE)](/articulos/error-linux-too-many-open-files-ulimit.html)
- Guía relacionada: [Error Out of Memory OOM Killer en Linux y Systemd Cómo Diagnosticar y Evitar Caídas](/articulos/error-systemd-oom-killer-memory-leak-linux.html)
- Guía relacionada: [Error JavaScript Heap Out of Memory en Node.js, Vite y Next.js](/articulos/error-javascript-heap-out-of-memory-nodejs-build.html)
- Documentación oficial: [Documentación del Kernel Linux: sysctl fs (inotify)](https://docs.kernel.org/admin-guide/sysctl/fs.html)
- Documentación oficial: [Manual man7 de setrlimit(2)](https://man7.org/linux/man-pages/man2/setrlimit.2.html)
