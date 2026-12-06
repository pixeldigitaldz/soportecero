---
title: Cancelar un Rebase en Git o Error 'No rebase in progress'
description: >-
  ¿Te has quedado atrapado en medio de un rebase de Git o aparece el error 'No
  rebase in progress'? Solución paso a paso para abortar rebase.
category: Web y Código
tags:
  - Git
  - GitHub
  - DevOps
readTime: 3 min
date: '2026-08-28'
---
El estado **`interactive rebase in progress`** (o el error opuesto `fatal: No rebase in progress`) ocurre al ejecutar `git rebase` cuando Git encuentra conflictos de fusión en un commit intermedio y suspende la secuencia a la espera de intervención manual. Si la terminal se cierra o la carpeta oculta `.git/rebase-merge` se corrompe, el repositorio queda bloqueado.

## Diagnóstico Rápido
| Causa | Solución |
|---|---|
| **Operación de Rebase pendiente o interrumpida por conflictos** | Resolver conflictos y continuar con `git rebase --continue` o abortar con `git rebase --abort` |
| **Carpeta temporal .git/rebase-merge bloqueando nuevos comandos** | Cancelar la operación rebase actual para restaurar el estado limpio del árbol |

## 🚀 Cómo resolver o abortar un Rebase de Git paso a paso

### Paso 1: Abortar el proceso de Rebase limpiamente
Si deseas deshacer todas las modificaciones intermedias y restaurar tu rama exactamente como estaba antes de iniciar el rebase:

```bash
git rebase --abort
```

### Paso 2: Forzar la salida cuando Git dice "No rebase in progress" pero el estado persiste
Si tu prompt de la terminal sigue mostrando `(main|REBASE 1/5)` pero el comando `git rebase --abort` arroja `fatal: No rebase in progress`:

Significa que existen residuos del estado temporal de rebase en la carpeta `.git`. Elimínalos manualmente:

```bash
# Eliminar directorios residuales de rebase
rm -rf .git/rebase-apply
rm -rf .git/rebase-merge

# Restaurar el puntero de HEAD si quedo desalineado
git checkout main
```

### Paso 3: Continuar el Rebase tras resolver conflictos (Opción Avanzada)
Si prefieres **completar** el rebase en lugar de abortarlo:

1. Resuelve los conflictos en los archivos marcados.
2. Agrega los cambios al área de preparación:
   ```bash
   git add .
   ```
3. Continúa el proceso sin crear un nuevo commit:
   ```bash
   git rebase --continue
   ```

## Verificación del Estado del Repositorio

Una vez abortado o completado el rebase, confirma que el árbol de trabajo y las referencias internas de Git han quedado limpias:

```bash
git status
ls -la .git/ | grep rebase
```

La salida de `git status` no debe mostrar mensajes como `interactive rebase in progress` ni `You are currently rebasing branch`, y el segundo comando no debe listar los directorios `.git/rebase-merge` ni `.git/rebase-apply`.

Si ejecutaste `git rebase --abort` por error y necesitas recuperar el punto exacto en el que estabas antes de abortar, Git conserva un registro completo de cada movimiento de `HEAD` durante al menos 30 días en el reflog. Ejecuta `git reflog` para localizar el hash anterior al rebase y restáuralo mediante `git reset --hard <hash>` o creando una rama de respaldo con `git branch rescate <hash>`.

## Preguntas Frecuentes

### ¿Qué diferencia hay entre `git rebase --abort` y `git rebase --quit`?
`git rebase --abort` detiene el rebase y revierte todos los archivos de tu rama exactamente al commit previo a iniciar la operación. `git rebase --quit` únicamente elimina la metadata de rebase en curso sin tocar los cambios ya aplicados en el directorio de trabajo.

### ¿Por qué Git dice `No rebase in progress` si la terminal muestra `(REBASE)`?
Ocurre cuando un editor, IDE o cierre abrupto deja vacío o corrupto el archivo `.git/rebase-merge/head-name` mientras la carpeta sigue existiendo. Borrar `.git/rebase-merge` y `.git/rebase-apply` resuelve el bloqueo de inmediato.

## 🛡️ Consejo de Prevención
* Utiliza `git stash` antes de iniciar rebases complejos en ramas compartidas con otros desarrolladores.
