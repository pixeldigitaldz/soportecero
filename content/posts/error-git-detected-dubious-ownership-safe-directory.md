---
title: Solución Error Git fatal detected dubious ownership in repository (safe.directory)
description: >-
  Cómo solucionar el error fatal: detected dubious ownership in repository en Git al trabajar en Linux, Docker, WSL2, CI/CD o discos NTFS con chown y safe.directory.
category: Web y Código
tags:
  - Git
  - Linux
  - Docker
  - WSL2
  - CI/CD
readTime: 6 min
date: '2026-12-01'
---

El error **`fatal: detected dubious ownership in repository at '/ruta/del/proyecto'`** aparece cuando intentas ejecutar cualquier comando de Git (`git status`, `git pull`, `git commit`) dentro de una carpeta cuyo propietario en el sistema de archivos no coincide con el usuario actual que ejecuta Git. Esta restricción fue introducida por el equipo de Git como medida de seguridad frente a la vulnerabilidad **CVE-2022-24765** para impedir que un repositorio ajeno ejecute configuraciones o *hooks* maliciosos heredados dentro de `.git/config`.

## Diagnóstico Rápido

| Causa | Solución |
|---|---|
| **Usuario actual distinto al propietario del directorio `.git` (común al usar `sudo`)** | Reasignar la propiedad al usuario actual con `sudo chown -R "$USER:$USER" /ruta/al/repo` |
| **Contenedor Docker o runner CI/CD montando volumen del host** | Declarar el repositorio como seguro con `git config --global --add safe.directory /app` |
| **Partición NTFS / exFAT montada en Linux (sin permisos POSIX nativos)** | Añadir la ruta exacta en `safe.directory` o montar el disco con `uid=$(id -u),gid=$(id -g)` |
| **Repositorio en Windows accedido desde WSL2 (`\\wsl$` o `/mnt/c`)** | Registrar la ruta de montaje en WSL2 mediante `git config --global --add safe.directory` |

---

## Por Qué Ocurre `detected dubious ownership` en Git

Antes de Git `2.35.2`, el cliente confiaba automáticamente en cualquier archivo `.git/config` que encontrara al recorrer los directorios superiores. Un atacante en un servidor compartido podía crear un repositorio en una carpeta raíz compartida (como `C:\` o `/tmp`) y esperar a que otro usuario ejecutara `git` allí para disparar comandos arbitrarios mediante `core.fsmonitor` o `alias`.

Para cerrar ese vector, Git compara el **UID** del usuario que invoca el binario `git` con el **UID propietario** tanto de la carpeta raíz de trabajo como del subdirectorio `.git`. Si no coinciden:

1. **Bloqueo total de comandos:** Git detiene la ejecución antes de leer `.git/config` o `.git/hooks`.
2. **Entornos afectados por diseño:** En contenedores Docker (`root` leyendo código cuyo dueño es UID `1000` en el host), discos NTFS/exFAT montados como `root`, o rutas de red en **WSL2**, el desajuste de propietario ocurre aunque tengas permisos completos de lectura y escritura.

---

## Solución Paso a Paso en Linux, Docker y WSL2

### Paso 1: Verificar quién es el propietario real de la carpeta y del directorio `.git`

Antes de aplicar excepciones globales, confirma si se trata de un simple error de permisos locales (por haber ejecutado `sudo git clone`) inspeccionando los UIDs:

```bash
# Ver usuario actual (UID y GID)
id

# Comprobar el propietario actual de la carpeta y de .git
ls -ld . .git
```

Si la salida muestra `root root` u otro usuario en sistemas de archivos nativos (`ext4`, `btrfs`, `xfs`), la solución más limpia y segura es corregir el propietario en lugar de desactivar la protección.

### Paso 2: Corregir la propiedad del repositorio en Linux nativo

Cuando el proyecto está en un disco Linux nativo y el dueño quedó mal asignado por error (por ejemplo tras usar `sudo` o extraer un archivo tar como `root`), devuelve la propiedad a tu usuario:

```bash
sudo chown -R "$(id -un):$(id -gn)" /ruta/completa/al/repositorio
```

Vuelve a ejecutar `git status` para confirmar que Git ya reconoce el repositorio sin advertencias.

### Paso 3: Registrar la ruta en `safe.directory` (discos NTFS, exFAT o WSL2)

En particiones compartidas NTFS/exFAT en Linux (donde `chown` no surte efecto) o al trabajar con proyectos Windows desde WSL2 (`/mnt/c/...`), autoriza explícitamente la ruta exacta del repositorio:

```bash
# Reemplaza la ruta por la ubicación real (sin barra diagonal al final)
git config --global --add safe.directory '/mnt/datos/proyectos/mi-repo'
```

Si el repositorio está dentro de una ruta de red WSL (`//wsl.localhost/Ubuntu/home/...`) en Windows, usa barras inclinadas hacia adelante:

```bash
git config --global --add safe.directory '%(prefix)///wsl.localhost/Ubuntu/home/usuario/mi-repo'
```

Para comprobar qué rutas ya tienes autorizadas en tu configuración global:

```bash
git config --global --get-all safe.directory
```

### Paso 4: Configurar `safe.directory` en Docker, `Dockerfile` y CI/CD

En contenedores de compilación (GitHub Actions, GitLab Runner o imágenes Docker) donde el usuario dentro del contenedor (`root`, UID `0`) difiere del UID del host que montó el volumen:

```dockerfile
FROM node:22-alpine
WORKDIR /app

# Autoriza el directorio de trabajo dentro del contenedor efímero
RUN git config --system --add safe.directory /app
```

Si prefieres no modificar la imagen y usas `docker run` o `docker compose`, ejecuta el contenedor con tu propio UID/GID del host para evitar conflictos de dueño tanto en Git como en los archivos generados:

```bash
docker run --rm -it --user "$(id -u):$(id -g)" -v "$PWD:/app" -w /app alpine/git status
```

---

## Preguntas Frecuentes

### ¿Es buena idea ejecutar `git config --global --add safe.directory '*'`?
Solo es recomendable dentro de **contenedores efímeros de CI/CD o entornos desechables** donde no existen otros usuarios ni repositorios no confiables. En tu equipo personal o un servidor compartido multiusuario, usar el comodín `'*'` desactiva por completo la protección contra **CVE-2022-24765**; es mucho más seguro añadir únicamente las rutas concretas de tus proyectos o corregir el propietario con `chown`.

### ¿Por qué el error reaparece cuando uso `sudo git`?
Porque `sudo` cambia tu UID efectivo a `0` (`root`), mientras que el propietario del repositorio sigue siendo tu usuario normal (UID `1000`), y además `sudo` carga el `~/.gitconfig` de `root` en lugar del tuyo. Evita correr `git` con `sudo` salvo que sea estrictamente necesario.

### ¿Por qué falla `safe.directory` si puse una barra `/` al final de la ruta?
Git compara la ruta literal normalizada sin barra final (`trailing slash`). Si añades `/ruta/al/repo/` en lugar de `/ruta/al/repo`, la comparación fallará y el error seguirá apareciendo.

---

## Consejo de Prevención

* Nunca ejecutes `git clone`, `git pull` ni `git init` usando `sudo`; mantén todos tus repositorios bajo tu usuario estándar en `$HOME`.
* En sistemas con dual-boot o discos de datos NTFS montados en `/etc/fstab` en Linux, añade las opciones `uid=1000,gid=1000` en la entrada del montaje para que todos los archivos pertenezcan de forma nativa a tu usuario.
* En Docker Compose, configura `user: "${UID}:${GID}"` en tus servicios de desarrollo para evitar que archivos creados dentro del contenedor queden con dueño `root`.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Solución a errores de permisos insuficientes al instalar paquetes globales con NPM](/articulos/error-node-modules-insufficient-permissions.html)
- Guía relacionada: [Error ''failed to solve: process did not complete successfully'' en Docker Build](/articulos/error-docker-failed-to-solve-process-did-not-complete-successfully.html)
- Guía relacionada: [Solución Error SSH client_loop: send disconnect: Broken pipe en Linux](/articulos/error-ssh-broken-pipe-client-loop-send-disconnect.html)
- Documentación oficial: [Documentación oficial de git-config (safe.directory)](https://git-scm.com/docs/git-config)
