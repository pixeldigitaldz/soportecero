---
title: Cómo solucionar el crasheo VK_ERROR_DEVICE_LOST en juegos Vulkan y Proton
description: >-
  Guía técnica para corregir el error VK_ERROR_DEVICE_LOST en juegos que usan
  Vulkan, DXVK o Steam Proton en Linux y Windows.
category: Gaming Tech
tags:
  - Vulkan
  - Gaming
  - Proton
readTime: 4 min
date: '2026-07-27'
---
El error `VK_ERROR_DEVICE_LOST` (-4) en la API gráfica Vulkan indica que la unidad de procesamiento gráfico (GPU) ha dejado de responder al controlador del sistema o ha experimentado un reinicio de contexto (*GPU Hang / TDR*). En entornos de juegos en Linux a través de Steam Proton o Wine, así como en ejecuciones nativas de Vulkan, este fallo detiene abruptamente el renderizado y cierra el juego.

## Diagnóstico Rápido

| Causa | Solución |
|---|---|
| **El juego se congela y se cierra con el popup o log `VK_ERROR_DEVICE_LOST`**: *GPU Hang* o activación del timeout TDR por sobrecalentamiento u overclocking inestable | Restablecer frecuencias de GPU al valor de fábrica y aumentar el tiempo de espera TDR |
| **Crasheos esporádicos en Proton al cargar áreas pesadas o activar Ray Tracing**: Incompatibilidad en la caché de shaders de DXVK/VKD3D o asignación excesiva de VRAM | Limpiar la caché de shaders y ajustar variables de entorno de DXVK/VKD3D |
| **Fallo inmediato al iniciar títulos Vulkan/DX12 en tarjetas AMD o NVIDIA**: Controlador de GPU obsoleto o capa *Vulkan implicit layer* conflictiva | Actualizar controladores (Mesa RADV / NVIDIA) y desactivar capas secundarias de trazado |

## Cómo solucionar el error paso a paso

### Paso 1: Limpiar la caché de Shaders de DXVK y Steam Proton
Una caché de shaders corrupta es una de las causas más frecuentes de cuelgues del dispositivo gráfico. Elimina los datos temporales del juego para forzar su regeneración limpia:

```bash
# Eliminar la caché de shaders de Steam para un juego específico o global
rm -rf ~/.steam/steam/steamapps/shadercache/*

# Desactivar temporalmente la compilación previa en DXVK si el error persiste
export DXVK_STATE_CACHE=0
```

### Paso 2: Configurar parámetros de lanzamiento en Steam Proton
Para juegos de DirectX 11 o DirectX 12 traducidos a Vulkan mediante DXVK o VKD3D-Proton, agrega parámetros de compatibilidad en las opciones de lanzamiento del juego (*Propiedades > Parámetros de lanzamiento*):

```bash
# Para GPUs NVIDIA (evita el ocultamiento de la GPU y ajusta la API)
PROTON_HIDE_NVIDIA_GPU=0 PROTON_ENABLE_NVAPI=1 %command%

# Para GPUs AMD Radeon (fuerza el uso del compilador ACO en Mesa y evita sobreasignación)
RADV_PERFTEST=aco VKD3D_CONFIG=dxr11 %command%
```

### Paso 3: Ajustar el tiempo de espera del controlador (GPU Recovery & TDR)
Si la GPU tarda más de lo esperado en completar una ráfaga de renderizado, el sistema operativo asume que la tarjeta colapsó y la reinicia.

En **Linux (Kernel AMDGPU / NVIDIA)**, activa la recuperación automática de la GPU modificando los parámetros del kernel o agregando la variable de energía:
```bash
# Verificar estado de recuperación de la GPU AMD
cat /sys/class/drm/card0/device/gpu_recovery

# Si usas controlador NVIDIA, deshabilita perfiles de energía agresivos
nvidia-smi -pm 1
nvidia-smi --auto-boost-default=0
```

En **Windows**, ajusta las claves de registro del mecanismo *Timeout Detection and Recovery* (TDR):
```reg
Windows Registry Editor Version 5.00

[HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Control\GraphicsDrivers]
"TdrDelay"=dword:0000000a
"TdrDdiDelay"=dword:0000000a
```
*(Esto incrementa el margen de espera de la GPU a 10 segundos antes de forzar el reinicio de los controladores).*

## Diagnóstico en Logs del Kernel y Confirmación de Causa Raíz

Antes de modificar frecuencias o registros del sistema, identifica si el cierre proviene de un *GPU hang* real del controlador, un agotamiento de memoria VRAM o una capa Vulkan incompatible revisando los logs inmediatamente posteriores al fallo:

```bash
# Linux: errores del controlador AMDGPU o NVIDIA en el arranque actual
sudo journalctl -k -b --no-pager | grep -iE 'amdgpu|nvidia|xid|ring.*timeout|gpu reset|oom' | tail -n 30

# Verificar capas Vulkan implícitas instaladas que pueden colisionar con Proton
vulkaninfo --summary 2>/dev/null | grep -iE 'GPU|driver|apiVersion'
ls -la /usr/share/vulkan/implicit_layer.d/ ~/.local/share/vulkan/implicit_layer.d/ 2>/dev/null
```

Si en el registro del kernel aparece `ring gfx timeout` en AMD o errores `NVRM: Xid` (por ejemplo Xid 13, 31 o 79) en NVIDIA, se trata de una caída real de la canalización gráfica o del suministro eléctrico/PCIe, no de la caché de shaders. En esos casos, prueba desactivar temporalmente `MangoHud`, `vkBasalt` u overlays de captura con `MANGOHUD=0 DISABLE_VKBASALT=1 %command%` y limita la tasa de cuadros para comprobar si el pico de consumo o temperatura provoca el reinicio.

## Preguntas Frecuentes

### ¿Borrar la carpeta `shadercache` elimina mis partidas guardadas?
No. Las partidas guardadas de Proton viven en `compatdata/<APPID>/pfx` (o en Steam Cloud). La carpeta `shadercache` solo almacena shaders compilados que Steam y DXVK reconstruyen automáticamente.

### ¿Qué significa que `VK_ERROR_DEVICE_LOST` ocurra únicamente con Ray Tracing activado?
VKD3D-Proton utiliza extensiones Vulkan de trazado de rayos muy exigentes en VRAM y controladores. Prueba desactivar Ray Tracing en el juego o retirar `VKD3D_CONFIG=dxr11` y actualizar Mesa/NVIDIA antes de atribuirlo a fallo de hardware.

## Consejos de Prevención

Prácticas de seguridad recomendadas:
- **Evita Overclocks e Undervolts Inestables**: Vulkan utiliza la arquitectura del chip gráfico de forma mucho más directa que DirectX 11. Perfiles de voltaje que parecen estables en pruebas sintéticas pueden causar un `VK_ERROR_DEVICE_LOST` instantáneo bajo carga de Vulkan.
- **Mantén los controladores gráficos al día**: Si usas Linux con GPU AMD o Intel, asegúrate de contar con versiones recientes de la pila gráfica Mesa (`mesa-vulkan-drivers` / `vulkan-radeon`).
- **Monitorea el consumo de VRAM**: Superar el límite físico de memoria de la tarjeta de video puede forzar la caída del buffer en Vulkan. Reduce la calidad de las texturas en las opciones gráficas del juego si el error ocurre tras largas sesiones de juego.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Cómo solucionar el error [drm:amdgpu_job_timedout] y congelamientos de GPU en Linux](/articulos/solucion-crasheo-gpu-hang-amdgpu-linux.html)
- Guía relacionada: [Optimización Profunda de Latencia y Frametime en Linux: Configuración de Parámetros del Kernel (sysctl), ZRAM con Zstd y Variables Proton/Vulkan](/articulos/optimizacion-avanzada-linux-gaming-frametime-kernel-gamemode-zram.html)
- Guía relacionada: [Solución Error Nvidia NVML: Driver/library version mismatch en Linux](/articulos/error-nvidia-nvml-driver-library-version-mismatch.html)
- Documentación oficial: [Repositorio oficial de DXVK](https://github.com/doitsujin/dxvk)
- Documentación oficial: [Repositorio oficial de VKD3D-Proton](https://github.com/HansKristian-Work/vkd3d-proton)
