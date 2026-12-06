---
title: cloud-init Retarda el Arranque en Proxmox / Ubuntu Server
description: >-
  ¿Tu máquina virtual Proxmox o Ubuntu Server tarda minutos en arrancar por
  'cloud-init waiting for network config'? Solución paso a paso.
category: Sistemas y Servidores
tags:
  - Proxmox
  - Cloud-Init
  - Ubuntu
  - Sysadmin
readTime: 3 min
date: '2026-08-03'
---
El mensaje **`cloud-init: waiting for network config`** o la demora de 2 a 5 minutos en la pantalla de inicio de máquinas virtuales Ubuntu Server en **Proxmox VE, KVM o AWS** ocurre cuando la suite de inicialización `cloud-init` intenta consultar servicios DHCP o metadatos de red en interfaces secundarias no configuradas.

## Diagnóstico Rápido
| Causa | Solución |
|---|---|
| **Proceso cloud-init esperando respuestas de la red durante el arranque de la VM** | Desactivar la búsqueda de metadatos de red innecesarios en `/etc/cloud/cloud.cfg` |
| **Servicios de cloud-init demorando el inicio de systemd** | Deshabilitar módulos no utilizados: `systemctl disable cloud-init` |

## 🚀 Cómo solucionar la lentitud de inicio por cloud-init paso a paso

### Paso 1: Identificar el servicio bloqueante durante el arranque
Comprueba los tiempos de inicialización del sistema usando `systemd-analyze`:

```bash
systemd-analyze blame | grep cloud-init
```
Si la salida muestra `cloud-init-local.service` o `cloud-config.service` consumiendo más de 60 segundos, `cloud-init` está esperando respuestas de red inexistentes.

### Paso 2: Desactivar cloud-init tras la instalación inicial
En entornos donde la VM ya fue provisionada con IP estática o hostname fijo y no requiere reconfiguraciones continuas, desactiva la suite por completo:

```bash
# Crear el archivo indicador de desactivacion permanente
sudo touch /etc/cloud/cloud-init.disabled

# Detener y deshabilitar los servicios de systemd
sudo systemctl disable cloud-init.service
sudo systemctl disable cloud-init-local.service
sudo systemctl disable cloud-config.service
sudo systemctl disable cloud-final.service
```

### Paso 3: Optimizar Netplan en Ubuntu Server
Si utilizas **Netplan** (sistema de red predeterminado en Ubuntu Server), asegúrate de que la interfaz principal no bloquee la secuencia de booteo si DHCP tarda en responder:

Abre el archivo de red en `/etc/netplan/`:
```bash
sudo nano /etc/netplan/50-cloud-init.yaml
```
Añade el parámetro `optional: true` debajo de la interfaz:
```yaml
network:
  version: 2
  ethernets:
    eth0:
      dhcp4: true
      optional: true
```
Aplica la configuración con:
```bash
sudo netplan apply
```

## Verificación del Tiempo de Arranque y Casos Cloud

Tras desactivar `cloud-init` o marcar la interfaz secundaria como opcional en Netplan, reinicia la máquina virtual y mide la mejora real en el arranque:

```bash
systemd-analyze
systemd-analyze critical-chain
```

Un tiempo total saludable en una VM Ubuntu Server sobre SSD/NVMe suele bajar de 120–180 segundos a menos de 10–15 segundos. Si sigues observando demoras en `systemd-networkd-wait-online.service`, puedes limitarlo con un timeout explícito (por ejemplo `--timeout=5`) editando su unidad drop-in con `sudo systemctl edit systemd-networkd-wait-online.service` o deshabilitándolo si tus servicios no dependen de que todas las interfaces secundarias levanten antes del login.

En entornos donde necesites conservar `cloud-init` activo (por ejemplo para clonar máquinas automáticamente en Proxmox con distintos hostnames y claves SSH), no crees `/etc/cloud/cloud-init.disabled`. En su lugar, limita los *datasources* en `/etc/cloud/cloud.cfg.d/99_pve.cfg` dejando únicamente `datasource_list: [ NoCloud, ConfigDrive ]` para evitar que pierda minutos consultando servidores de metadatos de AWS/OpenStack inexistentes.

## Preguntas Frecuentes

### ¿Desactivar `cloud-init` rompe la red o el acceso SSH de la VM?
No, siempre y cuando tu configuración de Netplan (`/etc/netplan/*.yaml`) y tus claves en `~/.ssh/authorized_keys` ya existan en disco. Solo dejarán de aplicarse cambios enviados desde la pestaña Cloud-Init de Proxmox en futuros reinicios.

### ¿Qué pasa si tengo dos interfaces de red (`eth0` y `eth1`) y solo una tiene cable o DHCP?
Si `eth1` no tiene `optional: true` en Netplan, `systemd-networkd-wait-online` bloqueará el arranque hasta agotar el timeout de 120 segundos esperando una IP por DHCP en esa segunda interfaz.

## 🛡️ Consejo de Prevención
* En plantillas de Proxmox (*Templates*), configura correctamente la pestaña **Cloud-Init** asignando IP y gateway estáticos antes de convertir la VM en plantilla.
