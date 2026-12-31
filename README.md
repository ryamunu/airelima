# AireLima

Dashboard para explorar mediciones históricas de calidad del aire en Lima Metropolitana. Construido como proyecto de portafolio con TypeScript, Leaflet, SQLite y FastAPI.

**Demo:** [ryamunu.github.io/airelima](https://ryamunu.github.io/airelima/)

> **La muestra no está en tiempo real.** El archivo público incluido cubre del 3 de marzo al 31 de mayo de 2024. El portal puede mostrar una fecha de actualización de catálogo posterior a las observaciones del CSV; por eso AireLima comunica el rango observado real y no presenta los datos como actuales.

## Qué incluye

- Panel adaptable a móvil y escritorio con filtros por estación.
- Promedios, conteo de valores faltantes y tendencias diarias para PM2.5, PM10 y NO₂.
- Mapa de estaciones con OpenStreetMap y atribución visible.
- API FastAPI con endpoints de resumen, estaciones, tendencias y observaciones.
- Muestra compacta derivada de datos abiertos de SENAMHI, con licencia y fuente indicadas.
- Pruebas automatizadas de la API.

## Fuente y tratamiento

Fuente: [Monitoreo de contaminantes del aire en Lima Metropolitana — SENAMHI](https://catalogo.datosabiertos.gob.pe/dataset/monitoreo-de-los-contaminantes-del-aire-en-lima-metropolitana-servicio-nacional-de-meteoro), bajo [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/). La muestra contiene 15,197 filas de siete estaciones. Los campos vacíos se conservan como vacíos y se excluyen de los promedios; no se rellenan ni se interpretan como cero. El CSV completo de origen no se redistribuye.

El catálogo indica mediciones horarias de PM10, PM2.5 y NO₂. Esta interfaz resume las mediciones disponibles y no emite recomendaciones médicas ni calificaciones oficiales de riesgo.

## Diseño

La dirección visual se trabajó en [Google Stitch — AireLima](https://stitch.google.com/projects/18174444434793304057). El sitio implementa su paleta oscura azul pizarra con acentos turquesa y cian, una jerarquía de tarjetas y la composición adaptable del tablero. Los mapas se dibujan con OpenStreetMap en lugar de fotografías decorativas.

## Ejecutar localmente

Requisitos: Node.js 20+ y Python 3.11+.

```bash
npm install
npm run dev
```

En otra terminal, para usar la API:

```bash
python -m venv .venv
# Windows: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.main:app --reload
```

La interfaz estática lee `public/data/air_quality_sample.csv` para funcionar también en hosting estático. La API se puede explorar en `http://127.0.0.1:8000/docs`.

## Publicar en GitHub Pages

1. Ejecuta `npm run deploy:pages` para generar y copiar el sitio a `docs/`.
2. Sube el cambio a la rama `main`.
3. En **Settings → Pages**, selecciona **Deploy from a branch**, rama `main` y carpeta `/docs`.

La carpeta `docs/` contiene el diseño de Stitch junto con la compilación estática. El sitio no necesita que el backend esté encendido.

## API

| Endpoint | Uso |
| --- | --- |
| `GET /api/health` | Estado del servicio |
| `GET /api/meta` | Cobertura, atribución y estado histórico |
| `GET /api/stations` | Estaciones y coordenadas |
| `GET /api/summary?station=all` | Promedios y datos faltantes |
| `GET /api/trend?metric=pm25` | Promedio diario; acepta `pm25`, `pm10` o `no2` |
| `GET /api/observations?limit=20` | Últimas filas de la muestra. Acepta `station`, `start` y `end` |

Las fechas usan el formato `AAAA-MM-DD` y los límites son inclusivos. Por ejemplo, `GET /api/observations?start=2024-05-30&end=2024-05-31`.

## Comprobaciones

```bash
npm run build
npm run test:trend
python -m pytest
```

La gráfica conserva la distancia temporal entre días y corta la línea cuando faltan mediciones. La prueba de tendencias usa Node 22 con soporte de eliminación de tipos.

## Estructura

```text
src/                 Interfaz y visualizaciones
backend/             API FastAPI y SQLite
public/data/         Muestra usada por la interfaz
data/                Metadatos de procedencia
scripts/             Preparación reproducible de la muestra
```

## Créditos

- Mediciones: SENAMHI / Plataforma Nacional de Datos Abiertos del Perú, ODC-By 1.0.
- Mapa: © OpenStreetMap contributors.
- Diseño: Google Stitch.
- Proyecto: [ryamunu](https://github.com/ryamunu).
