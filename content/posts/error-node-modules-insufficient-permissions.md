---
title: >-
  Solución a errores de permisos insuficientes al instalar paquetes globales con
  NPM
description: >-
  Evita el uso peligroso de sudo al instalar dependencias de Node.js
  reconfigurando NPM para guardar paquetes en tu directorio de usuario.
category: Web y Código
tags:
  - NPM
  - NodeJS
  - Linux
readTime: 3 min
date: '2026-06-27'
---
El error de permisos insuficientes (`EACCES: permission denied`) al intentar instalar paquetes de Node.js de manera global (con el comando `npm install -g`) ocurre porque el directorio predeterminado de NPM (`/usr/local/lib/node_modules/`) es propiedad exclusiva del usuario root del sistema de archivos de tu sistema operativo.

## Diagnóstico Rápido
| Causa | Solución |
|---|---|
| **Directorio node_modules perteneciendo al usuario root debido a uso previo de sudo** | Restablecer la propiedad del directorio: `sudo chown -R $USER:$USER node_modules` |
| **Caché de NPM con permisos restrictivos** | Limpiar y reparar la caché global: `npm cache clean --force` |

## Cómo solucionar el error paso a paso

### Paso 1: Configurar una ruta de instalación local para NPM
No debes usar `sudo` para instalar paquetes globales, ya que esto puede permitir la ejecución de scripts maliciosos con privilegios de root. En su lugar, configura un directorio local en tu carpeta personal:
```bash
# Crear la carpeta de instalación en tu directorio de usuario
mkdir -p ~/.npm-global

# Indicar a NPM que use esta ruta para los paquetes globales
npm config set prefix '~/.npm-global'
```

### Paso 2: Exportar la nueva ruta a tu entorno de terminal
Para poder ejecutar los binarios instalados desde cualquier parte, agrega el nuevo directorio a tu variable `PATH`:
```bash
# Agregar la línea de exportación a tu perfil de shell (.bashrc o .zshrc)
echo 'export PATH=~/.npm-global/bin:$PATH' >> ~/.bashrc

# Recargar la configuración del shell actual en memoria
source ~/.bashrc
```

### Paso 3: Probar la instalación limpia sin privilegios de root
Instala cualquier herramienta global (por ejemplo, el CLI de Firebase) para confirmar que ya no requieres utilizar `sudo`:
```bash
npm install -g firebase-tools
```

## Verificación de Rutas y Casos en Proyectos Locales

Confirma que la configuración quedó persistida y que los binarios globales se resuelven desde tu carpeta de usuario:

```bash
npm config get prefix
echo $PATH | tr ':' '\n' | grep npm-global
```

Si el error `EACCES` no ocurre al instalar paquetes globales sino dentro de la carpeta `node_modules` de un proyecto específico, significa que en algún momento ejecutaste `sudo npm install` dentro del repositorio y los archivos locales quedaron con propietario `root`. Para repararlo sin reinstalar todo el sistema, ejecuta `sudo chown -R $(id -u):$(id -g) node_modules package-lock.json` en la raíz del proyecto, borra la carpeta bloqueada con `rm -rf node_modules` y vuelve a ejecutar `npm ci` o `npm install` con tu usuario normal.

Asimismo, si trabajas dentro de WSL2 en Windows o sobre volúmenes montados con Docker, asegúrate de que el proyecto esté en el sistema de archivos nativo Linux (`/home/...`) y no en `/mnt/c/`, donde la traducción de permisos NTFS suele causar fallos en enlaces simbólicos de `node_modules/.bin`.

## Preguntas Frecuentes

### ¿Qué diferencia hay entre corregir `~/.npm-global` y usar `nvm`?
Reconfigurar `prefix` en `~/.npm-global` resuelve el problema en instalaciones de Node.js del sistema (`apt`, `pacman`, `brew`), mientras que `nvm` aísla por completo tanto los binarios de Node como los paquetes globales por versión dentro de `~/.nvm`.

### ¿Por qué falla también `npx` con errores de permisos?
Porque `npx` descarga paquetes temporales dentro de `~/.npm/_npx`. Si esa carpeta se creó con `sudo`, cualquier invocación posterior de `npx` fallará hasta ejecutar `sudo chown -R $USER:$USER ~/.npm`.

## Consejo de Prevención

Prácticas de seguridad recomendadas:
- Evita forzar la instalación de dependencias de desarrollo utilizando el comando `sudo npm install`. Al usar la cuenta de superusuario en repositorios de Node.js, otorgas permisos de control total a cualquier script post-instalación de paquetes externos de terceros, lo que expone tus archivos de configuración y credenciales a vulnerabilidades de robo de información o inyección de malware en tus entornos de trabajo.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Cómo solucionar errores de compilación nativa con node-gyp al instalar paquetes NPM](/articulos/error-npm-install-failed-node-gyp.html)
- Guía relacionada: [Error JavaScript Heap Out of Memory en Node.js, Vite y Next.js](/articulos/error-javascript-heap-out-of-memory-nodejs-build.html)
- Guía relacionada: [Solución Error Git fatal detected dubious ownership in repository (safe.directory)](/articulos/error-git-detected-dubious-ownership-safe-directory.html)
- Documentación oficial: [Guía oficial de npm: resolving EACCES permissions](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally)
