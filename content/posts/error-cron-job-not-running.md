---
title: ¿Por qué no se ejecuta mi tarea de Cron? Diagnóstico paso a paso
description: >-
  Aprende a diagnosticar por qué tus tareas programadas en Cron no se ejecutan y
  cómo depurar fallos en scripts de automatización en segundo plano.
category: Sistemas y Servidores
tags:
  - Linux
  - Sysadmin
  - Cron
readTime: 3 min
date: '2026-06-27'
---
El fallo más recurrente con las tareas automatizadas de Cron es que el script o comando funciona perfectamente cuando lo ejecutas de forma manual en tu terminal, pero falla silenciosamente cuando es invocado por el demonio del sistema (`cron`). Esto ocurre por diferencias críticas entre la sesión de tu usuario y el entorno aislado de Cron.

## Diagnóstico Rápido
| Causa | Solución |
|---|---|
| **Servicio de cron deshabilitado o detenido** | Iniciar el demonio de cron: `systemctl enable --now cron` (o `crond`) |
| **Falta de salto de línea al final del archivo crontab o rutas relativas** | Usar siempre rutas absolutas para comandos y ejecutables en la sintaxis de cron |

## Cómo solucionar el error paso a paso

### Paso 1: Forzar el uso de rutas absolutas en comandos y scripts
Cron no carga las variables de entorno de tu archivo `.bashrc` ni hereda la variable `PATH` de tu sesión interactiva. Por lo tanto, no sabrá dónde están binarios como `python3`, `node` o `git` a menos que utilices rutas completas:
```bash
# INCORRECTO:
* * * * * python3 /home/usuario/script.py

# CORRECTO (Usa "which python3" para verificar la ruta en tu sistema):
* * * * * /usr/bin/python3 /home/usuario/script.py
```

### Paso 2: Redirigir errores y logs de ejecución a un archivo físico
Dado que las tareas en segundo plano no tienen una terminal física para mostrar mensajes de error, debes forzar al sistema a escribirlos en un archivo log para poder auditar el motivo exacto del fallo:
```bash
# Redirigir la salida estándar (1) y el canal de errores (2) a un log
0 5 * * * /usr/bin/bash /home/usuario/backup.sh >> /home/usuario/backup.log 2>&1
```

### Paso 3: Verificar que el demonio de Cron esté activo
Asegúrate de que el servicio encargado de coordinar la cola de tareas programadas esté corriendo en tu servidor:
```bash
sudo systemctl status cron   # En Debian/Ubuntu
sudo systemctl status crond  # En Arch/RHEL/CentOS
```

## Verificación en Logs del Sistema y Errores Silenciosos

Si el demonio está activo pero la tarea sigue sin reflejar resultados, inspecciona directamente los registros del sistema para confirmar si Cron intentó lanzar la línea y qué código o error devolvió:

```bash
grep CRON /var/log/syslog | tail -n 20      # Ubuntu / Debian
sudo journalctl -u cronie -n 30 --no-pager  # Arch / CachyOS / Fedora
```

Tres fallos clásicos explican la mayoría de los trabajos que no arrancan en Cron: primero, olvidar el **salto de línea vacío al final del archivo** (`crontab -e`), lo que provoca que Cron ignore la última regla; segundo, incluir el carácter `%` sin escapar (`\%`) dentro de comandos como `date +%Y-%m-%d` (Cron interpreta `%` como nueva línea a menos que escribas `date +\%Y-\%m-\%d`); y tercero, que el script carezca de permiso de ejecución (`chmod +x`) o tenga saltos de línea CRLF de Windows (`dos2unix script.sh`).

En servidores modernos basados en `systemd`, también puedes optar por `systemd timers` cuando necesites dependencias de red explícitas (`After=network-online.target`) o registros centralizados directamente en `journald`.

## Preguntas Frecuentes

### ¿Por qué mi script funciona en la terminal con mi usuario pero falla en `crontab`?
Porque tu sesión interactiva carga `~/.bashrc`, `~/.profile` y variables personalizadas (`PATH`, `HOME`, `NVM_DIR`, virtualenv), mientras que Cron ejecuta los comandos en un shell `/bin/sh` mínimo con un `PATH` reducido (`/usr/bin:/bin`).

### ¿Cómo pruebo rápidamente si Cron está ejecutando tareas sin esperar 24 horas?
Crea una tarea temporal de prueba con `* * * * * /usr/bin/date >> /tmp/cron_test.log 2>&1`, espera un minuto, verifica el archivo `/tmp/cron_test.log` y elimínala tras confirmar el funcionamiento.

## Consejo de Prevención

Prácticas de seguridad recomendadas:
- Siempre declara la variable `PATH` y el shell preferido explícitamente en la parte superior de tu archivo de programación crontab (`crontab -e`) para garantizar que la ejecución no dependa de variables externas heredadas:
  ```plaintext
  SHELL=/bin/bash
  PATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin
  ```

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Cómo crear un script de respaldos automatizados comprimidos en Linux con Tar y Cron](/articulos/automatizar-respaldos-tar-cron.html)
- Guía relacionada: [Error Certbot 'Failed authorization procedure (http-01)](/articulos/error-certbot-failed-authorization-procedure-http-01.html)
- Guía relacionada: [Error Out of Memory OOM Killer en Linux y Systemd Cómo Diagnosticar y Evitar Caídas](/articulos/error-systemd-oom-killer-memory-leak-linux.html)
- Documentación oficial: [Manual oficial crontab(5) (man7.org)](https://man7.org/linux/man-pages/man5/crontab.5.html)
