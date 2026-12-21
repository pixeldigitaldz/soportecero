---
title: Cómo solucionar el error SSH Connection Refused (Puerto 22) en Linux
description: >-
  Aprende cómo solucionar el error SSH connection refused en el puerto 22 en
  Linux. Diagnóstico rápido de sshd caído, reglas de firewall ufw/iptables y
  puertos bloqueados.
category: Sistemas y Servidores
tags:
  - SSH
  - Linux
  - Firewall
readTime: 3 min
date: '2026-06-26'
---
El error **SSH Connection Refused** (o `connection refused ssh`) ocurre cuando tu cliente intenta conectarse a un servidor remoto, pero el puerto 22 rechaza la solicitud. Esto sucede principalmente porque el servicio **OpenSSH está detenido**, el **puerto SSH fue cambiado** o el **firewall (UFW/iptables)** bloquea el puerto 22.

## Diagnóstico Rápido
| Causa | Solución |
|---|---|
| **Servicio SSH (sshd) detenido en el servidor de destino** | Iniciar el servicio SSH: `sudo systemctl start sshd` |
| **Filtro de seguridad o puerto por defecto bloqueado** | Verificar conexión en el puerto asignado con `ssh -p PUERTO usuario@host` |

## Cómo solucionar el error SSH Connection Refused paso a paso

### Paso 1: Verificar el estado del servicio OpenSSH en el servidor
Si tienes acceso local o mediante la consola KVM / Web Console de tu VPS, comprueba si el demonio SSH está ejecutándose:
```bash
sudo systemctl status ssh || sudo systemctl status sshd
```
Si el estado es `inactive` o `dead`, inicialízalo y habilítalo para que inicie automáticamente con el sistema:
```bash
sudo systemctl enable --now ssh
```

### Paso 2: Comprobar el puerto SSH activo (Puerto 22 u otro)
Si el servicio está activo pero sigues recibiendo el error, revisa si se cambió el puerto 22 por defecto en el archivo de configuración:
```bash
sudo grep -i "Port" /etc/ssh/sshd_config
```
Si el archivo muestra un puerto alternativo (por ejemplo `Port 2222`), debes especificarlo en tu cliente SSH:
```bash
ssh usuario@tu-ip -p 2222
```

### Paso 3: Configurar reglas del Firewall (UFW / iptables / Firewalld)
Asegúrate de que el cortafuegos permita las conexiones entrantes en el puerto de SSH (puerto 22):
```bash
# Para UFW (Ubuntu / Debian)
sudo ufw allow ssh
sudo ufw reload

# Para Firewalld (RHEL / CentOS / AlmaLinux)
sudo firewall-cmd --permanent --add-service=ssh
sudo firewall-cmd --reload
```

## Verificación de Red Local, Puertos y Fail2Ban

Si tras confirmar que `sshd` está activo y el firewall local permite el puerto configurado el error `Connection refused` o `Connection timed out` persiste, realiza estas tres comprobaciones adicionales desde la consola del servidor y desde tu equipo cliente:

```bash
# 1. Confirmar en el servidor en qué IP y puerto está escuchando sshd
sudo ss -tulpn | grep sshd

# 2. Probar la conectividad TCP desde tu equipo cliente con detalle verbose
ssh -vvv -p 22 usuario@tu-ip-servidor
```

Si `ss -tulpn` muestra que `sshd` escucha únicamente en `127.0.0.1:22` o en una interfaz VPN específica, revisa la directiva `ListenAddress` dentro de `/etc/ssh/sshd_config` (y los archivos en `/etc/ssh/sshd_config.d/*.conf` en Ubuntu 22.04/24.04).

Asimismo, si tu servidor cuenta con **Fail2Ban** o **CrowdSec**, es muy habitual que múltiples intentos fallidos de contraseña bloqueen temporalmente tu propia IP pública devolviendo rechazo inmediato o timeout. Puedes comprobar si tu IP fue bloqueada con `sudo fail2ban-client status sshd` y desbloquearla con `sudo fail2ban-client set sshd unbanip TU_IP`.

## Preguntas Frecuentes

### ¿Qué diferencia hay entre `Connection refused` y `Connection timed out` en SSH?
`Connection refused` significa que el paquete llegó al servidor pero ningún servicio escuchaba en ese puerto (o el firewall respondió con rechazo activo `REJECT`). `Connection timed out` indica que los paquetes se están descartando silenciosamente (`DROP`) en un firewall intermedio, security group cloud o IP incorrecta.

### ¿Por qué en Ubuntu 24.04 el servicio se llama `ssh` y usa `ssh.socket`?
Ubuntu 24.04 utiliza *systemd socket activation* por defecto mediante `ssh.socket`. Si cambias el puerto en `/etc/ssh/sshd_config`, debes ejecutar `sudo systemctl daemon-reload && sudo systemctl restart ssh.socket` para que el nuevo puerto entre en vigor.

## Consejo de Prevención
Prácticas de seguridad recomendadas para SSH:
* No uses el puerto 22 por defecto en servidores de producción expuestos a internet.
* Deshabilita el acceso directo al usuario root modificando `/etc/ssh/sshd_config` (`PermitRootLogin no`).
* Configura la autenticación mediante Llaves SSH (`SSH Keys`) y deshabilita el acceso por contraseña.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Solución Error SSH client_loop: send disconnect: Broken pipe en Linux](/articulos/error-ssh-broken-pipe-client-loop-send-disconnect.html)
- Guía relacionada: [Error 522 Cloudflare Connection Timed Out en Nginx y UFW](/articulos/error-cloudflare-522-connection-timed-out-nginx-ufw.html)
- Guía relacionada: [Cómo solucionar la alta latencia y forzar conexión directa en Tailscale (evitar DERP)](/articulos/error-tailscale-derp-relay-direct-connection.html)
- Documentación oficial: [Manual oficial de sshd_config (OpenBSD)](https://man.openbsd.org/sshd_config)
- Documentación oficial: [Guía de firewall para Tailscale](https://tailscale.com/kb/1181/firewalls)
