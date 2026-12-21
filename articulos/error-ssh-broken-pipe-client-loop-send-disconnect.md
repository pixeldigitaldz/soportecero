---
title: "Solución Error SSH client_loop: send disconnect: Broken pipe en Linux"
description: >-
  Cómo solucionar el error client_loop: send disconnect: Broken pipe y Write failed: Broken pipe en SSH con ServerAliveInterval, ClientAliveInterval y tmux.
category: Sistemas y Servidores
tags:
  - SSH
  - Linux
  - Redes
  - Systemd
  - DevOps
readTime: 6 min
date: '2026-12-14'
---

El error **`client_loop: send disconnect: Broken pipe`** (o **`packet_write_wait: Connection to <IP> port 22: Broken pipe`** y **`Write failed: Broken pipe`** en OpenSSH antiguo) aparece cuando tu sesión SSH ya autenticada se congela tras unos minutos sin tráfico y se cierra al pulsar una tecla. Ocurre porque un router NAT, cortafuegos con estado o el CGNAT de tu operador eliminó la conexión TCP silenciosa de su tabla y tu sistema intenta escribir en un *socket* ya descartado.

## Diagnóstico Rápido

| Causa | Solución |
|---|---|
| **Router NAT o firewall expira sesiones TCP inactivas** | Activar `ServerAliveInterval 60` y `ServerAliveCountMax 3` en `~/.ssh/config` |
| **El demonio `sshd` cierra clientes sin tráfico cifrado** | Definir `ClientAliveInterval 60` y `ClientAliveCountMax 3` en `/etc/ssh/sshd_config.d/` |
| **Microcortes en Wi-Fi o VPN activan sondas TCP agresivas** | Probar `TCPKeepAlive no` junto a `ServerAliveInterval 30` en el cliente |
| **Permisos laxos hacen que SSH ignore `~/.ssh/config`** | Restringir permisos con `chmod 600 ~/.ssh/config` y `chmod 700 ~/.ssh` |
| **Cortes físicos o cambio de IP abortan tareas largas** | Lanzar procesos críticos dentro de `tmux` y habilitar `ControlPersist` |

---

## Por Qué Ocurre `Broken pipe` en Sesiones SSH Activas

Cuando dejas una terminal SSH abierta sin pulsar teclas, no circula ningún paquete por la red. En ese silencio, los cortafuegos con seguimiento de conexiones (`conntrack` en Linux o el NAT del router) expiran la entrada tras varios minutos de inactividad y la borran sin enviar un paquete `TCP RST` ni `FIN`. Tu equipo sigue viendo la sesión abierta hasta que envías un carácter: el kernel intenta escribir en el *socket*, falla con `EPIPE` y OpenSSH muestra `client_loop: send disconnect: Broken pipe`.

Conviene distinguir dos mecanismos que suelen confundirse en producción:

1. **`ServerAliveInterval` frente a `TCPKeepAlive`:** `ServerAliveInterval` envía un paquete nulo cifrado dentro del túnel SSH (`keepalive@openssh.com`), manteniendo viva la tabla NAT de los routers intermedios. En cambio, `TCPKeepAlive` usa sondas TCP sin cifrar gestionadas por el kernel: sobre Wi-Fi inestable o datos móviles, perder dos o tres ACKs provoca que `TCPKeepAlive yes` cierre una sesión que habría seguido funcionando.
2. **Semántica de `ClientAliveCountMax` en OpenSSH:** Desde OpenSSH 8.2, configurar `ClientAliveCountMax 0` en el servidor desactiva la desconexión por inactividad (en versiones previas a la 8.2 cortaba al primer intervalo). Para limpiar clientes realmente caídos sin expulsar sesiones activas, usa `ClientAliveCountMax 3` junto a `ClientAliveInterval 60`.

---

## Solución Paso a Paso en Cliente y Servidor Linux

### Paso 1: Verificar el canal con una prueba directa y modo verbose

Antes de editar archivos permanentes, fuerza el envío de *keepalives* desde la línea de comandos para confirmar si el corte desaparece:

```bash
ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=3 usuario@ip-del-servidor
```

Si la caída persiste, abre una sesión en modo depuración para observar el tráfico de control:

```bash
ssh -vvv -o ServerAliveInterval=15 usuario@ip-del-servidor
```

Cuando el túnel responde sin bloqueos, la salida muestra el intercambio periódico:

```text
debug3: send packet: type 80
debug3: receive packet: type 82
```

La ausencia de paquetes `type 82` o el mensaje `Connection reset by peer` confirma que un firewall o el propio servidor cerró la conexión antes del `Broken pipe`.

### Paso 2: Configurar `ServerAliveInterval` en el cliente (`~/.ssh/config`)

Haz permanente la regla en `~/.ssh/config` (el bloque `Host *` al final actúa como valor por defecto para cualquier servidor que no tenga otra directiva previa):

```bash
mkdir -p ~/.ssh && chmod 700 ~/.ssh
cat <<'EOF' >> ~/.ssh/config

Host *
    ServerAliveInterval 60
    ServerAliveCountMax 3
    TCPKeepAlive yes
EOF
chmod 600 ~/.ssh/config
```

Así tu cliente envía una sonda cada 60 segundos sin actividad y solo cierra tras tres minutos consecutivos sin respuesta. Si trabajas desde VPN corporativa o enlace móvil con microcortes, cambia `TCPKeepAlive yes` a `TCPKeepAlive no` para que solo gobierne el túnel cifrado. Vigila los permisos: si `~/.ssh/config` queda legible para otros usuarios (`0644`), OpenSSH lo rechazará con `Bad owner or permissions on ~/.ssh/config`.

### Paso 3: Aplicar `ClientAliveInterval` en el servidor (`sshd`)

Si administras el servidor Linux y quieres cubrir a todos los usuarios sin depender de su equipo local, configura el demonio `sshd`. En Ubuntu 22.04/24.04 y Debian 12 utiliza un archivo *drop-in* en `/etc/ssh/sshd_config.d/`:

```bash
sudo tee /etc/ssh/sshd_config.d/99-keepalive.conf <<'EOF'
ClientAliveInterval 60
ClientAliveCountMax 3
EOF
```

En Arch Linux, CachyOS o sistemas sin `Include /etc/ssh/sshd_config.d/*.conf` activo en `/etc/ssh/sshd_config`, añade esas dos líneas al final del archivo principal. Valida la sintaxis antes de recargar el demonio y verifica los valores efectivos en memoria con `sshd -T`:

```bash
sudo sshd -t
sudo systemctl reload ssh 2>/dev/null || sudo systemctl reload sshd
sudo sshd -T | grep -E 'clientalive|tcpkeepalive'
```

Deberías obtener exactamente:

```text
clientaliveinterval 60
clientalivecountmax 3
tcpkeepalive yes
```

### Paso 4: Blindar tareas largas con `tmux` y `ControlPersist`

Ningún *keepalive* evita un corte si cambia tu IP pública o suspendes el portátil. Para actualizaciones (`apt upgrade`, `pacman -Syu`) o migraciones largas, ejecuta los comandos dentro de `tmux` en el servidor remoto:

```bash
sudo apt install -y tmux || sudo pacman -S --noconfirm tmux
tmux new -s mantenimiento
```

Si la red cae con `Broken pipe`, vuelve a conectarte y retoma la sesión intacta:

```bash
tmux attach -t mantenimiento
```

Para reutilizar una sola conexión TCP entre varias terminales locales al mismo host, añade multiplexación en `~/.ssh/config`:

```sshconfig
Host mi-servidor
    HostName 203.0.113.10
    User admin
    ControlMaster auto
    ControlPath ~/.ssh/cm-%r@%h:%p
    ControlPersist 10m
```

---

## Preguntas Frecuentes

### ¿Qué diferencia hay entre `ServerAliveInterval` y `ClientAliveInterval`?
`ServerAliveInterval` se configura en el cliente (`~/.ssh/config`) para consultar al servidor; `ClientAliveInterval` se define en `sshd` (`/etc/ssh/sshd_config.d/`) para consultar al cliente. Usar `60` segundos y `CountMax 3` en ambos lados evita desconexiones en cualquier dirección.

### ¿Por qué el error solo pasa en ciertas redes Wi-Fi o servidores en la nube?
Cada router NAT, CGNAT o cortafuegos aplica su propio límite de inactividad TCP (a menudo 120 o 300 segundos), mientras que en una red LAN directa la conexión puede permanecer silenciosa durante horas sin cerrarse.

### ¿`ServerAliveInterval 60` sobrecarga la red o el servidor?
No. Cada paquete `keepalive@openssh.com` consume unas decenas de bytes por minuto y se procesa en memoria. Tras aplicar los cambios, deja una sesión abierta 15 minutos sin tocar el teclado y comprueba que sigue respondiendo al instante.

---

## Consejo de Prevención

* Incluye `ServerAliveInterval 60` y `ServerAliveCountMax 3` en el bloque `Host *` de `~/.ssh/config` al configurar cualquier máquina nueva.
* Ejecuta siempre `sudo sshd -t` y `sudo sshd -T` tras modificar `sshd_config` para validar sintaxis y prioridad de archivos en `sshd_config.d/`.
* Trabaja dentro de `tmux` antes de aplicar reglas de firewall o actualizaciones de sistema para que un corte físico de red nunca aborte el proceso a mitad.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Cómo solucionar el error SSH Connection Refused (Puerto 22) en Linux](/articulos/error-ssh.html)
- Guía relacionada: [Error 522 Cloudflare Connection Timed Out en Nginx y UFW](/articulos/error-cloudflare-522-connection-timed-out-nginx-ufw.html)
- Guía relacionada: [Solución Error Too many open files en Linux, Systemd y Docker (ulimit y LimitNOFILE)](/articulos/error-linux-too-many-open-files-ulimit.html)
- Documentación oficial: [Manual oficial de ssh_config (OpenBSD)](https://man.openbsd.org/ssh_config)
- Documentación oficial: [Manual oficial de sshd_config (OpenBSD)](https://man.openbsd.org/sshd_config)
