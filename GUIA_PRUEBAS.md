# Auth Demo - Guía de Pruebas y Conceptos

## 🏃‍♂️ Cómo ejecutar

```bash
npm install
npm run dev
```

- **Backend API**: http://localhost:3000/api
- **Frontend**: http://localhost:3000

---

## 1. REFRESH TOKEN

### Conceptos clave

**1. ¿Cuál es la diferencia entre Access Token y Refresh Token?**

| Aspecto | Access Token | Refresh Token |
|--------|-------------|---------------|
| Propósito | Autorizar requests | Renovar Access Token |
| Duración | Corta (40s) | Larga (7 días) |
| Contenido | Claims mínimos | Referencia en BD |

**2. ¿Por qué el Access Token debe tener corta duración?**

Reduce la ventana de riesgo. Si es robado, expira rápidamente. Permite invalidación rápida sin esperar mucho.

**3. ¿Dónde se almacena el Refresh Token en este sistema?**

En la columna `refreshToken` de la tabla `users` en la base de datos MySQL. NO en cookies ni localStorage por seguridad.

**4. ¿Qué sucede si un Refresh Token expira?**

El usuario debe iniciar sesión nuevamente. El endpoint `/refresh` retorna error 401.

**5. ¿Qué problema de seguridad se evita usando Refresh Token?**

- **Token theft**: Access Token corto reduce riesgo
- **Sesión persistente segura**: No expira hasta 7 días
- **Revocación inmediata**: El logout borra el refresh token de la BD

### Flujo de Refresh Token

```
┌──────────┐         1. Login         ┌──────────┐
│          │ ─────────────────────────►│          │
│  Client  │                          │  Server  │
│          │ ◄───────────────────────── │          │
│          │    accessToken (40s)     │          │
│          │    refreshToken (7d)     │          │
└──────────┘                          └──────────┘
     │                                        │
     │ 2. Request + Access Token               │
     │ ───────────────────────────────────────►│
     │                                        │
     │ 3. Token Expired (401)                 │
     │ ◄──────────────────────────────────────│
     │                                        │
     │ 4. POST /api/auth/refresh              │
     │ ───────────────────────────────────────►│
     │                                        │ Verifica refresh
     │ 5. Nuevo accessToken + refreshToken    │ en BD
     │ ◄──────────────────────────────────────│
     │                                        │
     ▼                                        ▼
```

### Pruebas en Postman

1. **Login** → Obtener tokens
2. Esperar 40s o usar `/test/user` hasta que falle
3. **Refresh** → `POST /api/auth/refresh` con `{ "refreshToken": "..." }`
4. Verificar nuevo accessToken

---

## 2. LOGOUT REAL (Invalidar Token)

### Conceptos clave

**1. ¿Por qué JWT no permite logout directamente?**

JWT es **stateless**. Una vez firmado, es válido hasta su expiración sin consultar el servidor. No hay lista de revocación nativa.

**2. ¿Qué estrategia se está usando para simular logout?**

**Refresh Token invalidation**: El logout borra el `refreshToken` de la BD. Aunque el accessToken siga válido, no se puede renovar → forzar re-login.

**3. ¿Qué sucede si se intenta usar un refresh token eliminado?**

`POST /auth/refresh` retorna 403 porque `User.findOne` no encuentra el token.

**4. ¿Qué vulnerabilidad se evita con esta implementación?**

- **Sesión compartida robada**: En dispositivos compartidos, logout local no era efectivo
- Ahora el servidor rechaza renovaciones

### Pruebas en Postman

```
1. Login → guardar refreshToken
2. Logout → POST /api/auth/logout
3. Intentar usar refreshToken en /refresh
   → Debe retornar 403
```

---

## 3. MIDDLEWARE GLOBAL DE ERRORES

### Conceptos clave

**1. ¿Qué ventaja tiene centralizar el manejo de errores?**

- Consistencia en respuestas
- No repetir código try/catch
- Un lugar para logging/monitoreo

**2. ¿Qué diferencia hay entre try/catch y middleware global?**

```
try/catch:              Middleware global:
┌─────────┐             ┌─────────────┐
│ código  │             │ cualquier  │
│try { }  │             │ error →    │
│catch{ } │             │res.status()│
└─────────┘             └─────────────┘
```

**3. ¿Qué tipo de errores puede capturar este middleware?**

- Errores síncronos no capturados
- Errores asíncronos en async handlers
- Errores de JSON parsing
- Errores personalizados

**4. ¿Cómo mejora esto la seguridad o mantenibilidad?**

- Mensajes de error consistentes
- Stack trace solo en desarrollo
- No expone detalles internos en producción

### Pruebas en Postman

```
GET /api/test/nonexistent     → 404 Not Found
POST /api/auth/refresh {}    → 400 Sin token
POST /api/auth/login {}        → 400 Sin campos
```

---

## 4. PROTECCIÓN CON HELMET

### Conceptos clave

**1. ¿Qué es Helmet y para qué sirve?**

Middleware de Express que configura headers HTTP de seguridad automáticamente.

**2. ¿Qué tipo de ataques ayuda a prevenir?**

| Header | Previene |
|--------|----------|
| X-Content-Type-Options | MIME sniffing |
| X-Frame-Options | Clickjacking |
| X-DNS-Prefetch-Control | DNS prefetch abuse |
| Strict-Transport-Security | SSL stripping |

**3. ¿Qué headers HTTP agrega automáticamente?**

```
X-Content-Type-Options: nosniff
X-Frame-Options: SAMEORIGIN
X-DNS-Prefetch-Control: deny
Strict-Transport-Security: max-age=...
```

**4. ¿Por qué es importante en APIs públicas?**

- Previene ataques comunes
- Protege contra XSS, clickjacking
- Fuerza HTTPS en producción

### Verificar headers en Postman

```bash
curl -I http://localhost:3000/api/test/all
```

Busca los headers de seguridad en la respuesta.

---

## 📋 Colección Postman

Importar: `postman/Auth_Demo_JWT.postman_collection.json`

### Orden de pruebas

1. **Signup** → Crear usuario
2. **Signin** → Obtener tokens
3. **Refresh** → Renovar token
4. **Logout** → Invalidar
5. **Probar refresh invalidado** → Debe fallar
6. **Endpoints protegidos** → Con y sin token
7. **Forzar errores** → Ver middleware global

---

## 📁 Estructura del proyecto

```
demoSeguridad/
├── public/
│   ├── index.html     # Frontend
│   ├── app.js       # Lógica Auth
│   └── styles.css   # Estilos
├── app/
│   ├── server.js    # Express + Helmet
│   ├── routes/
│   ├── controllers/
│   ├── middleware/
│   │   ├── authJwt.js        # Verificar JWT
│   │   ├── errorHandler.js   # Middleware global
│   │   └── verifySignUp.js
│   └── models/
├── postman/
│   └── Auth_Demo_JWT.postman_collection.json
├── .env
└── package.json
```