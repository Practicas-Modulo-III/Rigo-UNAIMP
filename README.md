# RIGO-UNAIMP

Asistente Bibliográfico Inteligente de la Universidad Nacional de Arte "Ignacio Merino" de Piura (UNAIMP).

`backend/` (con `backend/frontend/` dentro) es la **estructura única válida** del sistema (decisión D5): arquitectura dual
**Cloud (Groq, nivel Free sujeto a límites) / On-Premise local con Ollama**, chat en streaming, visor de croquis 2D,
ficha móvil con código QR UTF-8 y visualizador de PDFs.

---

## Qué es RIGO y cómo nació

RIGO es un asistente bibliográfico inteligente que combina búsqueda semántica,  
recuperación aumentada por generación (RAG), streaming de respuestas, ubicación  
física en un croquis interactivo y acceso a documentos PDF. Su objetivo es ayudar  
al estudiante a encontrar una obra a partir de una pregunta en lenguaje natural,  
mostrar la fuente bibliográfica y orientar hacia el pasillo, estante o sección  
correspondiente.

El proyecto nació como una solución para la Biblioteca Central de la Universidad  
Nacional de Arte "Ignacio Merino" de Piura (UNAIMP). Durante su desarrollo pasó  
de un prototipo local a una arquitectura dual: puede ejecutarse en Oracle Cloud  
con Groq y Ollama, o de forma local con Ollama, manteniendo las mismas APIs y la  
misma lógica de consulta. La experiencia también llevó a incorporar un panel de  
administración, ingesta de PDF con OCR, inventario, croquis 2D/3D editable,  
telemetría, autenticación y controles de privacidad.

El proyecto fue desarrollado para la **Universidad Nacional de Arte "Ignacio**  
**Merino" de Piura (UNAIMP)**.

---

## Arranque sin Docker (desarrollo local)

### 1. Backend (FastAPI — puerto 8000)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate
pip install -r requirements.txt
Copy-Item .env.example .env
# Editar .env: configurar GROQ_API_KEY para el modo cloud, JWT_SECRET_KEY y ADMIN_PASSWORD.
# En PowerShell, generar un secreto JWT con:
py -c "import secrets; print(secrets.token_hex(32))"
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

En `backend/.env`, pega la clave creada en [GroqCloud API Keys](https://console.groq.com/keys)
en `GROQ_API_KEY` y usa un secreto JWT propio en `JWT_SECRET_KEY`. No compartas ni
subas esos valores al repositorio. El modelo predeterminado es `openai/gpt-oss-20b`;
Groq Free tiene límites variables; el nivel Developer factura el consumo por tokens.
Verifica el nivel y la facturación de la cuenta antes de usarla para una demo pública.

### 2. Frontend (Vite — puerto 4952)

```powershell
cd backend/frontend
pnpm install
npm run dev
```

Abrir `http://localhost:4952`.

> Para el modo local completo (sin Groq), basta con Ollama corriendo en
> `127.0.0.1:11434` (`OLLAMA_BASE_URL`); el backend usa los modelos
> `qwen2.5:1.5b` (chat) y `nomic-embed-text` (embeddings 768-dim).
> En el modo cloud, el backend se ejecuta en Oracle Cloud y usa Groq para generar
> respuestas. Ollama permanece disponible en la VM como **fallback** y para generar
> embeddings con `nomic-embed-text`.

---

## Modos de operación (`MODO_DEMO_CLOUD`)

Configurable en `backend/.env`:

| Valor  | Comportamiento |
|--------|----------------|
| `true`  | Modo cloud: el backend en Oracle Cloud conecta con **Groq** usando `GROQ_MODEL` (por defecto `openai/gpt-oss-20b`). Si Groq no responde, intenta `qwen2.5:1.5b` vía Ollama. Los embeddings se generan con Ollama y los vectores se guardan en ChromaDB dentro de la VM. |
| `false` | Modo **on-premise**: todo corre local (Ollama `qwen2.5:1.5b` + `nomic-embed-text`, ChromaDB embebido, caché en RAM, PDFs en `storage/pdf/`). |

Las APIs y endpoints de FastAPI son **100% idénticos** en ambos modos.

## Protección y privacidad

Antes de iniciar el backend, configura en `backend/.env` una `JWT_SECRET_KEY` aleatoria de al menos 32 bytes; el servidor rechaza el valor de ejemplo o inseguro. `ADMIN_PASSWORD` debe ser fuerte (mínimo 12 caracteres) solo al crear el primer administrador en una base vacía. Después, las credenciales se gestionan desde el panel; cambiar `ADMIN_USERNAME` en `.env` no crea otra cuenta administrativa si ya existe un administrador.

Si se pierde el acceso a una cuenta existente, no cambies `ADMIN_PASSWORD` esperando que se actualice la base de datos. Desde una consola local confiable, entra a `backend` y ejecuta `python reset_admin_access.py`; el asistente permite elegir una cuenta administradora existente y cambiar explícitamente su usuario o contraseña. La herramienta solicita confirmación, no crea administradores nuevos y no se ejecuta al iniciar el servidor.

El login limita intentos fallidos por IP y usuario; el chat limita solicitudes por IP y globalmente, además de limitar consultas simultáneas. Los límites viven en memoria del proceso (un reinicio los restablece). El kiosco muestra el aviso de privacidad antes de la primera consulta de cada sesión. Las valoraciones se pueden revisar desde **Administración → Valoraciones**.

---

## Catálogo e inventario

El catálogo no se llena con libros de demostración al arrancar. El personal registra
los ejemplares desde el panel administrativo y esos datos se guardan en SQLite.

El inventario actual muestra **3 ejemplares**. Entre ellos están `750.01`,
*Observaciones sobre la obra "El Perú" del ...*, de Pablo Patrón (1902), y `AF.01`,
*Factores psicosociales del artesano...*, de Geannina López Parrales (2019).
Los códigos de catálogo deben conservar el formato institucional real.

En Oracle Cloud, los libros y sus datos permanecen dentro de la VM: los metadatos
se guardan en SQLite, los vectores en ChromaDB y los archivos PDF en
`backend/storage/pdf/`. No se utiliza Pinecone, Upstash, Cloudinary ni Cohere.

---

## Despliegue en la nube

El procedimiento está integrado en el Anexo H del informe y en el checklist público
`docs/CHECKLIST_NIVEL_RIGO_GITHUB.md`: backend activo en Oracle Cloud Always Free
(Ampere A1, Docker con Ollama embebido, ChromaDB, SQLite y PDFs en disco) + frontend
en Vercel (Hobby).

---

## Estado del proyecto y QA

- Progreso por niveles: **`docs/CHECKLIST_NIVEL_RIGO_GITHUB.md`** (Niveles 0–5).
- Verificación QA de los 7 tests obligatorios:

```powershell
cd scripts
.\qa_check.ps1 -BaseUrl http://127.0.0.1:8000
# Test 6 (paridad on-premise): reiniciar backend con MODO_DEMO_CLOUD=false y luego:
.\qa_check.ps1 -BaseUrl http://127.0.0.1:8000 -ExpectLocalMode
```
