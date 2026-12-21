---
title: Solución Error Docker network has active endpoints al Eliminar Redes o Usar Compose
description: >-
  Cómo solucionar el error network has active endpoints en Docker y Docker Compose con network inspect, disconnect -f, --remove-orphans y reinicio de daemon.
category: Sistemas y Servidores
tags:
  - Docker
  - Docker Compose
  - Redes
  - Linux
  - Contenedores
readTime: 6 min
date: '2026-12-01'
---

El error **`Error response from daemon: error while removing network: network <nombre> id <id> has active endpoints`** aparece al ejecutar `docker compose down` o `docker network rm` cuando el motor de red de Docker (*libnetwork*) detecta que al menos una interfaz virtual (`veth`) o contenedor sigue vinculado a esa red puente (*bridge*). Por seguridad, Docker bloquea el borrado para evitar dejar contenedores en ejecución aislados o con interfaces rotas.

## Diagnóstico Rápido

| Causa | Solución |
|---|---|
| **Contenedor de otro stack conectado a la misma red** | Identificar el contenedor con `docker network inspect` y desconectarlo con `docker network disconnect -f` |
| **Contenedores huérfanos tras editar `compose.yaml`** | Ejecutar `docker compose down --remove-orphans` para limpiar servicios eliminados del archivo |
| **Proxy inverso (Traefik, NPM, Caddy) enganchado a la red** | Detener o desconectar primero el proxy antes de bajar el stack dependiente |
| **Endpoint fantasma (*ghost endpoint*) tras un cierre abrupto** | Forzar la desconexión del ID residual o reiniciar el servicio con `sudo systemctl restart docker` |

---

## Por Qué Ocurre `network has active endpoints` en Docker

Cada vez que un contenedor se conecta a una red definida por el usuario, Docker crea un *endpoint* en la base de datos interna de **libnetwork** (`local-kv.db`) y enlaza una interfaz virtual dentro del *network namespace* del contenedor.

Al intentar destruir la red, el demonio (`dockerd`) verifica el contador de referencias activas. El bloqueo ocurre por tres motivos principales:

1. **Contenedores externos activos:** Un contenedor independiente o de otro proyecto `docker compose` (muy común con proxies inversos, bases de datos compartidas o herramientas de respaldo) sigue conectado a esa red.
2. **Contenedores huérfanos:** Se renombró o eliminó un servicio en `docker-compose.yml` sin recrear el proyecto, dejando un contenedor antiguo aún vivo sobre la red original.
3. **Endpoints fantasma (*stale/ghost endpoints*):** El contenedor ya fue borrado o murió tras un corte de energía o *OOM Kill*, pero *libnetwork* conservó la referencia del *endpoint* en memoria o en disco.

---

## Solución Paso a Paso en Docker y Docker Compose

### Paso 1: Inspeccionar la red y listar los endpoints conectados

Antes de forzar cambios, consulta qué contenedores o *endpoints* están registrados dentro de la red que falla:

```bash
# Reemplaza <nombre_red> por el nombre o ID indicado en el error
docker network inspect <nombre_red>
```

Para extraer únicamente los nombres e IDs dentro del bloque `"Containers"` usando formato Go de Docker:

```bash
docker network inspect -f '{{range .Containers}}{{.Name}} ({{.EndpointID}}){{"\n"}}{{end}}' <nombre_red>
```

Si la salida muestra nombres de contenedores activos (por ejemplo `traefik` o un contenedor de pruebas antiguo), ya tienes identificado al responsable.

### Paso 2: Limpiar contenedores huérfanos en Docker Compose

Si el fallo aparece al ejecutar `docker compose down` después de haber modificado servicios en tu `compose.yaml`, incluye la bandera de huérfanos y elimina redes no referenciadas:

```bash
docker compose down --remove-orphans
```

Si algún contenedor del mismo proyecto quedó detenido en estado inconsistente (`Dead` o `Exited`), limpia los contenedores parados y reintenta borrar la red:

```bash
docker container prune -f
docker network rm <nombre_red>
```

### Paso 3: Desconectar a la fuerza los endpoints activos o fantasma

Cuando `docker network inspect` revela un contenedor perteneciente a otro stack —o un contenedor fantasma que ya no aparece en `docker ps -a`—, desconéctalo directamente de la red con la bandera `-f` (`--force`):

```bash
# Desconectar usando el nombre o ID que mostró docker network inspect
docker network disconnect -f <nombre_red> <nombre_o_id_contenedor>
```

Una vez desconectados todos los elementos listados bajo `"Containers"`, vuelve a eliminar la red:

```bash
docker network rm <nombre_red>
```

### Paso 4: Resolver endpoints fantasma reiniciando el demonio Docker y verificar

En ocasiones, `docker network inspect` muestra `"Containers": {}` vacío o `docker network disconnect -f` devuelve `container ... is not connected to network`, pero el error `has active endpoints` persiste. Esto indica que la caché de *libnetwork* quedó desincronizada respecto a `containerd`.

Reinicia el servicio de Docker en Linux con `systemd` para que reconstruya el estado de las interfaces reales:

```bash
sudo systemctl restart docker
```

Tras el reinicio del demonio, elimina la red bloqueada y verifica el estado limpio de tus redes y contenedores:

```bash
docker network rm <nombre_red>
docker network ls
docker ps -a
```

Si estás redesplegando una pila de Docker Compose, levántala de nuevo y confirma que los contenedores se conectan sin errores:

```bash
docker compose up -d && docker compose ps
```

---

## Preguntas Frecuentes

### ¿Por qué `docker network rm -f` sigue fallando con el mismo error?
A diferencia de `docker rm -f` (que mata y borra contenedores en ejecución), en `docker network rm` la opción `-f` (`--force`) únicamente evita que el comando devuelva un error cuando la red indicada no existe. No desconecta ni detiene contenedores activos; para eso debes usar primero `docker network disconnect -f`.

### ¿Qué pasa si uso `docker network disconnect -f` sobre un proxy inverso en producción?
El contenedor del proxy perderá de inmediato la ruta hacia los servicios de esa red (provocando errores `502 Bad Gateway` en los dominios afectados), aunque seguirá corriendo para el resto de redes. Si solo estás actualizando un proyecto, es preferible declarar la red del proxy como `external: true` en Compose para que `docker compose down` no intente borrarla.

### ¿Puedo borrar todas las redes huérfanas de una sola vez?
Sí. Una vez desconectados o detenidos los contenedores que las usaban, ejecuta `docker network prune`. Docker eliminará únicamente las redes personalizadas sin ningún contenedor conectado, respetando las redes predeterminadas (`bridge`, `host` y `none`).

---

## Consejo de Prevención

* Declara las redes compartidas entre distintos stacks (como la red de Traefik o Nginx Proxy Manager) con `external: true` en tus archivos `compose.yaml` para evitar que `docker compose down` intente eliminarlas.
* Usa siempre `docker compose down --remove-orphans` cuando renombres o retires servicios de un archivo Compose existente.
* Evita matar procesos `dockerd` o `containerd-shim` con `kill -9` salvo emergencia; utiliza `docker stop` o `systemctl restart docker` para que *libnetwork* libere los *endpoints* limpiamente.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Guía de Arquitectura en Producción: Cómo Aislar Contenedores en Docker Compose con Redes Internas, Límites de Recursos y Reverse Proxy Seguro](/articulos/arquitectura-homelab-docker-compose-redes-aisladas-reverse-proxy.html)
- Guía relacionada: [Solución al error de conexión rechazada entre Prowlarr y qBittorrent en Docker](/articulos/error-conexion-prowlarr-qbittorrent-docker.html)
- Guía relacionada: [Error Docker: failed to create shim task: OCI runtime create failed](/articulos/error-docker-failed-to-create-shim-task-oci-runtime-create-failed.html)
- Documentación oficial: [Documentación oficial de Docker Networking](https://docs.docker.com/engine/network/)
- Documentación oficial: [Documentación oficial de Docker Engine run](https://docs.docker.com/engine/reference/run/)
