---
title: >-
  Cómo crear un script de respaldos automatizados comprimidos en Linux con Tar y
  Cron
description: >-
  Aprende a empaquetar directorios de configuración de forma automática
  utilizando scripts en Bash comprimidos y programando su ejecución con Cron.
category: Sistemas y Servidores
tags:
  - Linux
  - Sysadmin
  - Cron
readTime: 3 min
date: '2026-06-27'
---
El error más grave en la gestión de servidores locales o domésticos es no disponer de respaldos automatizados e íntegros frente a fallos de hardware o corrupción de archivos. Crear una tarea programada que empaquete tus archivos esenciales de configuración te garantizará tranquilidad.

## Diagnóstico Rápido
| Causa | Solución |
|---|---|
| **Cronjob no ejecuta por rutas relativas o variables de entorno** | Especificar rutas absolutas en el script (`/bin/tar`, `/usr/bin/crontab`) |
| **Permisos insuficientes en el directorio de destino** | Asegurar permisos de escritura con `chmod 755` o ejecutar cron como root |

## Cómo solucionar el error paso a paso

### Paso 1: Escribir el script de empaquetado en Bash
Crea un script en tu directorio de usuario que automatice la compresión de los datos agregando la fecha del día al nombre del archivo resultante:
```bash
# Crear el script de respaldo
nano ~/auto_backup.sh
```
Pega el siguiente código en el editor:
```bash
#!/bin/bash
# Definir variables de rutas absolutas
BACKUP_DIR="/var/backups/my_app"
SOURCE_DIR="/var/www/html/my_app_data"
FECHA=$(date +%Y-%m-%d_%H%M%S)
FILE_NAME="backup_$FECHA.tar.gz"

# Crear directorio de respaldo si no existe
mkdir -p "$BACKUP_DIR"

# Comprimir la carpeta de origen usando exclusión de temporales si es necesario
/usr/bin/tar -czf "$BACKUP_DIR/$FILE_NAME" "$SOURCE_DIR"

# Opcional: Eliminar archivos de respaldo más antiguos de 30 días para evitar saturar el disco
/usr/bin/find "$BACKUP_DIR" -name "backup_*.tar.gz" -mtime +30 -delete
```

### Paso 2: Otorgar permisos de ejecución al script
Asegura que el sistema pueda invocar el script que acabas de programar:
```bash
chmod +x ~/auto_backup.sh
```

### Paso 3: Programar la ejecución en el programador de tareas Cron
Abre la tabla de tareas de tu usuario:
```bash
crontab -e
```
Agrega la siguiente regla para ejecutar el empaquetado automático de seguridad de forma diaria (por ejemplo, a las 02:00 de la madrugada):
```plaintext
0 2 * * * /usr/bin/bash /home/usuario/auto_backup.sh >> /home/usuario/auto_backup.log 2>&1
```

## Verificación del Respaldo y Prueba de Restauración

Un respaldo que nunca se ha probado no garantiza recuperación en producción. Ejecuta manualmente el script una vez y verifica que el archivo `.tar.gz` resultante es legible y contiene la estructura de directorios esperada sin errores de permisos:

```bash
bash ~/auto_backup.sh
tar -tzf /var/backups/my_app/backup_*.tar.gz | head -n 20
tail -n 20 ~/auto_backup.log
```

Si necesitas excluir carpetas pesadas o temporales como `node_modules`, cachés o archivos `.log` para reducir el tamaño del archivo comprimido, añade la bandera `--exclude="node_modules"` antes de la ruta origen en el comando `tar`. Además, en sistemas con múltiples núcleos de CPU puedes sustituir la compresión estándar por `pigz` (`tar -I pigz -cf ...`) o `zstd` (`tar --zstd -cf ...`) para comprimir copias de varios gigabytes en una fracción del tiempo.

Recuerda también comprobar periódicamente el espacio libre en disco (`df -h`) y ajustar `-mtime +30` según la capacidad real de tu unidad para evitar que un disco lleno bloquee los servicios en producción.

## Preguntas Frecuentes

### ¿Por qué `tar` muestra el aviso `Removing leading '/' from member names`?
Es un comportamiento de seguridad estándar de GNU `tar` al comprimir rutas absolutas: elimina la `/` inicial para que al extraer el backup en otro servidor no sobrescribas accidentalmente carpetas reales del sistema raíz.

### ¿Puedo respaldar bases de datos MySQL o SQLite activas solo con `tar`?
No es recomendable copiar archivos vivos de bases de datos mientras reciben escrituras. Antes de invocar `tar`, genera un volcado consistente con `mysqldump`, `pg_dump` o `sqlite3 ... ".backup"` y comprime ese dump resultante.

## Consejo de Prevención

Prácticas de seguridad recomendadas:
- No almacenes de forma exclusiva los archivos de respaldo comprimidos dentro de la misma unidad física del servidor de producción. Si el disco duro sufre un colapso mecánico general, perderás tanto los datos en producción como los respaldos. Configura siempre una tarea secundaria en tu script que replique el archivo empaquetado hacia un almacenamiento en la nube, un servidor secundario local o un NAS externo mediante utilidades de transmisión seguras como `rsync` o `rclone`.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [¿Por qué no se ejecuta mi tarea de Cron? Diagnóstico paso a paso](/articulos/error-cron-job-not-running.html)
- Guía relacionada: [Cómo solucionar el error 'VM is locked (backup/snapshot)' en Proxmox VE](/articulos/solucion-error-proxmox-vm-is-locked-backup-snapshot.html)
- Guía relacionada: [Cómo reparar una base de datos SQLite corrupta en Sonarr o Radarr](/articulos/error-sqlite-corrupt-sonarr.html)
- Documentación oficial: [Manual oficial de GNU tar](https://www.gnu.org/software/tar/manual/tar.html)
- Documentación oficial: [Manual oficial crontab(5) (man7.org)](https://man7.org/linux/man-pages/man5/crontab.5.html)
