---
title: Error 'invalid reference format' en Docker
description: >-
  ¿Recibes el error 'docker: invalid reference format' al ejecutar docker run o
  docker build? Aprende a corregir sintaxis de comillas y rutas.
category: Sistemas y Servidores
tags:
  - Docker
  - DevOps
  - Sysadmin
  - Linux
readTime: 3 min
date: '2026-08-18'
---
El error **`docker: invalid reference format`** (o `invalid reference format: repository name must be lowercase`) ocurre al ejecutar comandos `docker run`, `docker pull` o `docker build` cuando la sintaxis de los nombres de imagen, banderas de volumen (`-v`) o variables de entorno contiene comillas mal formateadas, espacios o letras mayúsculas.

## Diagnóstico Rápido
| Causa | Solución |
|---|---|
| **Error sintáctico en el nombre de la imagen o banderas del comando docker run** | Asegurar que el tag de la imagen esté en minúsculas y sin caracteres no válidos |
| **Rutas de volúmenes con espacios sin comillas en la sintaxis del comando** | Encerrar las rutas entre comillas dobles: `-v "/ruta local:/ruta contenedor"` |

## 🚀 Cómo solucionar el error invalid reference format paso a paso

### Paso 1: Usar nombres de imagen en minúsculas
Docker impone estrictamente que los nombres de los repositorios e imágenes estén escritos en letras minúsculas:

* ❌ **Incorrecto:** `docker run -d MiEmpresa/Backend:v1`
* ✅ **Correcto:** `docker run -d miempresa/backend:v1`

### Paso 2: Corregir el formateo de volúmenes según tu sistema operativo

El error suele generarse al intentar montar volúmenes del sistema operativo anfitrión usando comandos copiados de tutoriales diseñados para otra terminal:

* **En Linux / macOS (Bash o Zsh):**
  ```bash
  docker run -v $(pwd):/app mi-imagen:latest
  ```
* **En Windows PowerShell:**
  ```powershell
  docker run -v "${PWD}:/app" mi-imagen:latest
  ```
* **En Windows CMD (Símbolo del sistema):**
  ```cmd
  docker run -v "%cd%:/app" mi-imagen:latest
  ```

### Paso 3: Evitar saltos de línea mal formateados en scripts
Si ejecutas un comando multilínea con barras invertidas (`\`) en Linux/macOS, asegúrate de que no haya espacios en blanco ocultos después de la barra:

```bash
# Correcto (sin espacios despues de la barra invertida):
docker run -d \
  --name mi-contenedor \
  -p 8080:80 \
  nginx:alpine
```

## Verificación de Variables y Casos Frecuentes en CI/CD

Uno de los motivos más difíciles de detectar para `docker: invalid reference format` ocurre en pipelines de GitHub Actions, GitLab CI o scripts Bash cuando una variable de entorno utilizada en el nombre de la imagen o en un volumen está vacía o contiene espacios inesperados:

```bash
# Si $IMAGE_TAG está vacía, Docker recibe "miapp:" y falla con invalid reference format
echo "Imagen resuelta: ${REGISTRY}/${IMAGE_NAME}:${IMAGE_TAG:-latest}"
docker inspect --format='{{.Config.Image}}' mi-contenedor 2>/dev/null || true
```

Utiliza siempre valores por defecto en Bash (`${VAR:-latest}`) y encierra entre comillas dobles cualquier ruta que provenga de variables (`-v "${DATA_DIR}:/data"`). Además, recuerda que en las especificaciones OCI de Docker el nombre de la imagen solo admite minúsculas (`a-z`), dígitos (`0-9`) y separadores `.`, `_` o `-`; si pasas el nombre de una rama Git con `/` o mayúsculas (`Feature/Login`) como tag sin normalizarlo, Docker rechazará la referencia de inmediato.

## Preguntas Frecuentes

### ¿Por qué falla `docker run -v $(pwd):/app` si mi carpeta tiene espacios?
En Bash o Zsh, `$(pwd)` sin comillas divide la ruta en múltiples argumentos si el nombre de la carpeta contiene espacios (por ejemplo `Proyectos Antigravity`). Al encerrarlo como `-v "$(pwd):/app"`, Docker interpreta la ruta completa como un único volumen válido.

### ¿Puedo usar letras mayúsculas en el tag después de los dos puntos (`:V1`)?
El *tag* sí admite mayúsculas y puntos después de `:`, aunque por convención se usan minúsculas. Lo que Docker prohíbe de forma estricta es cualquier letra mayúscula en el nombre del repositorio o imagen antes de `:`.

## 🛡️ Consejo de Prevención
* Utiliza archivos `docker-compose.yml` en lugar de comandos `docker run` muy largos para evitar errores de sintaxis en terminales de diferentes sistemas operativos.
