# Checklist de niveles — RIGO-UNAIMP

Leyenda: marca cada casilla cuando verifiques el punto.

Referencias: `README.md`, `backend/Dockerfile`, `backend/.env.example` y los siete tests definidos para RIGO.

---

## Nivel 0 — Cimientos (cero costo y arquitectura dual)

- [ ] Estructura única `backend/` (con `backend/frontend/` dentro, `scripts/` en la raíz), decisión D5.
- [ ] `backend/.env.example` con `MODO_DEMO_CLOUD`, Groq, Ollama, Pinecone/Chroma, JWT.
- [ ] Stack exclusivamente Free: Vercel Hobby, Oracle Always Free, Groq Free, Ollama on-premise.
- [ ] Interruptor dual Cloud/On-Premise con APIs 100% idénticas (`MODO_DEMO_CLOUD`).
- [ ] Documentación maestra: `README.md` y la configuración versionada del proyecto.

## Nivel 1 — Backend FastAPI

- [ ] `app/config.py` (Pydantic Settings), `app/database.py` (SQLAlchemy + SQLite).
- [ ] Modelos SQL: `User`, `Book`, `IngestionLog`, `RAGFeedback` con `seed_database`.
- [ ] Routers: `auth`, `chat` (SSE), `documents` (ingesta 202), `inventory`, `feedback`, `system`.
- [ ] Servicios: `llm_factory` (Groq/Ollama), `embeddings_factory` (`nomic-embed-text` 768-dim),
  `vector_store` (Chroma/Pinecone), `cache_service`, `rerank_service`,
  `ingestion` (pdfplumber + pytesseract), `telemetry`.
- [ ] `Dockerfile` multi-stage con Ollama embebido, `tesseract-ocr-spa` y `poppler-utils`.
- [ ] Seed automático de catálogo real: `750.01` (Da Vinci) y `BIOG.01` (Giotto).

## Nivel 2 — Motor RAG e integración (paridad dual)

- [ ] Streaming SSE `event: metadata | token | done`.
- [ ] Paridad de embeddings `nomic-embed-text` (768-dim, métrica cosine) en ambos modos —
  mismo runtime Ollama, nunca proveedor externo.
- [ ] Fallback obligatorio a `qwen2.5:1.5b` (Ollama) si Groq no responde.
- [ ] Ingesta asíncrona con `BackgroundTasks` y respuesta `202 Accepted` (sin OCR bloqueante en HTTP).
- [ ] Filtros avanzados (categoría, pasillo, rango de años) aplicados a la recuperación.
- [ ] Cita bibliográfica obligatoria al final de la respuesta (regla 2.5).

## Nivel 3 — Frontend (base del kiosco)

- [ ] `App.tsx`: rutas `/kiosk`, `/login`, `/admin`.
- [ ] Componentes comunes: `Header`, `ThemeToggle` (claro/oscuro persistente), `BookStatusBadge`.
- [ ] `ChatMessageList` + `useRigoChat` (SSE con `ReadableStreamDefaultReader`) + `BookCard`.
- [ ] `AdvancedSearchFilters` (categoría, pasillo, años) y `LibraryCroquisViewer`.
- [ ] `types/index.ts`: `BookDoc`, `LocationInfo`, `ChatMessage`, `SearchFilters`, `BookStatus`.
- [ ] Croquis 2D interactivo **100%**: visualización, pin en pasillo/estante, edición admin
  (`CroquisEditor` drag+add+delete) y persistencia real (`GET/PUT /api/croquis`, protegido con
  admin auth, `CroquisState` en BD). Verificado 2026-09-16 leyendo código — el checklist
  anterior decía "~90%, falta persistencia"; ya no aplica.

## Nivel 4 — Componentes críticos UI/UX (regla 2.3)

- [ ] `QRModal.tsx` — ficha móvil con Título/Autor/Año/Ubicación/Disponibilidad + síntesis,
  **croquis mini** con `LibraryCroquisViewer` (pin rojo), **QR UTF-8** con `qrcode.react`
  (sin corromper tildes), botones **Copiar Ficha** (`navigator.clipboard`) y
  **Descargar QR** (`toDataURL`). Tema slate-950/emerald-400. **Hecho.**
- [ ] `PDFViewerModal.tsx` — pantalla completa con `<iframe sandbox>`, botones **Cerrar** y
  **Abrir en pestaña**, y mensaje claro si `pdfUrl` es `null`. **Hecho.**
- [ ] Wiring de modales — verificado 2026-09-16: `App.tsx` pasa `handleViewLocation`/
  `handleViewPdf` a `ChatMessageList` → `BookCard`, que abren `QRModal`/`PDFViewerModal`.
  El checklist anterior decía pendiente; ya está conectado.
- [ ] Render del pin del croquis — verificado: `CroquisViewer.computePins()` calcula el
  bounding box real por pasillo y resalta en rosa cuando coincide con `highlightPasillo`
  del SSE.

## Nivel 5 — QA (7 Tests obligatorios) y despliegue

- [ ] **Test 1** — Automatizado en `scripts/qa_check.ps1` (latencia primer token, modo cloud).
- [ ] **Test 2** — Manual/UI: tarjetas con códigos reales (`750.01`, `BIOG.01`, …; nunca
  `TESIS-01`). **Sin script**, requiere corpus indexado + verificación visual.
- [ ] **Test 3** — Manual/UI: "Ver ficha y ubicación 2D" abre modal y marca pin rojo exacto.
  **Sin script**.
- [ ] **Test 4** — Manual: QR legible por lector móvil, UTF-8 sin corrupción. **Sin script**.
- [ ] **Test 5** — Manual/UI: visor de PDF sin errores CORS. **Sin script**.
- [ ] **Test 6** — Automatizado en `qa_check.ps1 -ExpectLocalMode` (requiere backend arrancado
  con `MODO_DEMO_CLOUD=false` antes de correrlo).
- [ ] **Test 7** — Automatizado en `qa_check.ps1` (`embed_dimensions == 768`).
- [ ] `tsc --noEmit` limpio (`npx --no-install tsc -p tsconfig.app.json --noEmit`).
- [ ] Despliegue Oracle A1 (Opción B: ChromaDB/RAM/disco en la VM) + Vercel — consultar
  `README.md`, `backend/Dockerfile` y `backend/.env.example`. **Verificado en vivo 2026-09-17** vía SSH
  (`ubuntu@130.61.55.141`): `docker ps` → contenedor `rigo-backend` up 5 días;
  `curl http://localhost:8000/health` → `status:ok, mode:cloud, embed_dimensions:768`;
  `systemctl status caddy` → `active (running)` hace 6 días; `curl.exe
  https://130-61-55-141.sslip.io/health` desde Windows (sin `-k`) responde igual →
  certificado Let's Encrypt real, sin contenido mixto para Vercel. Instancia viva y sirviendo.

---

## Próximos pasos sugeridos

1. Correr Tests 2–5 manualmente en el kiosco con al menos un libro indexado (precondición:
   corpus no vacío, ver la sección de QA del `README.md`) — la instancia Oracle está viva y sirviendo,
   `130-61-55-141.sslip.io`, corpus vacío por ahora (indexar antes de probar).
2. Correr `scripts/qa_check.ps1` de nuevo con `-BaseUrl` apuntando a `130-61-55-141.sslip.io`
   (2026-09-17: contra `localhost` en la VM, Test 7 OK, Test 1 dio 2410 ms — sobre el límite de
   1000 ms para modo cloud, revisar si el proxy Caddy suma latencia o si es Groq) y con
   `-ExpectLocalMode` tras poner `MODO_DEMO_CLOUD=false` (Test 6, aún no corrido).

