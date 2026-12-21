---
title: Advertencia API resolved without sending a response en Next.js
description: >-
  Aprende a resolver el aviso API resolved without sending a response en Next.js
  Pages y App Router al manejar llamadas asíncronas o callbacks.
category: Web y Código
date: '2026-08-21'
readTime: 3 min
tags:
  - Next.js
  - Node.js
  - React
---
El error y advertencia `API resolved without sending a response for /api/...` en Next.js ocurre cuando un endpoint de API (Route Handler o Pages API) ejecuta operaciones asíncronas como consultas a bases de datos o llamadas externas con promesas sin utilizar `await` o sin retornar una promesa explícita antes de que finalice la función controladora.

Este fallo provoca que el servidor de Node.js cierre prematuramente el contexto de la solicitud o genere fugas de memoria y respuestas colgadas (timeouts) en el cliente.

## Diagnóstico Rápido
| Causa | Solución |
|---|---|
| **Promesa asíncrona no esperada (`missing await`)** | Asegurarse de anteponer `await` a todas las llamadas a base de datos y APIs |
| **Uso de callbacks tradicionales (como Stripe webhooks o JWT)** | Envolver el callback en un objeto `new Promise((resolve, reject) => ...)` |
| **Falta de `return res.status(...)` en ramas condicionales** | Verificar que todas las rutas de código envíen una respuesta HTTP válida |

## La Solución Paso a Paso

**Asegura el uso de async/await en tu controlador**
Si estás usando el Pages Router (`pages/api/...`), cada promesa ejecutada dentro del handler debe ser esperada antes de invocar `res.json()` o `res.send()`:
```javascript
// pages/api/usuarios.js
export default async function handler(req, res) {
  try {
    // Si olvidas el await aquí, Next.js resolverá antes de que la DB responda
    const usuarios = await db.collection('usuarios').find().toArray();
    return res.status(200).json({ success: true, data: usuarios });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
}
```

**Maneja librerías basadas en callbacks con Promesas**
Si trabajas con librerías externas que usan firmas de callbacks (como `multer`, `passport` o `jsonwebtoken`), debes envolver la llamada:
```javascript
export default async function handler(req, res) {
  await new Promise((resolve, reject) => {
    jwt.verify(token, secretKey, (err, decoded) => {
      if (err) {
        res.status(401).json({ error: 'Token inválido' });
        return resolve();
      }
      res.status(200).json({ user: decoded });
      return resolve();
    });
  });
}
```

**Migración a Route Handlers en App Router (Next.js 13+)**
Si utilizas el App Router (`app/api/.../route.js`), debes retornar un objeto `Response` o `NextResponse` nativo:
```javascript
// app/api/usuarios/route.js
import { NextResponse } from 'next/server';

export async function GET(request) {
  const data = await obtenerDatosDeServidor();
  return NextResponse.json(data);
}
```

## Verificación en Desarrollo y Casos con Streaming / Webhooks

Para confirmar que ninguna ruta deja promesas colgadas bajo concurrencia, revisa los registros del servidor durante pruebas de carga o peticiones consecutivas con `curl -i`:

```bash
curl -i http://localhost:3000/api/usuarios
```

Un caso habitual donde reaparece la advertencia ocurre en rutas con múltiples bifurcaciones (`if / else`) o bloques `try / catch` donde alguna rama ejecuta `res.status(400).json(...)` sin `return`, provocando que la ejecución continúe y vuelva a responder o termine sin promesa controlada. Utiliza siempre `return res.status(...).json(...)` en cada salida anticipada.

Si implementas webhooks (por ejemplo Stripe o GitHub) o streaming de respuestas SSE en Pages Router y manejas manualmente `res.end()` o `res.write()`, recuerda desactivar el resolvedor falso positivo únicamente cuando sea intencional mediante `export const config = { api: { externalResolver: true } }`, asegurándote de que todas las ramas cierren explícitamente con `res.end()`.

## Preguntas Frecuentes

### ¿Esta advertencia aparece también en App Router (`app/api/.../route.ts`)?
No con ese mensaje exacto, porque App Router obliga a retornar explícitamente un objeto `Response` o `NextResponse`; si olvidas `return` en una función `GET`/`POST`, Next.js lanzará un error explícito indicando que el Route Handler no devolvió una respuesta válida.

### ¿Por qué ocurre el fallo cuando uso `forEach` con funciones `async` dentro de una API?
Porque `Array.prototype.forEach` no espera las promesas devueltas por el callback y la función padre termina antes de completar las operaciones asíncronas. Sustituye `forEach` por `for...of` con `await` o por `await Promise.all(...)`.

## Prevención
- **Linter de promesas:** Habilita la regla `@typescript-eslint/no-floating-promises` en ESLint para advertir automáticamente sobre promesas no resueltas en tiempo de desarrollo.
- **Manejo de timeouts:** Configura tiempos límite de respuesta en tus clientes de base de datos para evitar que un bloqueo de red deje las solicitudes colgadas indefinidamente.

## Referencias Oficiales y Guías Relacionadas

- Guía relacionada: [Solución Error Next.js ReferenceError: document is not defined (App Router y SSR)](/articulos/error-nextjs-referenceerror-document-is-not-defined.html)
- Guía relacionada: [Cómo solucionar el error Unhandled Promise Rejection en React y Async/Await](/articulos/error-react-unhandled-rejection-async-await.html)
- Guía relacionada: [Error JavaScript Heap Out of Memory en Node.js, Vite y Next.js](/articulos/error-javascript-heap-out-of-memory-nodejs-build.html)
- Documentación oficial: [Documentación oficial de API Routes en Next.js](https://nextjs.org/docs/pages/building-your-application/routing/api-routes)
- Documentación oficial: [Guía oficial de Fetch API en MDN](https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch)
