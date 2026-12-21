---
title: Error Certbot 'Failed authorization procedure (http-01)'
description: >-
  ¿Let's Encrypt / Certbot no puede generar tu certificado SSL por fallo en la
  prueba HTTP-01? Aprende a solucionar los bloqueos de puerto y Nginx.
category: Sistemas y Servidores
tags:
  - Certbot
  - SSL
  - Nginx
  - Apache
  - Sysadmin
readTime: 3 min
date: '2026-08-03'
---
El error **`Certbot: Failed authorization procedure. domain.com (http-01): fetching http://domain.com/.well-known/acme-challenge/...: Connection refused / Timeout`** ocurre al intentar emitir o renovar un certificado SSL gratuito de Let's Encrypt cuando los servidores de validación de Let's Encrypt no pueden acceder al archivo de prueba temporal generado en tu servidor web.

## Diagnóstico Rápido
| Causa | Solución |
|---|---|
| **Puerto 80 bloqueado por firewall o servidor web mal configurado** | Abrir el puerto 80 en el firewall: `ufw allow 80/tcp` |
| **Ruta del desafío .well-known/acme-challenge inaccesible** | Verificar que el directorio raíz `root` coincida exactamente en Nginx/Apache |

## Cómo solucionar el error de autorización HTTP-01 paso a paso

### Paso 1: Comprobar el bloqueo del puerto 80 (HTTP)
Let's Encrypt exige obligatoriamente que el **puerto 80** esté abierto y accesible desde internet para completar la validación `http-01`, incluso aunque estés configurando una redirección hacia HTTPS (puerto 443).

1. **Verificar firewall interno UFW / Firewalld:**
   ```bash
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw reload
   ```
2. **Verificar Security Groups en la nube (AWS / Cloud / Proxmox):**
   Asegúrate de que las reglas de entrada (*Inbound Rules*) de tu VPS autoricen el tráfico del puerto `80` para cualquier IP (`0.0.0.0/0`).

### Paso 2: Configurar la ruta de validación en Nginx
Si tienes Nginx activo, la directiva del bloque de servidor debe permitir el acceso a la carpeta oculta `.well-known/acme-challenge/`:

Abre tu archivo de configuración en `/etc/nginx/sites-available/tudominio.conf`:
```nginx
server {
    listen 80;
    server_name tudominio.com www.tudominio.com;

    location /.well-known/acme-challenge/ {
        root /var/www/html;
        allow all;
    }

    location / {
        return 301 https://$host$request_uri;
    }
}
```
Verifica y reinicia Nginx:
```bash
sudo nginx -t && sudo systemctl restart nginx
```

### Paso 3: Renovar certificados en Modo Standalone
Si el servidor web tiene configuraciones complejas que interfieren con la ruta, utiliza el plugin `standalone` de Certbot apagando momentáneamente tu servidor web:

```bash
# 1. Detener el servidor web
sudo systemctl stop nginx || sudo systemctl stop apache2

# 2. Ejecutar Certbot Standalone
sudo certbot certonly --standalone -d tudominio.com -d www.tudominio.com

# 3. Volver a iniciar el servidor web
sudo systemctl start nginx || sudo systemctl start apache2
```

## Verificación de Conectividad y Casos con Cloudflare / CDN

Antes de reintentar la emisión con Certbot, comprueba desde el propio servidor que el dominio resuelve a la IP pública correcta y que el puerto `80` está escuchando en el socket esperado:

```bash
dig +short A tudominio.com
sudo ss -tulpn | grep ':80'
curl -I http://tudominio.com/.well-known/acme-challenge/test
```

Si tu dominio está detrás de **Cloudflare Proxy** (nube naranja activada) y tienes configurada la opción SSL/TLS en modo *"Strict"* o redirección automática *"Always Use HTTPS"* en Cloudflare, el desafío `http-01` puede fallar si el servidor de origen todavía no posee un certificado válido o bloquea peticiones HTTP en el puerto `80`. En ese escenario tienes dos alternativas limpias: pausar temporalmente el proxy de Cloudflare durante la primera emisión o utilizar el desafío `dns-01` mediante el plugin `python3-certbot-dns-cloudflare`, que valida el dominio por registro TXT sin necesitar el puerto `80` abierto.

## Preguntas Frecuentes

### ¿Puedo emitir un certificado Let's Encrypt con el puerto 80 cerrado permanentemente?
No con el método `http-01`, ya que Let's Encrypt inicia siempre la validación sobre `http://` en el puerto `80` por diseño de protocolo. Si necesitas mantener el puerto `80` cerrado, usa validación `dns-01` con el plugin DNS de tu proveedor.

### ¿Por qué falla Certbot si ya tengo Nginx redirigiendo todo a HTTPS?
Certbot sigue las redirecciones `301` hacia HTTPS, pero si el servidor responde con un certificado caducado o con un `root` distinto en el bloque `server` del puerto `443`, el archivo temporal en `.well-known/acme-challenge/` devolverá `404 Not Found`.

## Consejo de Prevención
* Utiliza la opción `--webroot` en renovaciones automáticas de Certbot para evitar interrumpir la ejecución de tu servidor web Nginx o Apache.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Cómo diagnosticar y reparar el error 502 Bad Gateway en Nginx reverse proxy](/articulos/error-bad-gateway-502-nginx-upstream.html)
- Guía relacionada: [Error 522 Cloudflare Connection Timed Out en Nginx y UFW](/articulos/error-cloudflare-522-connection-timed-out-nginx-ufw.html)
- Guía relacionada: [¿Por qué no se ejecuta mi tarea de Cron? Diagnóstico paso a paso](/articulos/error-cron-job-not-running.html)
- Documentación oficial: [Tipos de desafío en Let's Encrypt](https://letsencrypt.org/docs/challenge-types/)
- Documentación oficial: [Documentación oficial de Certbot (EFF)](https://eff-certbot.readthedocs.io/en/stable/)
