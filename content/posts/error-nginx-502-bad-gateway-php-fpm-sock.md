---
title: Error 502 Bad Gateway en Nginx con PHP-FPM
description: >-
  ¿Nginx devuelve error 502 Bad Gateway al procesar scripts PHP? Aprende a
  corregir el socket de comunicación de PHP-FPM en 3 pasos.
category: Sistemas y Servidores
tags:
  - Nginx
  - PHP-FPM
  - Sysadmin
  - Linux
readTime: 3 min
date: '2026-08-12'
---
El error **`502 Bad Gateway`** en un servidor web Nginx con PHP-FPM ocurre cuando Nginx actúa como proxy inverso pero no logra comunicarse con el proceso de escucha de PHP. El mensaje de error típico en `/var/log/nginx/error.log` es:
`connect() to unix:/run/php/php8.2-fpm.sock failed (2: No such file or directory)` o `Connection refused`.

## Diagnóstico Rápido
| Causa | Solución |
|---|---|
| **Servicio php-fpm detenido o no iniciado** | Iniciar el demonio de PHP: `sudo systemctl start php-fpm` (o `php8.2-fpm`) |
| **Permisos insuficientes en el archivo socket UNIX /var/run/php/php-fpm.sock** | Cambiar propietario del socket a `www-data:www-data` en `/etc/php/fpm/pool.d/www.conf` |

## 🚀 Cómo solucionar el error 502 Bad Gateway paso a paso

### Paso 1: Verificar el estado del demonio PHP-FPM
Asegúrate de que el servicio de PHP-FPM esté activo en tu servidor:

```bash
# Comprobar el servicio (ajusta según tu versión: 8.1, 8.2, 8.3)
sudo systemctl status php8.2-fpm
```
Si el estado indica `inactive (dead)` o `failed`, inicialízalo:
```bash
sudo systemctl enable --now php8.2-fpm
```

### Paso 2: Verificar la ubicación exacta del archivo Socket (`.sock`)
Comprueba la ruta real donde PHP-FPM está escuchando las conexiones:

```bash
ls -la /run/php/
```
Salida esperada: `php8.2-fpm.sock` o `php8.3-fpm.sock`.

Abre el archivo de configuración del bloque de servidor de tu sitio en `/etc/nginx/sites-available/tudominio.conf`:
```nginx
location ~ \.php$ {
    include snippets/fastcgi-php.conf;
    # La ruta DEBE coincidir exactamente con el archivo .sock de tu sistema:
    fastcgi_pass unix:/run/php/php8.2-fpm.sock;
}
```

### Paso 3: Corregir permisos en el socket de PHP-FPM
Si el archivo `.sock` existe pero Nginx muestra `Permission denied` en sus registros:

Abre la configuración del pool de usuarios de PHP-FPM:
```bash
sudo nano /etc/php/8.2/fpm/pool.d/www.conf
```
Asegúrate de que el propietario del socket sea el mismo usuario que ejecuta Nginx (`www-data`):
```ini
listen.owner = www-data
listen.group = www-data
listen.mode = 0660
```
Reinicia PHP-FPM y Nginx:
```bash
sudo systemctl restart php8.2-fpm
sudo systemctl restart nginx
```

## Verificación del Socket y Casos en Producción

Después de reiniciar ambos servicios, valida la sintaxis de Nginx y comprueba en tiempo real que el socket responde con los permisos adecuados:

```bash
sudo nginx -t
ls -la /run/php/php*-fpm.sock
sudo tail -n 20 /var/log/nginx/error.log
```

Si tu sitio recibe picos de tráfico concurrente y el 502 aparece solo de forma intermitente bajo carga, el problema suele estar en la saturación de procesos hijos de PHP-FPM o en `listen.backlog`. Revisa `/var/log/php8.2-fpm.log` en busca de `server reached pm.max_children setting` y ajusta `pm.max_children` en `www.conf` de acuerdo con la memoria RAM disponible del servidor (aproximadamente 40–60 MB por worker PHP promedio).

Por otro lado, si Nginx corre dentro de un contenedor Docker y PHP-FPM en otro contenedor separado, no utilices un socket UNIX a menos que ambos compartan el volumen `/run/php`; en arquitecturas multi-contenedor es más fiable comunicarlos por TCP (`listen = 9000` en PHP-FPM y `fastcgi_pass php:9000;` en Nginx).

## Preguntas Frecuentes

### ¿Cuál es la diferencia entre socket UNIX y puerto TCP 9000 en PHP-FPM?
Un socket UNIX (`/run/php/php8.2-fpm.sock`) evita la sobrecarga de red TCP/IP y ofrece menor latencia cuando Nginx y PHP-FPM corren en el mismo host. El puerto TCP (`127.0.0.1:9000` o `php:9000`) es obligatorio cuando se ejecutan en contenedores o servidores distintos.

### ¿Por qué vuelve el error 502 después de un `apt upgrade`?
Al actualizar de versión menor o mayor (por ejemplo de PHP 8.2 a 8.3), el sistema crea un nuevo socket con el número de versión actualizado mientras el virtual host de Nginx sigue apuntando al archivo `.sock` anterior.

## 🛡️ Consejo de Prevención
* Al actualizar la versión de PHP en el servidor (ej. de PHP 8.1 a 8.3), recuerda actualizar la ruta `fastcgi_pass` en Nginx, de lo contrario volverá el error 502.
