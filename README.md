# Sitio de CJ Casa Digital

Es el sitio de www.cjcasadigital.com. Es estático, sin paso de compilación ni dependencias: Vercel publica lo que haya
en la rama `main`.

## Páginas

| Dirección | Archivo | Qué tiene |
|---|---|---|
| `/` | `index.html` | Primera pantalla con el titular, el video vertical de muestra (arranca solo y mudo, con pausa y botón de sonido) y los botones → qué cambia en tu marca, en tres casos (`#que-cambia`) → **Método Un Día** en corto (cinco pasos de una línea y el reel, `#metodo`) → avance de videos con IA con tres muestras (`/#videos-ia`) → tu cliente ya está en redes, con el reel de por qué ahora (`#por-que-ahora`) → cuatro atajos "¿Qué buscas?" → la garantía en una línea (`#garantia`) |
| `/planes/` | `planes/index.html` | Título de logro → qué cambia con cada plan, sin precio (`#que-cambia`) → la versión honesta, el método en una franja y la garantía (`#version-honesta`) → el calendario que se puede tocar (`#calendario`) → los tres planes con precio (`#planes`) → **Arma tu plan** (el cotizador, `#arma-tu-plan`) → solo contenidos o plan completo (`#solo-o-completo`) → video con IA, resumido, con tres muestras (`#video-ia`) → qué incluye (`#incluye`) y "Con el plan completo, además": la estrategia en cuatro pasos (`#estrategia`) → la cuenta de hacerlo tú mismo (`#la-cuenta`) → tus primeros 30 días (`#primeros-30-dias`) → Start Content (`#start-content`) → las preguntas (`#preguntas`) |
| `/contenido-con-ia/` | `contenido-con-ia/index.html` | **Videos con IA** (así se llama en el menú): qué gana tu marca, los tres videos de producto (`#videos`), los tres cortos (`#escenas`), las tres formas de hacer un video (`#formas`) y cómo entra a tu plan, con las cuatro cuentas claras y los botones (`#tu-plan`) |
| `/como-funciona/` | `como-funciona/index.html` | El reel del método en la cabecera, las frases del cliente, la versión honesta (con "La gente le cree a una persona"), el Método Un Día en cinco pasos (`#proceso`), el ritmo del mes (tú / nosotros) y la garantía (`#garantia`) |
| `/otros-servicios/` | `otros-servicios/index.html` | IA para tu negocio (página web, automatización, capacitación, portafolio y presentaciones) y Speak |
| `/portafolios/` | `portafolios/index.html` | Los cinco PDF, cada uno con su línea de logro. Los PDF están en esa misma carpeta y no cambian de dirección |
| (lo que no exista) | `404.html` | Página de "no existe", con el mismo menú |

Además: `sitemap.xml` y `robots.txt` (si se agrega una página, se agrega al `sitemap.xml`), `assets/css/estilos.css`
(el diseño, con la paleta y las tipografías del manual de marca), `assets/js/app.js` (un solo archivo para todas las
páginas), `assets/fonts/` y `assets/img/`.

Todas las direcciones terminan en barra (`/planes/`): `vercel.json` lo dice (`"trailingSlash": true`), así que quien
escriba `/planes` llega a `/planes/`. Lo otro que trae `vercel.json` es la caché larga de los medios (ver "Imágenes y videos"). Todos los enlaces y los recursos van con la ruta desde la raíz (`/assets/…`,
`/planes/`), así que el sitio se prueba con un servidor desde la raíz, no abriendo el archivo.

## Menú, cierre y pie: de dónde se copian

El menú, el bloque de cierre ("El siguiente paso es un mensaje") y el pie están escritos en el HTML de cada página, sin
JavaScript, y son **idénticos en las siete**. La fuente es `index.html`. Cada bloque va entre dos comentarios:

```
<!-- ===== BLOQUE COMPARTIDO · CABECERA · … ===== -->   …   <!-- ===== FIN DEL BLOQUE COMPARTIDO · CABECERA ===== -->
<!-- ===== BLOQUE COMPARTIDO · CIERRE · … ===== -->     …   <!-- ===== FIN DEL BLOQUE COMPARTIDO · CIERRE ===== -->
<!-- ===== BLOQUE COMPARTIDO · PIE · … ===== -->        …   <!-- ===== FIN DEL BLOQUE COMPARTIDO · PIE ===== -->
```

Para cambiar el menú o el pie: se cambia en `index.html`, se copia el bloque entero a las otras seis páginas y en cada
una se deja `aria-current="page"` en el enlace de esa página (una vez en el menú y otra en el pie; en `404.html`, en
ninguno). `node pruebas/sitio.test.js` avisa si un bloque quedó distinto en alguna página.

La cabecera trae también los íconos (el `<svg class="oculto">`): un ícono nuevo se agrega ahí.

## Textos que se repiten en varias páginas

No hay paso de compilación, así que estos bloques están copiados a mano. Si cambia uno, se cambia en todas partes
(`node pruebas/sitio.test.js` avisa si los pasos o el ritmo del mes dejan de decir lo mismo):

- **Los cinco pasos del Método Un Día:** se llaman igual en las tres páginas. En el inicio (`#metodo`) van en una línea
  corta; en `/planes/` (`#version-honesta`), con una línea más larga; en `/como-funciona/` (`#proceso`), la versión completa.
- **El ritmo del mes (tú / nosotros):** en `/planes/` (`#primeros-30-dias`) y en `/como-funciona/` (`#ritmo-del-mes`).
- **Los tres videos de producto hechos con IA:** en el inicio (`#videos-ia`), en `/planes/` (`#video-ia`) y en
  `/contenido-con-ia/` (`#videos`). **Los tres cortos** ya solo están en `/contenido-con-ia/` (`#escenas`).
- **La estrategia** se cuenta igual en cinco sitios de `/planes/`: el paso 1 del método, el bloque `#estrategia`, la primera
  fila de la tabla "quién lo hace", la descripción del adicional en el cotizador y la pregunta "¿Qué es el plan completo?".
- **El reel "Un día de grabación":** en el inicio (`#metodo`) y en la cabecera de `/como-funciona/`.
- **Las cuatro cuentas claras de la IA** y el PDF de Scale AI: solo en `/contenido-con-ia/` (`#tu-plan`).
- **El dato del 47 %** va siempre con su fuente al lado ("EY, Future Consumer Index 2025, Colombia."): inicio, `/planes/`
  y `/como-funciona/` (en el inicio la cifra va sola, grande, con la fuente debajo). Es el único porcentaje del sitio, aparte de "100 % con IA" (el nombre de una forma de hacer un video);
  `node pruebas/cotizador.test.js` falla si aparece otro.

Lo fijo de abajo en celular no es parte de esos bloques: `/planes/` lleva la barra del plan armado (`.plan-barra`) y
las demás el botón de WhatsApp (`.wa-flota`). Nunca los dos en la misma página.

## Cómo se arma el precio

Todos los precios salen del objeto `CJ_PLAN`, al inicio de `assets/js/app.js`:

- **Solo contenidos:** `porContenido` ($200.000) por cada video, carrusel o estática. De 8 a 15 al mes (Plan 8, Plan 12,
  Plan 15 y las cantidades intermedias).
- **Videos con IA:** `videoConIA` ($250.000) por cada video del plan que se haga con IA.
- **Adicionales al mes:** estrategia del mes (`estrategia`, $250.000); manejo de la primera red (`redes.porContenido`,
  $50.000 por contenido del plan) y cada red de más (`redes.adicional`, $300.000); pauta básica ($250.000) o completa
  ($1.000.000), en `pauta`.
- **Una sola vez:** Speak Pro ($800.000, 4 clases) o Speak Pro Max ($1.600.000, 8 clases), en `speak`. Son los mismos
  precios que se ven en Otros servicios y en la tarjeta del inicio.
- **Plan completo:** contenidos + estrategia del mes + una red + pauta básica. No es un precio aparte: es la suma.
- **Si la persona quiere más contenido** (`extra`): un video después del día de grabación ($300.000), ese video con IA
  ($500.000) y otro día de grabación ($500.000, sin contar los videos). No entran al cotizador: se dicen en la pregunta
  "¿Qué pasa si quiero más contenido?" de `/planes/`, con `data-p`.
- **Start Content:** `startContent.precio` ($1.200.000, pago único). No entra al cotizador: se muestra en `/planes/` y
  en la tarjeta del inicio.
- **Otros servicios** (página web, automatización, capacitación en IA, portafolio y presentaciones): no tienen precio.
  Se cotizan en el diagnóstico; en el cotizador son casillas que solo viajan en el mensaje de WhatsApp.

## Cambiar un precio

Se cambia en `CJ_PLAN` y el sitio lo toma en todas partes: inicio, menú del celular, tarjetas, planes, cotizador,
Start Content, Speak y el mensaje de WhatsApp. En el HTML, cada precio va en una etiqueta con `data-p="…"` (o
`data-plan-solo`, `data-plan-completo`), que `app.js` llena al cargar. El número escrito dentro de esa etiqueta solo se
ve si el navegador no corre JavaScript: conviene cambiarlo también. Los PDF de `portafolios/` traen los precios dentro:
si cambia un precio, hay que volver a sacarlos.

## Cómo se pasan cosas de una página a otra

- **"Quiero el plan completo" junto a la tabla de `/planes/`** (`data-completar`): hace lo mismo que el botón del
  cotizador (suma al plan que la persona tenga armado la estrategia, una red y la pauta básica) y baja hasta él.
- **Del calendario al cotizador** (los dos están en `/planes/`; el calendario estuvo en el inicio hasta el 3/12/2026): "Armar este plan" es un enlace a `/planes/?contenidos=10#arma-tu-plan`.
  El cotizador lee `contenidos` (de 8 a 15) al cargar.
- **De Speak al cotizador:** "Sumarlo a mi plan" va a `/planes/?speak=pro#arma-tu-plan` (o `speak=promax`).
- **Referencia de campaña:** si alguien llega con `utm_campaign` o `utm_source`, el valor se guarda mientras dure la
  visita (`sessionStorage`) y los mensajes de WhatsApp de cualquier página terminan con "Ref: <valor>".
- **Direcciones de cuando el sitio era una sola página** (`/#cotizador`, `/#planes`, `/#ia`, `/#como`, `/#preguntas`…):
  un guion corto en el `<head>` de `index.html` las lleva a su página nueva. Sin JavaScript, el inicio conserva esos
  `id` junto al enlace a la página nueva.

## Imágenes y videos

- **Dónde están:** `assets/img/sitio/` (las fotos de las páginas, las cinco imágenes 3D de las tarjetas del inicio y el
  cuadro de espera de cada video), `assets/img/portadas/` (la página 1 de cada PDF) y `assets/video/` (los videos, cada
  uno en WebM con AV1 y en MP4 con H.264).

  | Video | Archivos | Formato | Dónde se ve | Etiqueta y título |
  |---|---|---|---|---|
  | Bucle de la primera pantalla | `cj-hero-bucle-540v-v1` | 9:16, 540 × 960, sin sonido, 18,75 s | Inicio, primera pantalla | Así puede verse tu marca · Hecho con IA |
  | El mismo, con sonido | `cj-hero-720v-v1` | 9:16, 720 × 1280 | Inicio, primera pantalla, al oprimir "Sonido" | (el mismo cuadro) |
  | Reel "Un día de grabación" | `cj-undia-720v-v1` | 9:16, 720 × 1280 | Inicio, `#metodo`, y cabecera de `/como-funciona/` | Así trabajamos |
  | Reel de por qué no dejarlo para después | `cj-fomo-720v-v1` | 9:16, 720 × 1280 | Inicio, `#por-que-ahora` | Por qué no dejarlo para después |
  | Videos de producto con IA: pareja, producto y lago | `cj-ia-<nombre>-720v-v1` | 9:16, 720 × 1280, con sonido, de 5 a 10 s | Inicio, `/planes/` y `/contenido-con-ia/` | 100 % con IA · Una pareja en selfie / El producto, de cerca / Editorial junto al lago |
  | Nieve, acantilado y búnker | `cj-<nombre>-720-v1` | 16:9, 1280 × 720 | `/contenido-con-ia/`, `#escenas` | 100 % con IA · su título |

  Las carátulas de los verticales son `video-<nombre>-540v-v1.webp` (el `.jpg` queda de respaldo, sin usar) y las de los
  horizontales, `video-<nombre>-960-v1.webp`.
- **Cómo se sacan:** con `herramientas/medios.py`, que no se publica (`videos` para los horizontales, `verticales`
  para los 9:16 y el bucle, y `clips` para los clips con IA; los ajustes están en las tablas `VIDEOS`, `VIDEOS_VERTICALES` y `CLIPS_IA`). Recorta a la proporción de cada hueco y exporta
  AVIF, WebP y un JPEG de respaldo en 480, 800 y 1.200 px (portadas: 220, 400 y 640), cuidando el tope de peso de cada
  archivo. `python3 herramientas/medios.py --help` dice cómo. Las fuentes grandes (PNG de 2k, videos en 4K) no van en
  el repo.
- **Versión en el nombre:** todos terminan en `-v1`. `vercel.json` les pone caché de un año, así que **un archivo que
  cambia tiene que cambiar de nombre**: se sube `VERSION` en `herramientas/medios.py`, se vuelve a exportar y se cambia
  el nombre en el HTML. Si no, quien ya visitó el sitio sigue viendo el viejo.
- **Portadas de los PDF:** si un PDF se vuelve a sacar, se sube `VERSION_PORTADAS` en `herramientas/medios.py`, se corre `python3 herramientas/medios.py portadas` y se cambia la versión en el nombre de las portadas en `portafolios/index.html`.
- **Pantallas con la marca:** las fotos 04, 05 y 08 traen una pantalla lisa y encima se monta una captura real con
  `herramientas/montaje.py` (el inicio del sitio en el portátil y el celular de la 05, la portada del portafolio
  general en la tableta de la 08 y un cuadro del video "nieve" en la 04). **La captura de la 05 muestra precios:** si
  cambia el precio "desde" o el titular del inicio, se rehace ese montaje. **Está pendiente rehacerlo:** en diciembre de
  2026 cambió la primera pantalla del inicio y la foto 05 sigue mostrando la anterior. Igual la 08 si cambia la portada del PDF.
- **En el HTML:** cada imagen va en `<picture>` con su `srcset` y su `sizes`, y el `<img>` lleva `width`, `height` y
  `alt`. Dentro de un enlace (las tarjetas del inicio) el `alt` va vacío; en las demás describe lo que se ve. Ningún
  texto va encima de una foto. La imagen de la cabecera de `/planes/` solo existe desde 1000 px de ancho.
- **Videos con sonido** (`video[data-video]`): `preload="none"`: lo único que se descarga al cargar es el cuadro de
  espera. El video se pide cuando la persona oprime reproducir, y al reproducir uno se pausan los demás. Cada uno lleva
  su ficha (`.vid-etq`) sobre el cuadro de espera y, debajo, **solo su título**: la descripción va oculta, como texto
  alternativo (`aria-describedby`), y no se anuncian duraciones. Verticales y horizontales van en filas separadas; en
  celular cada fila es una tira que se desliza. Sin JavaScript funcionan con los controles del navegador.
- **Videos de producto con IA** (`cj-ia-…`): son videos con sonido como los demás (se tocan para verlos, uno a la vez). Los
  dos que llevan música se repiten hasta que la persona los pausa (`loop`); el de voces, no.
  **De los productos que salen se dice qué son, nunca de quién son:** ni en el texto, ni en el texto alternativo, ni en
  nombres de archivo, ni en comentarios, ni en los metadatos de los archivos.
- **Video de la primera pantalla** (`#hero-video`, en `app.js` "Video de la primera pantalla"): es el único que se
  reproduce solo. Arranca mudo y en bucle (los navegadores no dejan arrancar con sonido), con botón de pausa. Al cargar
  solo se pide su carátula (va precargada en el `<head>`); el video se pide cuando la página terminó de cargar. No
  arranca si la persona pidió menos movimiento o ahorro de datos, se detiene al salir de la pantalla y, si la persona
  lo pausa, no vuelve a arrancar solo. **Botón "Sonido":** cambia a la versión con sonido (otro archivo, que solo se pide
  en ese momento; sus direcciones van en `data-sonido-webm` y `data-sonido-mp4`) y la reproduce desde el principio; al
  terminar, al oprimirlo otra vez, al salir de la pantalla o si empieza a sonar otro video, vuelve al bucle mudo. El
  bucle no se mide; oírlo con sonido sí (`VideoReproducido`, "hero").
- **Ojo con el contenido de los reels:** el de "Un día de grabación" termina con "Escríbenos la palabra CJ y te
  contactamos" (se hizo para pauta) y el otro trae cifras con su fuente dentro del video. El de "búnker" está cortado en
  el segundo 22,9, antes de un llamado que solo aplica en TikTok. La primera reproducción de cada uno queda medida como
  `VideoReproducido`.
- **Calendarios** (el que se toca y los de las tarjetas, todos en `/planes/`): las publicaciones van repartidas por el mes, no siempre en los mismos días de la semana. Plan 8, L-J /
  M-V / Mi-S / L-J; Plan 12, L-Mi-V y M-J-S alternados; Plan 15, un día sí y un día no. Si se agrega un calendario, sigue
  ese patrón (y `assets/img/og.png`, la imagen para compartir, trae el mismo mes del calendario que se toca).
- En el pie de todas las páginas dice que las imágenes y los videos están hechos con IA.

## Cambiar el WhatsApp

`CJ_PLAN.whatsapp` en `assets/js/app.js`, y los enlaces `https://wa.me/…` escritos en los HTML (son el respaldo sin
JavaScript). Hay un solo número en todo el sitio.

## Medición de Meta

Está lista y apagada, igual en todas las páginas. Se enciende poniendo el número del píxel en `CJ_CONFIG.pixelId`, al
inicio de `assets/js/app.js`. Mide la visita a cada página, la llegada al cotizador, la primera vez que alguien arma un
plan y cada clic a WhatsApp. Con el píxel apagado, esos eventos quedan en `window.dataLayer`.

## Pruebas

Están en `pruebas/` y no se publican (`.vercelignore`, que también deja por fuera `herramientas/`). Usan Playwright con Chromium: si no está instalado como módulo,
se pone su ruta en la variable `PLAYWRIGHT`. Levantan solas un servidor local desde la raíz.

```
node pruebas/cotizador.test.js   # el cotizador de /planes/ y el calendario del inicio: precios, estados, mensajes
node pruebas/sitio.test.js       # menú y pie idénticos, enlaces y anclas, direcciones viejas, referencia de campaña,
                                 # hamburguesa con teclado, sin JavaScript, desbordes de 320 a 1920 px, contraste, PDF,
                                 # y los textos de cada bloque (método, hoy → con nosotros, quién hace qué, la cuenta, ritmo del mes)
node pruebas/medios.test.js      # imágenes y videos: huecos con alt y medidas, formatos, pesos por página y por archivo,
                                 # la primera pantalla (video, titular y botones), el bucle (carátula primero, pausa, menos
                                 # movimiento), que los demás videos no se pidan antes de reproducir, uno a la vez, sin JavaScript, LCP y CLS
node pruebas/capturas.js salida/ # capturas de cada página en celular y escritorio, y cuánto mide y pesa cada una
node pruebas/apoyo.js 4173       # solo el servidor, para ver el sitio en http://127.0.0.1:4173/
```

## Pendiente

En el pie hay un comentario `PENDIENTE` donde van la razón social, el NIT, la política de tratamiento de datos y los
términos. No hay página "Nosotros": queda reservada para cuando haya contenido.

El MP4 de los videos (lo que usan Safari y el iPhone) no se puede probar aquí: el navegador de las pruebas solo reproduce
el WebM. Hay que mirarlo una vez en un iPhone: que el video de la primera pantalla arranque solo y sin sonido, que el
botón lo pause, y que los demás reproduzcan al oprimirlos. Con el modo de bajo consumo del iPhone el video de la primera
pantalla no arranca solo: queda la carátula con el botón de reproducir.
