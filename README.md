# Regalo

**El amigo invisible de la familia**, sin papelitos y sin que nadie (ni quien organiza) sepa quién regala a quién.
Está publicado en <https://regalo.espora.net>.

Quien organiza crea el sorteo y manda un enlace de invitación al grupo. Cada cual se apunta con su nombre y sus ideas de
regalo y recibe un **enlace personal**. Hecho el sorteo, cada persona abre su sobre con ese enlace y ve a quién le
regala y qué le haría ilusión. No hay cuentas, ni contraseñas, ni anuncios, ni rastreadores.

La web está en castellano y en inglés (botón **ES | EN** arriba a la derecha). Los textos que escribe la gente, como
los nombres, las ideas o el mensaje, se muestran tal cual.

---

## Cómo se usa

### Quien organiza

1. Entra en **Crear un sorteo**, elige **para quién es** (🏡 familia, 🍻 amigos o 💼 trabajo) y rellena el nombre, la
   fecha de la entrega, el presupuesto y un mensaje para el grupo (todo menos el nombre es opcional). El grupo solo
   cambia los textos y los ejemplos (el mensaje «para la familia», «para los amigos» o «para el equipo», la invitación
   que se copia…) y se puede cambiar después; los sorteos anteriores a esta opción son de familia. Hace falta la **clave de creación**, que solo tiene quien mantiene Regalo,
   para que no pueda crear sorteos cualquiera.
2. Recibirás dos enlaces:
   - **Enlace de organización**: es tu llave para gestionar el sorteo. **Guárdalo bien y no lo compartas**, porque no
     se puede recuperar. Se queda también guardado en ese navegador.
   - **Enlace de invitación**: mándalo al grupo (de la familia, de los amigos o del trabajo).
3. Desde la página de organización puedes:
   - ver quién se ha apuntado, cuántas ideas tiene cada cual y si ya ha abierto su sobre;
   - **añadir a alguien a mano**, por ejemplo a la abuela que no usa el móvil. Tu navegador le crea su enlace personal
     y te lo enseña una sola vez para que se lo hagas llegar. Ojo: tú habrás visto ese enlace y podrías abrir su sobre.
     Si se apunta con la invitación, nadie más lo ve;
   - **dar un enlace nuevo** a quien haya perdido el suyo;
   - **quitar** a alguien;
   - añadir **exclusiones**: parejas que no se regalan entre sí, en ningún sentido (por ejemplo, quienes viven juntos);
   - abrir o cerrar la inscripción y **cambiar el enlace de invitación** si se ha difundido demasiado;
   - **hacer el sorteo** (con al menos 3 personas) y **rehacerlo** si hace falta;
   - cambiar los datos del sorteo o **borrarlo** del todo.

Si después del sorteo entra o sale alguien, cambian las exclusiones o alguien necesita un enlace nuevo, el sorteo
queda **anulado** y hay que rehacerlo (a todo el mundo le tocará otra persona). Así tiene que ser: el servidor no puede
volver a cerrar el sobre de nadie sin hacer un sorteo nuevo.

**Cambiar las ideas no anula el sorteo:** conserva las parejas, los sobres y los enlaces existentes.

### Quien participa

1. Abre el enlace de invitación, escribe tu nombre y, si quieres, unas cuantas ideas de regalo (una por línea; se
   pueden pegar enlaces a tiendas o fotos).
2. Guarda tu **enlace personal**: es la única llave de tu sobre. Se queda también en ese navegador, en «Mis sorteos en
   este dispositivo» de la portada.
3. Cuando quien organiza haga el sorteo, abre tu enlace y pulsa **Abrir el sobre**. Verás a quién le regalas y sus
   últimas ideas guardadas.
4. En **Tus ideas**, puedes añadir, cambiar o quitar ideas **incluso después del sorteo, hasta el último momento**.
   Pulsa **Guardar mis ideas**. Usa tu enlace de siempre, también desde otro dispositivo: no necesitas otro enlace
   ni rehacer el sorteo.
5. Si tienes el sobre abierto, pulsa **Actualizar ideas** para consultar los cambios del destinatario. También se
   actualizan al cerrar y reabrir el sobre, sin borrar lo que estés escribiendo en tus propias ideas.

Las ideas las ve quien te toque, pero la web descarga las de todo el grupo (así nadie puede saber cuál miras), así
que no pongas nada que no quieras que vea el resto.

Si quien organiza anula o rehace el sorteo mientras tienes la página abierta, al consultar de nuevo se retira el
sobre anterior y aparece un aviso. Guarda tu borrador y vuelve a abrir tu enlace personal para ver el estado actual.

---

## Privacidad

### En pocas palabras

- **Nadie, ni quien organiza, puede ver las parejas.** Cada sobre va cerrado con una llave que solo está en el enlace
  personal de quien lo recibe. El servidor guarda sobres cerrados que no sabe abrir.
- Quien organiza solo ve los nombres, cuántas ideas tiene cada cual y si ya ha abierto su sobre.
- Los enlaces llevan la llave detrás de la almohadilla (`#`), una parte que el navegador nunca manda a ningún
  servidor. La web no manda la dirección de origen (*referrer*) a nadie.
- No hay cuentas, ni correos, ni cookies, ni analítica, ni recursos de terceros: las fuentes y los iconos se sirven
  desde la propia web.
- Los datos se borran solos dos meses después de la fecha del sorteo, o a los seis meses si no tiene fecha. Quien
  organiza puede borrarlo todo antes.

### En detalle

Todo el cifrado usa WebCrypto, y el mismo código (`web/js/cripto.js`) corre en el navegador, en el Worker y en las
pruebas.

**Enlace personal y llaves de cada participante**

- El enlace personal lleva un secreto `S` de 32 bytes aleatorios (`#p=S`), creado por el navegador de quien se apunta
  (o por el de quien organiza, si le añade a mano).
- De `S` se derivan dos cosas con HKDF-SHA256 (sal `"regalo.espora.net"`):
  - con `info = "acceso"`, un **token de acceso** que viaja en la cabecera `X-Regalo-Acceso`. El servidor solo
    guarda su SHA-256;
  - con `info = "llave"`, una **llave AES-GCM-256** que nunca sale del navegador.
- Al apuntarse, el navegador crea un par de claves **ECDH P-256**:
  - manda la clave pública;
  - manda la privada (PKCS8) cifrada con esa llave AES-GCM y un IV aleatorio de 12 bytes.

  El servidor nunca ve `S` ni la clave privada en claro.

**Enlaces de organización e invitación**

- Son tokens de 32 bytes que genera el servidor. Los devuelve una sola vez y guarda su SHA-256.
- El enlace de invitación se guarda además cifrado con una llave derivada del token de organización, para que quien
  organiza pueda volver a verlo.

**El sorteo**

- El servidor hace un **desarreglo** aleatorio: nadie se regala a sí mismo y se respetan las exclusiones, que son
  simétricas.
- Usa `crypto.getRandomValues` con vuelta atrás aleatoria; si es imposible, lo explica.
- Para cada persona, cifra `{receptor, sorteo}` con su clave pública mediante **ECIES**:
  1. ECDH con una clave efímera P-256;
  2. HKDF-SHA256 con sal = clave pública efímera e `info = "regalo-asignacion-v1|<evento>|<persona>"`;
  3. AES-GCM-256 con datos asociados `"<evento>|<persona>"`.
- Guarda el sobre `{v, epk, iv, ct}`. Las parejas solo existen en memoria durante esa petición y no se escriben en
  ningún registro.

**Abrir el sobre**

- `GET /api/yo` devuelve el sobre propio, la clave privada cifrada y los nombres e ideas de **todo** el grupo.
- El navegador descifra la clave privada, abre el sobre y elige al receptor de esa lista en local, de modo que el
  servidor no sabe a quién mira cada cual.
- Cada apertura y el botón **Actualizar ideas** repiten esa consulta de todo el grupo; nunca se envía el identificador
  del destinatario. No hay consultas periódicas en segundo plano.
- Después avisa de que lo ha abierto (`POST /api/yo/visto`).

**Hasta dónde llega la garantía**

- Protege frente a quien organiza, frente a los demás participantes y frente a quien lea la base de datos.
- El servidor, mientras hace el sorteo, conoce las parejas durante unos milisegundos. Quien pudiera cambiar el código
  del Worker podría guardarlas: hay que confiar en el código publicado aquí y en quien lo despliega.
- Los tokens son de 256 bits; sin el enlace no hay forma práctica de entrar.

**Más medidas**

- CSP estricta, sin scripts ni estilos en línea, y `<meta name="referrer" content="no-referrer">`.
- La API responde con:
  - CORS limitado a los orígenes de `ORIGENES` (sin credenciales);
  - `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` y `Referrer-Policy: no-referrer`;
  - cuerpos JSON de 32 KB como mucho;
  - un 401 genérico para cualquier token malo.
- La clave de creación se compara en tiempo constante.

---

## Arquitectura

```text
regalo/
├── web/                      Web estática (GitHub Pages, regalo.espora.net). HTML, CSS y JS sin compilar.
│   ├── index.html            Una sola página con rutas en el fragmento: #, #crear, #o=…, #i=…, #p=…
│   ├── config.js             Dirección de la API
│   ├── regalo.css            Estilos propios (sobre, lacre, organización…)
│   ├── estilo/               Base tipográfica y componentes locales; el antiguo paisaje no se carga
│   └── js/
│       ├── cripto.js         HKDF, AES-GCM, ECDH/ECIES (compartido con el Worker)
│       ├── sorteo.js         Desarreglo con exclusiones (compartido con el Worker)
│       ├── normaliza.js      Límites y limpieza de textos (compartido con el Worker)
│       ├── idioma.js         Motor de idiomas (es/en), plurales y cambio en caliente
│       ├── textos.js         Diccionario de textos en castellano e inglés
│       ├── app.js, api.js, almacen.js, dom.js
│       └── vistas/           inicio, crear, organizar, invitacion, participante
├── api/                      Cloudflare Worker + D1
│   ├── src/                  index.js (entrada y cron), http.js (CORS, cabeceras, errores), rutas.js
│   ├── migrations/           Esquema de D1 (0001 inicial; 0002 añade `grupo` a los sorteos)
│   ├── test/unidad/          node:test: sorteo, cripto, normalización, diccionario de idiomas
│   ├── test/integracion/     vitest dentro de workerd con D1 local
│   ├── test/e2e/             Playwright (Chromium) contra wrangler dev y la web
│   └── wrangler.toml
├── arte/                     Archivo del maestro y cartel originales del paisaje, generador con Pillow;
│                             temas/: plantilla y generador de web/temas.css
├── pruebas/                  Identidad estable, idiomas y ausencia de paisaje en navegador
└── .github/workflows/        pruebas.yml, api.yml, pages.yml
```

La web no necesita instalar paquetes ni compilar. No descarga el motor astronómico, el catálogo estelar, la textura
lunar ni las imágenes del antiguo pie. El Worker importa los módulos compartidos de `web/js/` y wrangler los
empaqueta al desplegar; los cambios de identidad visual no forman parte de la API.

### API

Todas las rutas responden JSON; los errores, `{error, codigo}`, con el texto en castellano y un código que la web
traduce. Los tokens van en las cabeceras `X-Regalo-Creador`, `X-Regalo-Organizador`, `X-Regalo-Invitacion` y
`X-Regalo-Acceso`, nunca en la dirección.

| Método y ruta | Para qué |
| --- | --- |
| `GET /api/salud` | Comprobar que la API responde: `bd` dice si D1 tiene las tablas (migraciones aplicadas; si no, 503) y `creacion` si está puesta la clave de creación |
| `POST /api/eventos` | Crear un sorteo (clave de creación) |
| `GET`, `PATCH`, `DELETE /api/organizar` | Ver, cambiar o borrar el sorteo (organización) |
| `POST /api/organizar/participantes` | Añadir a alguien a mano |
| `DELETE /api/organizar/participantes/:id` | Quitar a alguien |
| `POST /api/organizar/participantes/:id/enlace` | Enlace personal nuevo |
| `PUT /api/organizar/exclusiones` | Guardar las exclusiones |
| `POST /api/organizar/sorteo` | Hacer o rehacer el sorteo |
| `POST /api/organizar/invitacion` | Cambiar el enlace de invitación |
| `GET`, `POST /api/invitacion` | Ver la invitación, apuntarse |
| `GET /api/yo`, `PUT /api/yo/ideas`, `POST /api/yo/visto` | Página personal |

## Límites y conservación de los datos

| Cosa | Límite |
| --- | --- |
| Personas por sorteo | de 3 a 40 |
| Nombre de una persona | 1–40 caracteres (únicos dentro del sorteo, sin distinguir mayúsculas ni tildes) |
| Nombre del sorteo | 80 caracteres |
| Mensaje | 500 caracteres |
| Presupuesto | 40 caracteres |
| Ideas | 12 por persona, de 300 caracteres cada una |
| Exclusiones | 200 por sorteo |
| Fecha de la entrega | entre 30 días atrás y un año adelante |
| Cuerpo de una petición | 32 KB |

Los textos se recortan, se normalizan (NFC) y se limpian de caracteres de control. En la web se pintan siempre como
texto; los enlaces `http(s)` de las ideas se convierten en enlaces con `rel="noopener noreferrer nofollow"`.

**Conservación.** Cada sorteo caduca dos meses después de su fecha, o seis meses después de crearse si no tiene fecha.
Un cron diario del Worker (03:17 UTC) borra los caducados con todas sus personas, ideas, exclusiones y sobres. Desde
que caduca, sus enlaces dejan de funcionar aunque el cron aún no haya pasado.

**Coste.** Todo cabe en los planes gratuitos de GitHub Pages, Cloudflare Workers y D1. El paso más pesado es el
sorteo: cifrar 40 sobres cuesta unos 7–9 ms de CPU, cerca de los 10 ms por petición del plan gratuito de Workers.
Para una familia normal (10–20 personas) va sobrado; si algún día se queda corto, basta con el plan de pago.

---

## Desarrollo y pruebas

No hace falta compilar la web. Todo lo que lleva Node (pruebas, wrangler, Playwright) se ejecuta en el Mac mini, o en
cualquier máquina con Node 24:

```sh
# Desde el portátil: copia el proyecto al Mac mini (sin node_modules ni estado local)
rsync -a --delete --exclude node_modules --exclude .wrangler --exclude .git \
  --exclude api/.e2e --exclude api/test-output ./ mac-mini:regalo/

# En el Mac mini
cd regalo/api
npm ci
npm run test:unidad         # node:test: sorteo, cripto, normalización, idiomas
npm run test:integracion    # vitest en workerd con D1 local: el flujo entero de la API
npx playwright install chromium   # solo la primera vez
npm run test:e2e            # Chromium: escritorio y móvil en castellano, y escritorio en inglés
```

Detalles de `test:e2e`:

- Copia `web/` en `api/.e2e/web` apuntando a la API local, la sirve en `127.0.0.1:8792` y arranca
  `wrangler dev` con D1 local en `127.0.0.1:8791`.
- Recorre el flujo completo: crear, invitar, apuntarse tres, añadir a una a mano, exclusión, sorteo y que cada cual
  abra su sobre.
- El pase móvil va con el tema Reyes Magos y el inglés con el Jersey navideño y un sorteo de trabajo, para recorrer
  también los temas oscuros y el grupo.
- Cambia ideas después de sortear y comprueba desde otra página que llegan al reabrir o actualizar el sobre, sin
  cambiar asignaciones, enlaces ni borradores. También comprueba el error de actualización y un sorteo rehecho.
- La integración comprueba que editar ideas en dos sorteos ya hechos no cambia sus sobres, claves, enlaces,
  exclusiones ni estado, y que las ideas de cada grupo siguen separadas.
- Falla si hay errores en la consola, infracciones de la CSP o algún token fuera del fragmento.
- Deja capturas en `api/test-output/capturas/`.
- Variables:
  - `E2E_PASES=escritorio,movil,ingles` elige los pases;
  - `E2E_CAPTURAS=…` cambia la carpeta de las capturas;
  - `E2E_PUERTO_API` y `E2E_PUERTO_WEB` cambian los puertos;
  - `E2E_PRODUCCION=1` con `E2E_CLAVE=<clave de creación>` recorre lo mismo contra la web publicada
    (`https://regalo.espora.net`, o `E2E_WEB`) y la API real. Cada pase borra su sorteo al acabar, también si falla
    (`DELETE /api/organizar`). Pasa la clave por la entrada estándar o el entorno, nunca en la línea de órdenes:
    `read -r E2E_CLAVE && E2E_PRODUCCION=1 E2E_CLAVE="$E2E_CLAVE" node test/e2e/e2e.js`.

Para probar a mano, `npm run local` arranca lo mismo sin navegador y escribe una clave de creación de usar y tirar.
Desde el portátil:

```sh
ssh -L 8791:127.0.0.1:8791 -L 8792:127.0.0.1:8792 mac-mini
# y abre http://127.0.0.1:8792/
```

GitHub Actions pasa esas pruebas y las de identidad visual en cada push y en cada pull request (`pruebas.yml`).

### Identidad propia de las aplicaciones

Desde el 30/11/2026, Regalo usa un **verde oliva ligeramente más cálido** que la web principal:
papel `#f9faf2`, tinta `#3e5135` y acento `#627547`, definidos en `regalo.css`.
La base tipográfica y los componentes de `estilo/espora.css` siguen siendo de Espora,
pero la paleta de la aplicación es estable: no cambia con la hora ni con el modo oscuro del dispositivo
(salvo que se elija otro tema; ver abajo).
Se conservan el lacre rojo, los sobres, los controles y las dos lenguas.

El pie es solo texto: enlace a Espora y aviso de ausencia de anuncios/rastreadores.
`index.html` no incluye el grabado ni carga `plaza.js`: no hay lienzo, paisaje, barra horaria
ni simulación día/noche, y tampoco se descargan sus recursos.

### Temas

El botón **Tema** de la cabecera (🌿 junto a ES/EN) cambia el aspecto en ese dispositivo; no viaja con el sorteo ni
se manda al servidor. Se guarda en `localStorage` (`regalo:tema`) y se aplica antes de pintar, sin destello del tema
anterior (`js/tema-inicial.js`, script clásico en `<head>`, compatible con la CSP).

| Tema | Aspecto |
| --- | --- |
| 🌿 **Espora** (por defecto) | El verde oliva de siempre, sin decoración |
| 🎅 **Papá Noel** | Papel crema, tinta verde abeto, acento rojo, gorro en el logo, ribete nevado y copos que caen |
| 👑 **Reyes Magos** | Noche azul con oro: corona, estrellas que titilan, la estrella guía y las dunas con los tres camellos |
| 🧶 **Jersey navideño** | Punto granate con cenefas de píxeles arriba y abajo, gorro de lana, lacre verde y nieve a saltos |
| 🎉 **Fiesta** | Banderines de colores, gorrito de cumpleaños, confeti y acento rosa |

Cada tema festivo pone además una pegatina en el sobre de la portada («¡Jo, jo, jo!», «¡Sus Majestades te ven!»…).
Reyes y Jersey son oscuros (`color-scheme: dark`); el sobre sigue siendo de papel claro. La decoración es una capa
fija detrás del contenido, atenuada en la columna de lectura, que no recibe clics ni lectores de pantalla y que se
queda quieta con «reducir movimiento». Las piezas toman su posición de variables CSS por `nth-child`, no de estilos
en línea. En la impresión no aparece nada de esto.

`web/temas.css` es generado: se edita `arte/temas/temas.plantilla.css` y se ejecuta
`python3 arte/temas/genera.py arte/temas/temas.plantilla.css web/temas.css` (semilla fija: mismo resultado cada vez).
Para añadir un tema: su paleta y decoración en la plantilla, el id en `TEMAS` (`js/tema.js`) y en
`js/tema-inicial.js`, el botón en `index.html` y los textos `tema.<id>`, `tema.<id>.detalle` y `tema.grito.<id>` en
los dos idiomas. Las pruebas comprueban que las listas coinciden y que no falta ningún texto.

**No sincronizar la carpeta `estilo/` completa entre sitios.** El paisaje vivo y sus pruebas se mantienen ahora en
[`espora-net/web`](https://github.com/espora-net/web). Los maestros, el generador y los recursos antiguos
se conservan aquí como archivo del trabajo original, con sus licencias; no son parte de la interfaz activa.

Pruebas en la máquina de desarrollo, desde la raíz de Regalo:

```sh
python3 -m http.server 8799 --bind 127.0.0.1 --directory web
# En otra terminal; cerrar el servidor anterior al terminar:
BASE=http://127.0.0.1:8799 node pruebas/aplicacion-browser.mjs   # además: los 5 temas, recordar al recargar, grupos
# Comprobación de solo lectura; no abre sorteos ni modifica datos:
BASE=https://regalo.espora.net node pruebas/aplicacion-browser.mjs
```

El navegador usa el Playwright de `api/`, ya instalado con las pruebas anteriores.
Comprueba escritorio/móvil, ES/EN, paleta idéntica de día y de noche, CSP y ausencia de peticiones
del paisaje. Deja capturas en `api/test-output/aplicacion/` o en la carpeta indicada por `SALIDA`.

## Despliegue

Hay dos piezas, y cada una se despliega sola al hacer push a `main`:

| Pieza | Dónde | Flujo |
| --- | --- | --- |
| Web (`web/`) | GitHub Pages → <https://regalo.espora.net> | `pages.yml` |
| API (`api/`) | Cloudflare Workers + D1 → <https://regalo-api.carlos-hm.workers.dev> | `api.yml`: pruebas → migraciones de D1 → `wrangler deploy` → comprobación de `/api/salud` |

`api.yml` también se lanza cuando cambian `web/js/cripto.js`, `sorteo.js` o `normaliza.js`, que van dentro del Worker.
Las dos se pueden lanzar a mano (*workflow_dispatch*).
Pages publica en paralelo a las pruebas, no espera su resultado: pásalas antes de subir cambios de la web.

**Preparación (una sola vez)**

1. **D1**: la base de datos `regalo` ya existe y su identificador está en `api/wrangler.toml`. Para otra cuenta, se
   crea con `npx wrangler d1 create regalo` y se cambia `database_id`.
2. **Secreto del Worker** `CLAVE_CREADOR` (la clave de creación): ponla larga y aleatoria, por ejemplo con
   `openssl rand -base64 32`, porque no hay límite de intentos:

   ```sh
   cd api && npx wrangler secret put CLAVE_CREADOR
   ```

3. **Secretos del repositorio en GitHub** (*Settings → Secrets and variables → Actions*):
   - `CLOUDFLARE_API_TOKEN`: token de API con permisos de edición de Workers Scripts y D1;
   - `CLOUDFLARE_ACCOUNT_ID`.
4. **GitHub Pages**: en *Settings → Pages*, origen **GitHub Actions** y dominio `regalo.espora.net`.
   - Con Pages desde Actions manda lo que pongas ahí; `web/CNAME` queda como referencia.
   - El DNS ya tiene un CNAME a `espora-net.github.io`.
   - Marca *Enforce HTTPS*.

**Si cambia la dirección de la API**, hay que tocarla en cuatro sitios:

- `web/config.js`;
- el `connect-src` de la CSP en `web/index.html`;
- `API_URL` en `.github/workflows/api.yml`;
- `API_PRODUCCION` en `api/test/e2e/e2e.js`.

**Si cambia el dominio de la web**, hay que tocar `web/CNAME` y `ORIGENES` en `api/wrangler.toml`.

---

## Créditos

- Fuentes [Newsreader](https://github.com/productiontype/Newsreader) e
  [Instrument Serif](https://github.com/Instrument/instrument-serif), con licencia SIL Open Font License 1.1
  (`web/estilo/fuentes/OFL-*.txt`).
- El grabado archivado del antiguo pie (la plaza de Cervantes de Alcalá de Henares) está hecho a partir de una foto de
  [Raimundo Pastor](https://commons.wikimedia.org/wiki/File:Alcal%C3%A1_de_Henares_(RPS_08-11-2014)_Plaza_de_Cervantes.png),
  con licencia [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.es). El grabado se comparte con la
  misma licencia.
- Recursos históricos del cielo: Astronomy Engine (Don Cross, MIT), catálogo HYG 4.1 (David Nash, CC BY-SA 4.0) y albedo lunar LRO/LROC
  NASA/GSFC/ASU (dominio público salvo excepción, sin aval de NASA). Atribuciones y licencias completas en
  [`web/estilo/plaza/ORIGEN.md`](web/estilo/plaza/ORIGEN.md).

## Licencia

El código propio es [MIT](LICENSE) © 2026 carloshm. El grabado y el catálogo HYG son CC BY-SA 4.0; las fuentes son
OFL 1.1. Los recursos incluidos conservan sus licencias (ver *Créditos*).
