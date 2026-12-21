---
title: Parpadeo y Stuttering con NVIDIA en Wayland (Linux Gaming)
description: >-
  ¿Tus juegos sufren parpadeos (flickering) o lag en KDE, Hyprland o GNOME con
  tarjetas NVIDIA en Wayland? Activa Explicit Sync y optimiza controladores.
category: Gaming Tech
tags:
  - NVIDIA
  - Wayland
  - Gaming
  - Linux
readTime: 3 min
date: '2026-08-03'
---
El **parpadeo visual (*flickering*), tartamudeo (*stuttering*) o desincronización de cuadros** al jugar en sistemas Linux con tarjetas gráficas **NVIDIA bajo entornos Wayland** (KDE Plasma 6, Hyprland, GNOME) se debe a la desincronización entre el búfer de renderizado del controlador y el compositor de ventanas.

## Diagnóstico Rápido
| Causa | Solución |
|---|---|
| **Falta de soporte de Explicit Sync en controladores Nvidia anteriores a la serie 555** | Actualizar los controladores propietarios de Nvidia a la versión 555.58 o superior |
| **Desincronización de fotogramas entre XWayland y el servidor Wayland** | Habilitar la bandera de sincronización explícita en el archivo de configuración del compositor |

## Cómo corregir el rendimiento de NVIDIA en Wayland paso a paso

### Paso 1: Verificar e instalar controladores NVIDIA 555+ (Explicit Sync)
La causa raíz histórica del lag en NVIDIA/Wayland se solucionó con el protocolo de **Sincronización Explícita (Explicit Sync)** disponible a partir de la versión **555** de los controladores propietarios.

* **En CachyOS / Arch Linux:**
  ```bash
  sudo pacman -Syu nvidia-dkms nvidia-utils
  ```
* **En Ubuntu 24.04 / Pop!_OS:**
  ```bash
  sudo ubuntu-drivers install
  ```

### Paso 2: Activar el Modo KMS Directo (nvidia-drm.modeset=1)
Es obligatorio que el módulo del núcleo cargue la gestión de modos directos (*DRM modeset*):

Abre el archivo de configuración del cargador de arranque en `/etc/default/grub` o `/boot/loader/entries/`:
```bash
sudo nano /etc/default/grub
```
Añade dentro de `GRUB_CMDLINE_LINUX_DEFAULT`:
```plaintext
nvidia-drm.modeset=1 nvidia-drm.fbdev=1
```
Actualiza GRUB:
```bash
# En Ubuntu / Debian / Fedora
sudo update-grub

# En Arch Linux
sudo grub-mkconfig -o /boot/grub/grub.cfg
```

### Paso 3: Configurar variables de entorno para compositores Wayland
Edita el archivo global de variables de entorno:
```bash
sudo nano /etc/environment
```
Añade las siguientes directivas para forzar a las aplicaciones a utilizar la aceleración de hardware de NVIDIA:
```bash
GBM_BACKEND=nvidia-drm
__GLX_VENDOR_LIBRARY_NAME=nvidia
ELECTRON_OZONE_PLATFORM_HINT=wayland
LIBVA_DRIVER_NAME=nvidia
```

## Verificación de Explicit Sync y Diagnóstico en Wayland

Tras reiniciar el sistema con las nuevas banderas del kernel y variables de entorno, confirma que DRM KMS está activo y que el protocolo de sincronización explícita está disponible en la sesión Wayland:

```bash
sudo cat /sys/module/nvidia_drm/parameters/modeset
nvidia-smi --query-gpu=driver_version --format=csv,noheader
wayland-info 2>/dev/null | grep -i sync || true
```

El parámetro `modeset` debe devolver exactamente `Y` (si devuelve `N`, revisa la línea del kernel en `/proc/cmdline` para confirmar que `nvidia-drm.modeset=1` se cargó correctamente en GRUB o systemd-boot). En juegos ejecutados mediante Proton bajo XWayland (como títulos antiguos DirectX 9/11 o lanzadores de terceros), también necesitas que tu versión de `xwayland` sea `24.1` o superior para que el protocolo `linux-drm-syncobj-v1` funcione de extremo a extremo y elimine el ordenamiento invertido de fotogramas.

Si usas múltiples monitores con tasas de refresco mixtas (por ejemplo 144 Hz y 60 Hz) en KDE Plasma 6 o Hyprland, evita habilitar el modo de composición forzada de X11 y deja que el compositor Wayland gestione VRR/Adaptive Sync de forma nativa.

## Preguntas Frecuentes

### ¿Qué versión mínima de driver NVIDIA y compositor necesito para Explicit Sync?
Necesitas drivers propietarios NVIDIA `555.58` o superiores, `xorg-xwayland` `24.1+` y un compositor compatible como KDE Plasma `6.1+`, GNOME `46.1+` o Hyprland `0.40+`.

### ¿Es seguro activar `nvidia-drm.fbdev=1` en portátiles híbridos (Intel/AMD + NVIDIA)?
Sí en kernels `6.8+` y drivers `555+`, aunque si notas pantalla negra en tty al arrancar en portátiles Optimus antiguos, prueba mantener `nvidia-drm.modeset=1` y retirar temporalmente `nvidia-drm.fbdev=1`.

## Consejo de Prevención y Juegos en Steam
* En las opciones de lanzamiento de juegos de Steam en Wayland, puedes desactivar VSync interno si usas G-Sync / FreeSync activado en la pantalla.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Cómo solucionar problemas de cursor desalineado y escalado en juegos con Proton en Wayland](/articulos/error-proton-wayland-fractional-scaling-mouse-cursor.html)
- Guía relacionada: [Solución Error Nvidia NVML: Driver/library version mismatch en Linux](/articulos/error-nvidia-nvml-driver-library-version-mismatch.html)
- Guía relacionada: [Cómo solucionar la pantalla negra en OBS Studio bajo Wayland y PipeWire](/articulos/error-wayland-obs-studio-screen-black-pipewire.html)
- Documentación oficial: [Arch Wiki: NVIDIA](https://wiki.archlinux.org/title/NVIDIA)
- Documentación oficial: [Arch Wiki: Wayland](https://wiki.archlinux.org/title/Wayland)
