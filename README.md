# ISS Port Tariff Black Label & PDA

Sistema ejecutivo de gestión de tarifas portuarias mexicanas (ASIPONA / SEMAR / INAMI / ANAM), servicios de Agenciamiento, Husbandry Services, Crew Change, acuerdos CLS descargables, calculadora oficial de **Proforma Disbursement Account (PDA)** con exportación a PDF / Excel y sincronización con Google Sheets y Google Drive.

---

## Requisitos

- **Node.js 22 o superior** (`node -v` >= `22.0.0`)
- `npm` 10+

---

## Ejecución en local

```bash
# 1. Instalar dependencias
npm install

# 2. (Opcional) Crear archivo .env desde la plantilla
cp .env.example .env

# 3. Iniciar en modo desarrollo (Express + Vite en http://localhost:3000)
npm run dev
```

### Probar compilación de producción en local

```bash
npm run build
NODE_ENV=production npm start
```

### Verificar tests y tipos

```bash
npm run lint
npm test
```

---

## Publicar en producción desde GitHub

### Opción 1: GitHub Pages (gratis y automático con GitHub Actions)

La aplicación incluye soporte nativo para **GitHub Pages** (con rutas relativas `./assets/...`, catálogo inicial de tarifas portuarias mexicanas precargado automáticamente y almacenamiento local persistente en el navegador) mediante el workflow `.github/workflows/deploy-pages.yml`:

1. Sube estos cambios a tu rama `main` en GitHub.
2. En tu repositorio de GitHub, abre **Settings → Pages**.
3. En **Build and deployment → Source**, selecciona **GitHub Actions** (muy importante: no uses "Deploy from a branch", ya que esa opción sirve el código fuente sin compilar y produce pantalla en blanco).
4. En la pestaña **Actions**, espera ~1 minuto a que termine **Deploy to GitHub Pages** y recarga tu URL (por ejemplo `https://dskoobar-spec.github.io/Iss-Tarifas/`).

### Opción 2: Render (Full-Stack con base de datos SQLite compartida entre usuarios)

Si deseas que varios usuarios compartan la misma base de datos SQLite centralizada y archivos PDF en servidor:

1. Sube este repositorio a GitHub.
2. En [Render](https://render.com), elige **New → Blueprint** y selecciona tu repositorio.
3. Render detectará automáticamente `render.yaml`, compilará el `Dockerfile` y montará el disco persistente en `/var/data` (`DATA_DIR=/var/data`).

### Opción 3: Railway / Fly.io / Docker / VPS

1. Conecte su repositorio de GitHub (el `Dockerfile` incluido compila el frontend y levanta el servidor en el puerto asignado por `PORT`).
2. Adjunte un **Volume / Persistent Disk** montado en `/var/data` y defina las variables:
   - `NODE_ENV=production`
   - `DATA_DIR=/var/data`

---

## Configuración de Google Sheets / Google Drive en tu dominio publicado

Para que el botón **"Conectar Google Sheets / Drive"** funcione desde tu URL pública (por ejemplo `https://dskoobar-spec.github.io/Iss-Tarifas/` o `https://tu-app.onrender.com`):

1. Abre **Firebase Console** → **Authentication** → **Settings** → **Authorized domains**.
2. Haz clic en **Add domain** y agrega solo el dominio (sin `https://` ni subruta, p. ej. `dskoobar-spec.github.io` o `tu-app.onrender.com`).
3. Si cambias de proyecto de Firebase, puedes configurar las variables opcionales `VITE_FIREBASE_*` (ver `.env.example`) o actualizar `firebase-applet-config.json`.

---

## Activos e imágenes incluidos

Todas las imágenes corporativas están empaquetadas dentro del repositorio para que nunca se rompan al publicar:

- `public/assets/hero_maritime_terminal.jpg` — Fotografía de cabecera
- `public/assets/inchcape_logo.png` — Logotipo oficial Inchcape Shipping Services
- `public/assets/mexico_flag.png` — Bandera oficial de México
- `src/lib/pdaBrandAssets.ts` — Logotipo y bandera embebidos en Base64 para garantizar generación de PDF 100% offline/confiable
- `server/seed/tarifario_base.csv` — Catálogo inicial de tarifas portuarias mexicanas cargado automáticamente al inicializar una base de datos nueva
