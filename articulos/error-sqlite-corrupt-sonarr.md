---
title: Cómo reparar una base de datos SQLite corrupta en Sonarr o Radarr
description: >-
  Aprende a recuperar tus series y configuraciones reparando el error 'database
  disk image is malformed' de SQLite mediante herramientas de consola en Linux.
category: Sistemas y Servidores
tags:
  - Sonarr
  - Radarr
  - Database
  - SQLite
readTime: 3 min
date: '2026-06-27'
---
El error de base de datos corrupta en Sonarr o Radarr (identificado en los logs con el mensaje `database disk image is malformed`) ocurre cuando el archivo interno SQLite (`sonarr.db` o `radarr.db`) se corrompe por escrituras interrumpidas, cortes repentinos de energía en tu servidor o problemas de sincronización de bloqueos de archivos en sistemas de almacenamiento en red.

## Diagnóstico Rápido
| Causa | Solución |
|---|---|
| **Base de datos SQLite de Sonarr/Radarr corrupta por apagado repentino del contenedor** | Restaurar un respaldo automático de la carpeta `Backups/scheduled/` |
| **Integridad de la base de datos sqlite3 dañada** | Reparar exportando e importando datos: `sqlite3 sonarr.db ".recover" | sqlite3 sonarr_fixed.db` |

## Cómo solucionar el error paso a paso

### Paso 1: Detener el contenedor o servicio afectado
Antes de manipular la base de datos, debes asegurarte de que no haya ningún proceso escribiendo en ella. Detén el contenedor de Docker correspondiente:
```bash
docker stop sonarr
```

### Paso 2: Ejecutar los comandos de recuperación de SQLite
Accede al directorio donde se guardan las configuraciones del contenedor (típicamente `/docker/sonarr/` o `/home/usuario/appdata/sonarr/`) y ejecuta las herramientas de rescate de SQLite en tu terminal:
```bash
# Exportar los datos sanos del archivo corrupto a una plantilla de recuperación
sqlite3 sonarr.db ".recover" | sqlite3 clean.db

# Respaldar la base de datos corrupta original
mv sonarr.db sonarr.db.bak

# Reemplazar la base de datos por la versión limpia recuperada
mv clean.db sonarr.db

# Verificar que los permisos del archivo sean correctos (ejemplo para Docker)
chmod 664 sonarr.db
```

### Paso 3: Reiniciar el servicio
Vuelve a iniciar el contenedor o servicio. Sonarr leerá el archivo restaurado sin problemas:
```bash
docker start sonarr
```

## Verificación de Integridad y Logs Tras la Recuperación

Antes de dar por cerrada la recuperación, verifica que la nueva base de datos pasa la comprobación de integridad nativa de SQLite y revisa los logs de arranque del contenedor para confirmar que no reaparecen errores de tabla o índices rotos:

```bash
sqlite3 sonarr.db "PRAGMA integrity_check;"
docker logs --tail 50 sonarr
```

El comando `PRAGMA integrity_check;` debe devolver exactamente `ok`. Si tras `.recover` el archivo sigue fallando por corrupción en los índices secundarios de búsqueda (`logs.db` o tablas de historial), es preferible conservar únicamente `sonarr.db` recuperada y eliminar `logs.db` (Sonarr la regenerará limpia al arrancar), o restaurar el último archivo `.zip` íntegro dentro de la carpeta `Backups/scheduled/`.

Además, ten en cuenta que SQLite utiliza archivos temporales `-wal` y `-shm` cuando opera en modo *Write-Ahead Logging*. Si copias o restauras `sonarr.db` mientras existan archivos residuales `sonarr.db-wal` o `sonarr.db-shm` del archivo corrupto anterior, volverás a corromper la base de datos en cuanto arranque el servicio; asegúrate de moverlos o eliminarlos junto con la copia dañada.

## Preguntas Frecuentes

### ¿Qué diferencia hay entre `sqlite3 .recover` y `.dump`?
`.dump` se detiene o exporta transacciones incompletas cuando encuentra páginas corruptas en el árbol B de SQLite, mientras que `.recover` recorre directamente las páginas íntegras del archivo para rescatar la mayor cantidad posible de filas válidas.

### ¿Por qué Docker y SQLite fallan tanto sobre unidades NAS montadas por SMB o NFS?
Porque los bloqueos POSIX (`fcntl`) y los mecanismos de sincronización de memoria compartida (`-shm`) que exige SQLite no se comportan de forma atómica sobre sistemas de archivos en red.

## Consejo de Prevención

Prácticas de seguridad recomendadas:
- Jamás montes las bases de datos de tus contenedores multimedia (`sonarr.db`, `radarr.db` o `plex.db`) sobre rutas de red compartidas mediante protocolos como NFS o SMB/CIFS. SQLite no está diseñado para coordinar accesos simultáneos con latencia de red. La falta de consistencia en el bloqueo de archivos a través de la red corromperá el índice de indexación de inmediato ante la mínima fluctuación de conexión, destruyendo tus configuraciones de forma irreversible.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Solución al error de conexión rechazada entre Prowlarr y qBittorrent en Docker](/articulos/error-conexion-prowlarr-qbittorrent-docker.html)
- Guía relacionada: [Cómo crear un script de respaldos automatizados comprimidos en Linux con Tar y Cron](/articulos/automatizar-respaldos-tar-cron.html)
- Guía relacionada: [Guía de Arquitectura en Producción: Cómo Aislar Contenedores en Docker Compose con Redes Internas, Límites de Recursos y Reverse Proxy Seguro](/articulos/arquitectura-homelab-docker-compose-redes-aisladas-reverse-proxy.html)
- Documentación oficial: [CLI oficial de SQLite (.recover y PRAGMA)](https://www.sqlite.org/cli.html)
- Documentación oficial: [FAQ oficial de Servarr / Sonarr](https://wiki.servarr.com/sonarr/faq)
