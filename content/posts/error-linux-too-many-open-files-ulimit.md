---
title: Solución Error Too many open files en Linux, Systemd y Docker (ulimit y LimitNOFILE)
description: >-
  Cómo solucionar el error Too many open files (EMFILE / Errno 24) en Linux, Nginx, Docker y systemd ajustando LimitNOFILE, ulimit y límites del kernel.
category: Sistemas y Servidores
tags:
  - Linux
  - Systemd
  - Docker
  - Nginx
  - DevOps
readTime: 6 min
date: '2026-12-07'
---

El error **`Too many open files`** (en consola **`EMFILE: too many open files`**, **`Errno 24`** o **`accept4() failed (24: Too many open files)`** en Nginx) aparece cuando un proceso alcanza su límite de descriptores de archivo (*file descriptors*) en el kernel Linux. Todo recurso de E/S —archivos, *sockets* TCP/UDP, *pipes* y colas `epoll`— consume un descriptor; al agotarse la cuota (`RLIMIT_NOFILE`), el servicio rechaza conexiones nuevas y falla al leer disco.

## Diagnóstico Rápido

| Causa | Solución |
|---|---|
| **Servicio en `systemd` con límite suave por defecto (`1024`)** | Definir `LimitNOFILE=65536:524288` con `sudo systemctl edit <servicio>` |
| **Contenedor Docker limitado por defecto** | Declarar `ulimits.nofile` (`soft` y `hard`) en `compose.yaml` o `--ulimit` |
| **Sesión SSH o usuario sin cuota en PAM** | Crear `/etc/security/limits.d/99-nofile.conf` y reiniciar la sesión |
| **Nginx con `worker_connections` mayor que su límite de archivos** | Configurar `worker_rlimit_nofile 65536;` en `nginx.conf` |
| **Fuga de descriptores (*FD leak*) en la aplicación** | Inspeccionar descriptores abiertos con `lsof -nP -p <PID>` |

---

## Por Qué Falla `ulimit -n` en Servicios con `systemd`

En producción suele pasar que ejecutas `ulimit -n 65535` o editas `/etc/security/limits.conf`, pero el demonio sigue cayendo alrededor de mil conexiones. Ocurre por dos reglas de Linux moderno:

1. **`systemd` ignora PAM `limits.conf`:** Los servicios del sistema no inician sesión por PAM. Desde systemd v240, el gestor asigna por defecto `1024` como límite suave (*soft*) y `524288` como duro (*hard*). Ese `1024` existe por compatibilidad con programas antiguos que usan `select()`, cuya estructura `FD_SETSIZE` falla con descriptores mayores; si el demonio no sube su propio límite suave al arrancar, queda atrapado en `1024`.
2. **Alcance local frente al kernel:** `ulimit -n` solo afecta a tu shell actual y sus hijos. Por encima operan dos techos del kernel: `fs.nr_open` (máximo por proceso, normalmente `1048576`) y `fs.file-max` (tope global del sistema).

---

## Solución Paso a Paso en Linux, Systemd y Docker

### Paso 1: Medir el límite efectivo del proceso y descartar fugas

Antes de tocar archivos de configuración, comprueba qué límite ve realmente el proceso en `/proc/<PID>/limits` y cuántos descriptores mantiene abiertos:

```bash
PID=$(pgrep -n nginx)
grep -E "Limit|open files" /proc/"$PID"/limits
ls -1 /proc/"$PID"/fd | wc -l
```

Cuando el culpable es el límite por defecto de `systemd`, la consola devuelve:

```text
Limit                     Soft Limit           Hard Limit           Units
Max open files            1024                 524288               files
```

Si el conteo de `/proc/$PID/fd` roza `1024`, el techo es demasiado bajo. Si en cambio ves miles de *sockets* en `CLOSE_WAIT` o archivos temporales repetidos, agrúpalos por tipo con `lsof` para confirmar si existe una fuga en el código:

```bash
sudo lsof -nP -p "$PID" | awk '{print $5}' | sort | uniq -c | sort -nr
```

### Paso 2: Subir `LimitNOFILE` en `systemd` y Nginx

En Ubuntu, Debian, Arch Linux o CachyOS usa `systemctl edit` para crear un *drop-in* persistente que no se pierda al actualizar el paquete:

```bash
sudo systemctl edit nginx.service
```

Añade estas líneas en la parte superior del editor:

```ini
[Service]
LimitNOFILE=65536:524288
```

Recarga `systemd`, reinicia el servicio y verifica el cambio directamente sobre el PID activo:

```bash
sudo systemctl daemon-reload
sudo systemctl restart nginx.service
systemctl show -p LimitNOFILE nginx.service
grep "Max open files" /proc/$(pgrep -n nginx)/limits
```

En el caso de Nginx, añade también `worker_rlimit_nofile` en `/etc/nginx/nginx.conf` (fuera de `events` y `http`), porque Nginx aplica su propio tope interno por *worker*:

```nginx
worker_rlimit_nofile 65536;

events {
    worker_connections 8192;
}
```

Valida siempre con `sudo nginx -t` antes de reiniciar.

### Paso 3: Configurar límites en sesiones SSH, usuarios y kernel

Si el error **`EMFILE`** aparece en compilaciones Node.js, Vite o scripts ejecutados bajo un usuario interactivo fuera de `systemd`, crea `/etc/security/limits.d/99-nofile.conf`:

```bash
sudo tee /etc/security/limits.d/99-nofile.conf <<'EOF'
*    soft nofile 65536
*    hard nofile 524288
root soft nofile 65536
root hard nofile 524288
EOF
```

En Debian y Ubuntu el comodín `*` en PAM no siempre incluye a `root`, por lo que conviene declararlo de forma explícita. Cierra y vuelve a abrir la sesión SSH para que `pam_limits.so` cargue los cambios, y comprueba que `fs.nr_open` y `fs.file-max` están por encima del límite elegido:

```bash
sysctl fs.nr_open fs.file-max
```

### Paso 4: Ajustar `ulimits` en Docker y Docker Compose

Los contenedores heredan la configuración del demonio `dockerd`, no tu `limits.conf`. En `compose.yaml`, define el bloque `ulimits` por servicio con los valores `soft` y `hard`:

```yaml
services:
  api:
    image: node:22-alpine
    ulimits:
      nofile:
        soft: 65536
        hard: 131072
```

Con `docker run` también puedes pasarlo como argumento:

```bash
docker run --rm --ulimit nofile=65536:131072 node:22-alpine sh -c "ulimit -Sn && ulimit -Hn"
```

Tras redesplegar con `docker compose up -d`, confirma dentro del contenedor que el proceso principal recibió el nuevo techo:

```bash
docker compose exec api sh -c "grep 'Max open files' /proc/1/limits"
```

---

## Preguntas Frecuentes

### ¿Por qué falla `ulimit -n 65535` con `Operation not permitted`?
Un usuario estándar solo puede subir su límite suave (`-Sn`) hasta su límite duro actual (`-Hn`). Si el límite duro del usuario está en `1024` o `4096`, necesitas elevarlo primero en `/etc/security/limits.d/` o en `LimitNOFILE`.

### ¿Es lo mismo `Too many open files` (`EMFILE`) que `ENOSPC: System limit for number of file watchers reached`?
No. `EMFILE` agota descriptores de archivo (`RLIMIT_NOFILE`), mientras que ese `ENOSPC` en Node.js o Vite agota las suscripciones de `inotify`, que se amplían subiendo `fs.inotify.max_user_watches` mediante `sysctl`.

### ¿Conviene subir `DefaultLimitNOFILE=infinity` globalmente en `/etc/systemd/system.conf`?
No es recomendable. Un límite suave global alto puede provocar errores o corrupción de memoria en binarios antiguos que aún usan `select()`. Mantén el valor por defecto y ajusta `LimitNOFILE` solo en los servicios que lo necesiten.

---

## Consejo de Prevención

* Verifica siempre `/proc/<PID>/limits` después de reiniciar un servicio en lugar de fiarte de `ulimit -n` en tu terminal.
* En proxies inversos Nginx, mantén `worker_rlimit_nofile` por encima de `worker_connections * 2`, ya que cada petición proxificada abre al menos dos *sockets*.
* Si un proceso vuelve a llenar `65536` descriptores con tráfico bajo, depura fugas de cierre de *sockets* o archivos antes de seguir ampliando el límite.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Solución Error ENOSPC System limit for number of file watchers reached en Linux](/articulos/error-enospc-system-limit-file-watchers-reached-linux-inotify.html)
- Guía relacionada: [Error Out of Memory OOM Killer en Linux y Systemd Cómo Diagnosticar y Evitar Caídas](/articulos/error-systemd-oom-killer-memory-leak-linux.html)
- Guía relacionada: [Cómo diagnosticar y reparar el error 502 Bad Gateway en Nginx reverse proxy](/articulos/error-bad-gateway-502-nginx-upstream.html)
- Documentación oficial: [Manual man7 de setrlimit(2) / RLIMIT_NOFILE](https://man7.org/linux/man-pages/man2/setrlimit.2.html)
- Documentación oficial: [Guía sysctl /fs del Kernel Linux](https://docs.kernel.org/admin-guide/sysctl/fs.html)
