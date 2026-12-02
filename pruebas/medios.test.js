// Pruebas de imágenes y videos: huecos con alt y medidas, archivos en sus tres formatos, pesos por página y por archivo,
// que el video no se pida antes de reproducir (salvo el bucle mudo de la primera pantalla, que se pide después de cargar),
// que reproduzca, uno a la vez, la pausa del bucle, menos movimiento, sin JavaScript, teclado, LCP y CLS de laboratorio.
// Uso: node pruebas/medios.test.js
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const { playwright, iniciar, RAIZ, PAGINAS, TODAS } = require("./apoyo");
const { chromium } = playwright();
const PUERTO = 4183, BASE = "http://127.0.0.1:" + PUERTO;
const resultados = [];
function ok(nombre, condicion, detalle) { resultados.push({ nombre, pasa: !!condicion, detalle: detalle == null ? "" : String(detalle) }); }
function igual(nombre, obtenido, esperado) { ok(nombre, obtenido === esperado, "obtenido: " + JSON.stringify(obtenido) + (obtenido === esperado ? "" : " · esperado: " + JSON.stringify(esperado))); }

// Topes del plan visual. Por archivo (KB), según el ancho que lleva en el nombre; por página (KB transferidos), sin reproducir video.
const TOPE_ARCHIVO = { 480: { avif: 15, webp: 25 }, 800: { avif: 40, webp: 60 }, 1200: { avif: 90, webp: 150 }, 220: { avif: 10, webp: 14 }, 400: { avif: 20, webp: 28 }, 640: { avif: 40, webp: 56 }, 960: { webp: 60 } };
const TOPE_VIDEO_MB = { webm: 2.5, mp4: 4 };
// El de /planes/ en celular subió de 140 a 260 en diciembre de 2026: ahora trae los cuadros de espera de los tres cortos y de los tres clips con IA.
// El de /planes/ en escritorio subió de 230 a 290 por lo mismo (seis cuadros de espera).
// Los clips con IA (sin sonido, de 4 a 6 s) tampoco cuentan en el peso de la página: se piden cuando quedan a la vista, y tienen su tope (TOPE_CLIP_KB).
const TOPE_CLIP_KB = { webm: 450, mp4: 650 };
const ES_CLIP = /^\/assets\/video\/cj-ia-(selfie|producto|editorial)-720v-v1\.webm$/;
// El del inicio no cuenta el bucle mudo de la primera pantalla, que se pide después de cargar y tiene su propio tope (TOPE_BUCLE_KB).
const TOPE_BUCLE_KB = { webm: 650, mp4: 1024 };
const TOPE_PAGINA = { celular: { "/": 450, "/planes/": 260, "/como-funciona/": 300, "/otros-servicios/": 250, "/portafolios/": 200 },
                      escritorio: { "/": 450, "/planes/": 290, "/como-funciona/": 300, "/otros-servicios/": 350, "/portafolios/": 200 } };
const enDisco = (ruta) => { let f = path.join(RAIZ, decodeURIComponent(ruta)); if (ruta.endsWith("/")) f = path.join(f, "index.html"); return f; };
// Lo que viaja por la red: los textos van comprimidos por el alojamiento (se estima con gzip); imágenes, fuentes y video, tal cual.
const transferido = (ruta) => { const f = enDisco(ruta); if (!fs.existsSync(f)) return 0; return /\.(html|css|js|xml|txt|svg)$/.test(f) ? zlib.gzipSync(fs.readFileSync(f)).length : fs.statSync(f).size; };

(async () => {
  const servidor = await iniciar(PUERTO);
  const navegador = await chromium.launch();
  const VISTAS = { celular: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, escritorio: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } };
  const bajar = (page) => page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 400) { window.scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 70)); }
    document.querySelectorAll(".tira").forEach((t) => t.scrollTo({ left: 2000, behavior: "instant" })); await new Promise((r) => setTimeout(r, 400)); window.scrollTo({ top: 0, behavior: "instant" }); });

  // ---------- 1. Archivos: existen, abren y están bajo su tope ----------
  {
    const imgs = fs.readdirSync(path.join(RAIZ, "assets/img/sitio")).map((f) => "assets/img/sitio/" + f).concat(fs.readdirSync(path.join(RAIZ, "assets/img/portadas")).map((f) => "assets/img/portadas/" + f));
    const pasados = imgs.filter((f) => { const m = /-(\d+)-v\d+\.(avif|webp|jpg)$/.exec(f); const tope = m && (TOPE_ARCHIVO[m[1]] || {})[m[2]]; return tope && fs.statSync(path.join(RAIZ, f)).size / 1024 > tope; });
    ok("Ninguna imagen pasa su tope de peso (" + imgs.length + " archivos)", imgs.length >= 100 && !pasados.length, pasados.map((f) => f + " " + Math.round(fs.statSync(path.join(RAIZ, f)).size / 1024) + " KB").join(" | "));
    igual("Todos los medios llevan la versión en el nombre (la caché larga de vercel.json depende de eso)", imgs.concat(fs.readdirSync(path.join(RAIZ, "assets/video"))).filter((f) => !/-v\d+\.\w+$/.test(f)).join(" "), "");
    const vercel = JSON.parse(fs.readFileSync(path.join(RAIZ, "vercel.json"), "utf8"));
    ok("vercel.json: caché larga solo para las carpetas de medios con versión", vercel.headers.length === 1 && vercel.headers[0].source === "/assets/(img/sitio|img/portadas|video)/(.*)" && /immutable/.test(vercel.headers[0].headers[0].value) && vercel.trailingSlash === true);
    for (const f of fs.readdirSync(path.join(RAIZ, "assets/video")).sort()) { const mb = fs.statSync(path.join(RAIZ, "assets/video", f)).size / 1048576; ok("Video bajo su tope: " + f, mb <= TOPE_VIDEO_MB[f.split(".").pop()], mb.toFixed(2) + " MB"); }
    for (const [ext, tope] of Object.entries(TOPE_BUCLE_KB)) { const kbB = fs.statSync(path.join(RAIZ, "assets/video/cj-hero-bucle-540v-v1." + ext)).size / 1024; ok("El bucle de la primera pantalla (" + ext + ") pesa menos de " + tope + " KB", kbB <= tope, Math.round(kbB) + " KB"); }
    for (const f of fs.readdirSync(path.join(RAIZ, "assets/video")).filter((x) => /^cj-ia-/.test(x)).sort()) { const kbC = fs.statSync(path.join(RAIZ, "assets/video", f)).size / 1024; ok("Clip con IA bajo su tope de " + TOPE_CLIP_KB[f.split(".").pop()] + " KB: " + f, kbC <= TOPE_CLIP_KB[f.split(".").pop()], Math.round(kbC) + " KB"); }
    ok("Lo que no se publica: pruebas y herramientas", fs.readFileSync(path.join(RAIZ, ".vercelignore"), "utf8").split("\n").filter(Boolean).join(",") === "pruebas,herramientas");
  }

  // ---------- 2. Cada página: huecos, formatos, tamaño servido, peso, LCP y CLS ----------
  const BUCLE = "/assets/video/cj-hero-bucle-540v-v1.webm";   // lo único de video que se pide sin que la persona oprima nada: en el inicio, y después de cargar
  const esperadas = { "/": 5, "/planes/": 1, "/como-funciona/": 3, "/otros-servicios/": 5, "/portafolios/": 5, "/404.html": 0 };
  const pesos = {};
  for (const [vista, opciones] of Object.entries(VISTAS)) {
    const ctx = await navegador.newContext(opciones);
    await ctx.addInitScript(() => { window.__lcp = null; window.__cls = 0;
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = { etiqueta: e.element ? e.element.tagName : "?", ms: Math.round(e.startTime) }; }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true }); } catch (e) {} });
    for (const ruta of TODAS) {
      const page = await ctx.newPage(); const pedidos = new Set(), errores = [], otros = [];
      page.on("request", (r) => { if (r.url().startsWith(BASE)) pedidos.add(new URL(r.url()).pathname); else if (!r.url().startsWith("data:")) otros.push(r.url()); });
      page.on("pageerror", (e) => errores.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
      page.on("response", (r) => { if (r.status() >= 400) errores.push(r.status() + " " + r.url()); });
      await page.goto(BASE + ruta, { waitUntil: "networkidle" }); await page.waitForTimeout(300);
      const lcp = await page.evaluate(() => window.__lcp);
      const alCargar = [...pedidos].filter((u) => u.startsWith("/assets/video/")).join(" ");
      await bajar(page); await page.waitForLoadState("networkidle"); await page.waitForTimeout(500);
      const d = await page.evaluate(() => {
        const dpr = devicePixelRatio;
        return { cls: Math.round(window.__cls * 1000) / 1000, imgs: [...document.querySelectorAll("main img, footer img")].filter((i) => !i.closest(".marca")).map((i) => {
          const r = i.getBoundingClientRect(), visible = getComputedStyle(i.closest("picture") || i).display !== "none" && r.width > 0;
          return { src: (i.currentSrc || "").replace(location.origin, ""), alt: i.getAttribute("alt"), w: i.getAttribute("width"), h: i.getAttribute("height"), natural: i.naturalWidth, archivo: Number(((i.currentSrc || "").match(/-(\d+)-v\d+\.\w+$/) || [0, 0])[1]), caja: Math.round(r.width), dpr, visible,
            enlace: !!i.closest("a"), lazy: i.getAttribute("loading"), candidatos: [...(i.closest("picture") ? i.closest("picture").querySelectorAll("source") : [])].flatMap((s) => s.srcset.split(",").map((c) => c.trim().split(" ")[0])).concat([i.getAttribute("src")]).filter((u) => u && !u.startsWith("data:")),
            anchos: [...new Set([...(i.closest("picture") ? i.closest("picture").querySelectorAll("source") : [])].flatMap((s) => s.srcset.split(",").map((c) => parseInt(c.trim().split(" ")[1], 10) || 0)))].filter(Boolean).sort((a, b) => a - b) }; }) };
      });
      const marca = ruta + " · " + vista;
      igual("Huecos de imagen · " + marca, d.imgs.length, esperadas[ruta]);
      const malas = d.imgs.filter((i) => i.alt === null || !i.w || !i.h || (i.alt === "") !== i.enlace || (i.alt || "").length > 125 || /imagen de|foto de/i.test(i.alt || ""));
      ok("Cada imagen con alt (vacío solo dentro de un enlace), width y height · " + marca, !malas.length, malas.map((i) => i.src + " «" + i.alt + "»").join(" | "));
      const sinCargar = d.imgs.filter((i) => i.visible && (!i.natural || !/\.(avif|webp|jpg)$/.test(i.src)));
      ok("Las imágenes que se ven cargaron · " + marca, !sinCargar.length, sinCargar.map((i) => i.src || "(sin archivo)").join(" | "));
      // Tamaño servido: nunca por debajo de su caja (en píxeles reales) y siempre el archivo más pequeño que la cubre
      const maltamano = d.imgs.filter((i) => { if (!i.visible) return false; const falta = i.caja * i.dpr, cubre = i.anchos.find((a) => a >= falta - 1) || i.anchos[i.anchos.length - 1]; return i.archivo < Math.min(falta - 1, i.anchos[i.anchos.length - 1]) || i.archivo > cubre; });
      ok("Cada imagen llega en el archivo más pequeño que cubre su caja, nunca por debajo · " + marca, !maltamano.length, maltamano.map((i) => i.src + " para una caja de " + i.caja + "×" + i.dpr).join(" | "));
      if (vista === "celular") {
        const candidatos = [...new Set(d.imgs.flatMap((i) => i.candidatos))], faltan = [];
        for (const u of candidatos) { const r = await page.request.get(BASE + u); const tipo = r.headers()["content-type"] || ""; if (r.status() !== 200 || !tipo.startsWith("image/" + ({ jpg: "jpeg" }[u.split(".").pop()] || u.split(".").pop()))) faltan.push(u + " " + r.status()); }
        ok("Todos los archivos de cada hueco responden 200 en AVIF, WebP y JPEG · " + ruta + " (" + candidatos.length + " archivos)", !faltan.length && d.imgs.every((i) => i.candidatos.some((u) => u.endsWith(".avif")) && i.candidatos.some((u) => u.endsWith(".webp")) && i.candidatos.some((u) => u.endsWith(".jpg"))), faltan.join(" | "));
      }
      igual("Sin errores, sin fallidas y nada de otros dominios · " + marca, errores.concat(otros).join(" | "), "");
      igual((ruta === "/" ? "Al cargar solo se pide el bucle mudo de la primera pantalla · " : "No se pide ningún video al cargar · ") + marca, alCargar, ruta === "/" ? BUCLE : "");
      igual("Al bajar no se pide ningún video con sonido (a lo sumo, un clip con IA que quedó a la vista en el inicio o en /planes/) · " + marca, [...pedidos].filter((u) => u.startsWith("/assets/video/") && u !== BUCLE && !((ruta === "/" || ruta === "/planes/") && ES_CLIP.test(u))).join(" "), "");
      const kb = Math.round([...pedidos].filter((u) => !u.startsWith("/assets/video/")).reduce((a, u) => a + transferido(u), 0) / 102.4) / 10;
      pesos[marca] = kb + " KB, " + pedidos.size + " peticiones" + (pedidos.has(BUCLE) ? " (más el bucle de la primera pantalla, " + Math.round(transferido(BUCLE) / 1024) + " KB, que se pide después de cargar)" : "");
      if (TOPE_PAGINA[vista][ruta]) ok("Peso transferido bajo el tope de " + TOPE_PAGINA[vista][ruta] + " KB · " + marca, kb <= TOPE_PAGINA[vista][ruta], kb + " KB en " + pedidos.size + " peticiones");
      // Única excepción, a la vista: en /planes/ desde 1000 px la imagen de la cabecera (36 KB) ocupa más área que el título
      if (ruta === "/planes/" && vista === "escritorio") ok("LCP de /planes/ en escritorio: es la imagen de la cabecera y llega rápido (laboratorio, menos de 800 ms)", lcp && lcp.ms < 800, JSON.stringify(lcp));
      // En el inicio, la carátula del video de la primera pantalla puede ser lo más grande: va precargada y tiene que llegar rápido
      else if (ruta === "/" || ruta === "/como-funciona/") ok("LCP de " + ruta + ": el titular o la carátula del video de la cabecera, que va precargada, y llega rápido (laboratorio, menos de 800 ms) · " + marca, lcp && lcp.ms < 800 && /<link rel="preload" as="image" href="\/assets\/img\/sitio\/video-(hero|undia)-540v-v1\.webp"/.test(fs.readFileSync(enDisco(ruta), "utf8")), JSON.stringify(lcp));
      else ok("Lo más grande que pinta al cargar (LCP) sigue siendo texto · " + marca, lcp && !/IMG|VIDEO|PICTURE/.test(lcp.etiqueta), JSON.stringify(lcp));
      ok("Sin saltos de diseño (CLS de 0,01 o menos) · " + marca, d.cls <= 0.01, d.cls);
      if (ruta === "/planes/") {
        const cab = [...pedidos].filter((u) => u.includes("01-planes-cabecera"));
        if (vista === "celular") igual("La imagen de la cabecera de /planes/ no se pide por debajo de 1000 px", cab.join(" "), "");
        else ok("La imagen de la cabecera de /planes/ sí se pide desde 1000 px", cab.length === 1 && /-800-v1\.avif$/.test(cab[0]), cab.join(" "));
      }
      await page.close();
    }
    await ctx.close();
  }
  {
    const ctx = await navegador.newContext({ viewport: { width: 999, height: 800 } }); const page = await ctx.newPage(); const cab = [];
    page.on("request", (r) => { if (r.url().includes("01-planes-cabecera")) cab.push(r.url()); });
    await page.goto(BASE + "/planes/", { waitUntil: "networkidle" }); await bajar(page);
    ok("A 999 px tampoco se pide ni se muestra la imagen de la cabecera", !cab.length && !(await page.locator(".cab-img").isVisible()));
    await ctx.close();
  }

  // ---------- 3. Inicio: orden, primera pantalla y tarjetas en 3D ----------
  for (const [vista, opciones] of Object.entries(VISTAS)) {
    const ctx = await navegador.newContext(opciones); const page = await ctx.newPage(); await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await bajar(page); await page.waitForLoadState("networkidle"); await page.waitForTimeout(400);   // las tarjetas ya no están en la primera pantalla: sus imágenes cargan al acercarse
    igual("Tarjetas del inicio: las cinco con su imagen 3D · " + vista, (await page.locator(".busca .busca-img img").evaluateAll((is) => is.map((i) => (i.currentSrc.match(/tarjeta-\d-[a-z-]+?(?=-\d+-v)/) || [""])[0]))).join(" "), "tarjeta-1-contenido tarjeta-2-start-content tarjeta-3-speak tarjeta-4-ia-negocio tarjeta-5-portafolios");
    const t = await page.evaluate(() => { const c = (s) => document.querySelector(s).getBoundingClientRect(); const a = c(".busca.destacada .busca-img"), b = c(".buscas-red li:nth-child(2) .busca-img");
      const v = c(".hero-marco"), h = c("#inicio h1"), bs = [...document.querySelectorAll("#inicio .acciones a")].map((x) => x.getBoundingClientRect()), toca = (r) => r.left < v.right && r.right > v.left && r.top < v.bottom && r.bottom > v.top;
      return { destacada: Math.round(a.width) + "×" + Math.round(a.height), otra: Math.round(b.width) + "×" + Math.round(b.height), doc: document.documentElement.scrollWidth <= innerWidth,
        orden: [...document.querySelectorAll("main > section")].map((s) => s.id).join(" "), video: Math.round(v.width) + "×" + Math.round(v.height), videoAbajo: Math.round(v.bottom), titulo: Math.round(h.bottom), botones: Math.round(Math.max(...bs.map((r) => r.bottom))),
        tapa: toca(h) || bs.some(toca), calendario: Math.round(c("#cal").top), precio: Math.round(c(".hero-desde").top), letra: parseFloat(getComputedStyle(document.querySelector(".hero-desde")).fontSize) }; });
    igual("Orden del inicio: primera pantalla, qué cambia, método, ¿qué buscas?, videos, garantía y cierre · " + vista, t.orden, "inicio que-cambia metodo buscas videos-ia garantia cierre");
    if (vista === "celular") ok("Celular: la primera tarjeta va destacada (16:9, a todo el ancho) y las demás con miniatura de 96 px, sin desbordar la página", t.destacada === "320×180" && t.otra === "96×96" && t.doc, JSON.stringify(t));
    else ok("Escritorio: las cinco tarjetas con la imagen arriba (4:3)", /^2\d\d×1\d\d$/.test(t.destacada) && t.destacada === t.otra, JSON.stringify(t));
    ok("Primera pantalla: caben el video vertical (9:16), el titular y los dos botones, y el video no tapa ni al titular ni a los botones · " + vista, t.videoAbajo < opciones.viewport.height && t.titulo < opciones.viewport.height && t.botones < opciones.viewport.height && !t.tapa && /^(\d+)×(\d+)$/.test(t.video) && Math.abs(Number(t.video.split("×")[1]) / Number(t.video.split("×")[0]) - 16 / 9) < 0.02, JSON.stringify(t));
    ok("El precio \"desde\" va en letra pequeña debajo de los botones, y el calendario ya no está en la primera pantalla · " + vista, t.letra <= 15 && t.precio >= t.botones - (vista === "celular" ? 0 : 1) && t.calendario > opciones.viewport.height && (await page.locator("#inicio .cal, #inicio picture").count()) === 0 && (await page.locator("#metodo #cal").count()) === 1, JSON.stringify(t));
    await ctx.close();
  }
  // En un iPhone la barra del navegador deja unos 664 px de alto a la vista, y hay celulares de 360 × 640
  for (const [w, h] of [[390, 664], [360, 640]]) {
    const ctx = await navegador.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const page = await ctx.newPage(); await page.goto(BASE + "/", { waitUntil: "networkidle" });
    const t = await page.evaluate(() => { const c = (s) => document.querySelector(s).getBoundingClientRect(); const v = c(".hero-marco"), wa = c("#inicio .acciones a[data-wa]");
      return { titulo: Math.round(c("#inicio h1").bottom), wa: Math.round(wa.bottom), videoArriba: Math.round(v.top), videoALaVista: Math.round((Math.min(v.bottom, innerHeight) - v.top) / v.height * 100), alto: innerHeight }; });
    ok("Primera pantalla a " + w + " × " + h + ": titular y botón de WhatsApp completos, y el video a la vista (más del 85 %)", t.titulo < h && t.wa <= h && t.videoALaVista >= 85, JSON.stringify(t));
    await ctx.close();
  }

  // ---------- 4. Video de la primera pantalla: carátula primero, mudo, en bucle, con pausa ----------
  {
    const ctx = await navegador.newContext(VISTAS.celular); const page = await ctx.newPage(); const errores = [];
    page.on("pageerror", (e) => errores.push(e.message));
    await page.addInitScript(() => { window.__antes = []; window.__cargo = false; addEventListener("load", () => { window.__cargo = true; });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (/\/assets\/(video\/|img\/sitio\/video-hero)/.test(e.name)) window.__antes.push({ u: e.name.split("/").pop(), cargado: window.__cargo, inicio: Math.round(e.startTime) }); }).observe({ type: "resource", buffered: true }); });
    await page.goto(BASE + "/", { waitUntil: "networkidle" }); await page.waitForTimeout(1200);
    const v = await page.evaluate(() => { const x = document.getElementById("hero-video"), b = document.getElementById("hero-pausa"), r = b.getBoundingClientRect(), m = document.querySelector(".hero-marco").getBoundingClientRect();
      const lum = (c) => { const [r1, g, bl] = c.match(/[\d.]+/g).map(Number).map((q) => { q /= 255; return q <= 0.03928 ? q / 12.92 : Math.pow((q + 0.055) / 1.055, 2.4); }); return 0.2126 * r1 + 0.7152 * g + 0.0722 * bl; };
      const f = lum(getComputedStyle(b).backgroundColor), i = lum(getComputedStyle(b).color);
      return { anda: !x.paused, mudo: x.muted, bucle: x.loop, inline: x.playsInline, controles: x.controls, preload: x.getAttribute("preload"), auto: x.hasAttribute("autoplay"), poster: x.poster.replace(location.origin, ""), w: x.getAttribute("width"), h: x.getAttribute("height"),
        fuentes: [...x.querySelectorAll("source")].map((s) => s.getAttribute("src").split(".").pop() + ":" + s.type.split(";")[0]).join(","), sinAudio: !/opus|mp4a/.test(x.innerHTML), alt: x.getAttribute("aria-label"), medida: x.hasAttribute("data-video"),
        etiqueta: document.querySelector(".hero-etq").textContent.trim(), sello: document.querySelector(".hero-sello").textContent.trim(), boton: b.getAttribute("aria-label"), lado: Math.round(r.width) + "×" + Math.round(r.height), dentro: r.right <= m.right && r.bottom <= m.bottom && r.left >= m.left,
        contraste: Math.round((Math.max(f, i) + 0.05) / (Math.min(f, i) + 0.05) * 10) / 10, recursos: window.__antes }; });
    ok("Video de la primera pantalla: mudo, en bucle, playsinline, sin el atributo autoplay, con preload none, carátula y medidas; WebM (AV1) y MP4 (H.264) sin pista de sonido", v.mudo && v.bucle && v.inline && !v.auto && v.preload === "none" && v.poster === "/assets/img/sitio/video-hero-540v-v1.webp" && v.w === "540" && v.h === "960" && v.fuentes === "webm:video/webm,mp4:video/mp4" && v.sinAudio && !v.medida, JSON.stringify(v).slice(0, 400));
    igual("Video de la primera pantalla: etiqueta, sello y texto alternativo", v.etiqueta + " | " + v.sello + " | " + v.alt, "Así puede verse tu marca | Hecho con IA | Video de muestra, sin sonido: dueños de negocio en su local y productos en primer plano. Hecho con IA.");
    const caratula = v.recursos.find((r) => /video-hero-540v/.test(r.u)), bucle = v.recursos.filter((r) => /hero-bucle/.test(r.u));
    ok("Carátula primero: la carátula se pide antes de que termine de cargar la página, y el video solo después (una sola fuente)", caratula && !caratula.cargado && bucle.length >= 1 && bucle.every((r) => r.cargado && /\.webm$/.test(r.u)) && v.recursos.every((r) => /video-hero-540v|hero-bucle/.test(r.u)), JSON.stringify(v.recursos));
    ok("Arranca solo, sin los controles del navegador, y el botón dice \"Pausar el video\" (44 px o más, dentro del video, con contraste)", v.anda && !v.controles && v.boton === "Pausar el video" && v.lado === "44×44" && v.dentro && v.contraste >= 4.5, JSON.stringify({ anda: v.anda, boton: v.boton, lado: v.lado, contraste: v.contraste }));
    await page.locator("#hero-pausa").click(); await page.waitForTimeout(300);
    igual("El botón lo pausa y pasa a decir \"Reproducir el video\"", await page.evaluate(() => document.getElementById("hero-video").paused + " · " + document.getElementById("hero-pausa").getAttribute("aria-label")), "true · Reproducir el video");
    await page.evaluate(() => window.scrollTo({ top: 2500, behavior: "instant" })); await page.waitForTimeout(400); await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" })); await page.waitForTimeout(600);
    ok("Si la persona lo pausó, no vuelve a arrancar solo al volver a la primera pantalla", await page.evaluate(() => document.getElementById("hero-video").paused));
    await page.locator("#hero-pausa").focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(500);
    igual("Con teclado (Enter) vuelve a andar, y el foco del botón se ve", await page.evaluate(() => { const b = document.getElementById("hero-pausa"), c = getComputedStyle(b); return !document.getElementById("hero-video").paused + " · " + b.getAttribute("aria-label") + " · " + (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 2); }), "true · Pausar el video · true");
    await page.evaluate(() => window.scrollTo({ top: 2500, behavior: "instant" })); await page.waitForTimeout(500);
    const fuera = await page.evaluate(() => document.getElementById("hero-video").paused);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" })); await page.waitForTimeout(700);
    ok("Se detiene cuando sale de la pantalla y sigue al volver", fuera && (await page.evaluate(() => !document.getElementById("hero-video").paused)));
    igual("El bucle no cuenta como video reproducido: los eventos del inicio no cambian", (await page.evaluate(() => window.dataLayer.map((e) => e.event))).join(" "), "PageView");
    igual("Video de la primera pantalla: sin errores", errores.join(" | "), "");
    await ctx.close();
    // Con "menos movimiento" o con ahorro de datos no arranca ni se pide: queda la carátula y el botón para reproducirlo
    for (const [caso, extra, antes] of [["menos movimiento", { reducedMotion: "reduce" }, null], ["ahorro de datos", {}, () => { Object.defineProperty(navigator, "connection", { get: () => ({ saveData: true }) }); }]]) {
      const c2 = await navegador.newContext(Object.assign({}, VISTAS.celular, extra)); if (antes) await c2.addInitScript(antes);
      const p2 = await c2.newPage(); const video = []; p2.on("request", (r) => { if (r.url().includes("/assets/video/")) video.push(r.url()); });
      await p2.goto(BASE + "/", { waitUntil: "networkidle" }); await p2.waitForTimeout(900);
      const q = await p2.evaluate(() => ({ pausado: document.getElementById("hero-video").paused, boton: document.getElementById("hero-pausa").getAttribute("aria-label"), visible: !document.getElementById("hero-pausa").hidden }));
      ok("Con " + caso + ": el video no arranca ni se pide; queda la carátula con el botón \"Reproducir el video\"", q.pausado && q.boton === "Reproducir el video" && q.visible && !video.length, JSON.stringify(q) + " " + video.join(" "));
      await p2.locator("#hero-pausa").click(); await p2.waitForTimeout(1500);
      ok("Con " + caso + ": si la persona lo pide, reproduce", await p2.evaluate(() => !document.getElementById("hero-video").paused) && video.length >= 1);
      await c2.close();
    }
  }

  // ---------- 5. Videos con sonido: no se piden antes de reproducir, reproducen, uno a la vez, medición ----------
  {
    const ctx = await navegador.newContext(VISTAS.celular); const page = await ctx.newPage(); const video = [], errores = [];
    page.on("request", (r) => { const u = new URL(r.url()).pathname; if (u.startsWith("/assets/video/") && u !== BUCLE && !ES_CLIP.test(u)) video.push(u); });   // aquí solo los videos con sonido
    page.on("pageerror", (e) => errores.push(e.message));
    const leer = () => page.evaluate(() => [...document.querySelectorAll("video[data-video]")].map((x) => { const boton = x.parentElement.querySelector(".vid-play"), fig = x.closest("figure"), tit = x.getAttribute("aria-labelledby");
      return { id: x.dataset.video, vertical: fig.classList.contains("vid-v"), preload: x.getAttribute("preload"), inline: x.playsInline, auto: x.autoplay || x.muted || x.loop, poster: x.poster.replace(location.origin, ""), w: x.getAttribute("width"), h: x.getAttribute("height"),
        fuentes: [...x.querySelectorAll("source")].map((s) => s.getAttribute("src").split(".").pop() + ":" + s.type.split(";")[0]).join(","), nombre: tit ? document.getElementById(tit).innerText : x.getAttribute("aria-label"), desc: !!document.getElementById(x.getAttribute("aria-describedby")),
        boton: (boton.getAttribute("aria-label") || boton.textContent).trim(), botonVisible: !boton.hidden, respaldo: !!x.querySelector('a[href$=".mp4"]'), etiqueta: fig.querySelector(".vid-etq").textContent.trim(), meta: fig.querySelector(".vid-meta") ? fig.querySelector(".vid-meta").innerText : "",
        caja: Math.round(x.getBoundingClientRect().width) + "×" + Math.round(x.getBoundingClientRect().height) }; }));
    const horizontal = (x) => !x.vertical && x.preload === "none" && x.inline && !x.auto && /video-\w+-960-v1\.webp$/.test(x.poster) && x.w === "1280" && x.h === "720" && x.fuentes === "webm:video/webm,mp4:video/mp4" && x.nombre && x.desc && x.respaldo && x.boton === "Reproducir: " + x.nombre && x.botonVisible;
    const vertical = (x) => x.vertical && x.preload === "none" && x.inline && !x.auto && /video-\w+-540v-v1\.webp$/.test(x.poster) && x.w === "720" && x.h === "1280" && x.fuentes === "webm:video/webm,mp4:video/mp4" && x.nombre && x.desc && x.respaldo && x.boton === "Ver el video: " + x.nombre && x.botonVisible && Math.abs(Number(x.caja.split("×")[1]) / Number(x.caja.split("×")[0]) - 16 / 9) < 0.02;
    await page.goto(BASE + "/planes/", { waitUntil: "networkidle" });
    igual("Enlace del cotizador a las muestras: baja a ellas en la misma página (el plan armado no se pierde)", await page.locator(".ia-nota a").evaluate((a) => a.innerText + " → " + a.getAttribute("href") + " [" + a.target + "] " + !!document.querySelector(a.getAttribute("href") + " video")), "Mira cómo se ven → #video-ia [] true");
    let v = await leer();
    igual("/planes/: los tres cortos con IA al lado del adicional, en orden", v.map((x) => x.id + ":" + x.etiqueta).join(" "), "nieve:100 % con IA acantilado:100 % con IA bunker:100 % con IA");
    ok("/planes/: cada corto con preload none, cuadro de espera, medidas, WebM y MP4, título, descripción, enlace de respaldo y su botón", v.every(horizontal), JSON.stringify(v[0]));
    igual("Precio del video con IA desde CJ_PLAN, junto a las muestras", await page.evaluate(() => document.querySelector('#video-ia [data-p="videoIA"]').textContent === window.CJ.pesos(window.CJ.plan.videoConIA)), true);
    await page.goto(BASE + "/como-funciona/", { waitUntil: "networkidle" }); v = await leer();
    ok("/como-funciona/: la cabecera lleva el reel del método, con su etiqueta \"Así trabajamos\"", v.length === 1 && v[0].id === "undia" && v[0].etiqueta === "Así trabajamos" && vertical(v[0]) && (await page.locator("#cabecera #video-undia").count()) === 1, JSON.stringify(v[0]));
    igual("En /planes/ y /como-funciona/ no se pidió ningún video", video.join(" "), "");
    await page.goto(BASE + "/otros-servicios/", { waitUntil: "networkidle" });
    igual("Enlace de Otros servicios a los videos", await page.locator('.ia-cab a[href="/#videos-ia"]').innerText().then((t) => t.trim()), "Ver videos hechos con IA");
    await page.locator('.ia-cab a[href="/#videos-ia"]').click(); await page.waitForURL(/#videos-ia/); await page.waitForLoadState("networkidle"); await page.waitForTimeout(1500);
    ok("/#videos-ia llega a la sección de videos, a la vista", await page.evaluate(() => { const t = document.getElementById("videos-ia").getBoundingClientRect().top; return t >= 0 && t < 200; }), await page.evaluate(() => Math.round(document.getElementById("videos-ia").getBoundingClientRect().top)));
    v = await leer();
    igual("Inicio: cinco videos con sonido, cada uno con su etiqueta (el de la primera pantalla no se repite en la galería)", v.map((x) => x.id + ":" + x.etiqueta).join(" | "), "undia:Así trabajamos | nieve:100 % con IA | acantilado:100 % con IA | bunker:100 % con IA | fomo:Por qué no dejarlo para después");
    ok("Los tres horizontales: preload none, playsinline, sin reproducción automática, con cuadro de espera, medidas, WebM (AV1) primero y MP4 (H.264) después, título, descripción y enlace de respaldo", v.filter((x) => !x.vertical).length === 3 && v.filter((x) => !x.vertical).every(horizontal), JSON.stringify(v[2]));
    ok("Los dos verticales (9:16): lo mismo, con su carátula vertical y el botón \"Ver el video\"", v.filter((x) => x.vertical).length === 2 && v.filter((x) => x.vertical).every(vertical), JSON.stringify(v.filter((x) => x.vertical).map((x) => [x.id, x.boton, x.caja, x.poster])));
    ok("La sección de IA del inicio trae los tres clips verticales en una fila y los tres horizontales en otra; el de la primera pantalla no se repite, y su archivo con sonido ya no está en el sitio", await page.evaluate(() => { const f = (s) => [...document.querySelectorAll(s)].map((x) => x.getBoundingClientRect()); const vs = f("#videos-ia .clip-marco"), hs = f("#videos-ia .vids .vid-marco");
      return vs.length === 3 && hs.length === 3 && Math.max(...vs.map((r) => r.bottom)) <= Math.min(...hs.map((r) => r.top)) && !document.querySelector("#videos-ia .vid-v") && !/cj-hero-720v/.test(document.documentElement.outerHTML); }) && !fs.existsSync(path.join(RAIZ, "assets/video/cj-hero-720v-v1.mp4")));
    igual("Duraciones que se anuncian: solo las de los tres cortos (la del reel del método no está confirmada)", v.map((x) => x.meta.split(" · ")[0]).join(" ").trim(), "15 s 15 s 23 s");
    const texto = await page.evaluate(() => document.documentElement.outerHTML);
    ok("La cifra y el llamado de TikTok del búnker no se repiten en ningún texto de la página", !/80\s?%|comenta IA|te explico|van a desaparecer/i.test(texto));
    ok("La sección dice que los videos están hechos con IA, y el pie lo dice de imágenes y videos", (await page.locator("#videos-ia .clips-cab .dest").textContent()) === "Estos videos se hicieron con IA. Nadie los grabó." && (await page.locator(".pie-ia").innerText()).trim() === "Las imágenes y los videos de este sitio los hicimos con IA.");
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 300) { window.scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 50)); } }); await page.waitForTimeout(800);
    igual("Antes de reproducir: cero peticiones de los videos con sonido (con sus cinco cuadros de espera ya recorridos)", video.join(" "), "");
    ok("Los cinco cuadros de espera cargaron", await page.evaluate(async () => (await Promise.all([...document.querySelectorAll("video[data-video]")].map((x) => new Promise((r) => { const i = new Image(); i.onload = () => r(i.naturalWidth === 960 || i.naturalWidth === 540); i.onerror = () => r(false); i.src = x.poster; })))).every(Boolean)));
    const b1 = page.locator("#video-nieve .vid-play"); await b1.evaluate((b) => b.scrollIntoView({ block: "center", behavior: "instant" }));
    const cont = await b1.evaluate((b) => { const lum = (c) => { const [r, g, bl] = c.match(/[\d.]+/g).map(Number).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
      const s = getComputedStyle(b), f = lum(s.backgroundColor), i = lum(getComputedStyle(b.querySelector("svg")).fill), r = b.getBoundingClientRect(); return { razon: Math.round((Math.max(f, i) + 0.05) / (Math.min(f, i) + 0.05) * 10) / 10, lado: Math.round(r.width), aro: /rgba\(1, 18, 11/.test(s.boxShadow) }; });
    ok("Botón de reproducir: 64 px, fondo propio opaco con aro oscuro y contraste de sobra con su ícono", cont.lado === 64 && cont.aro && cont.razon >= 4.5, JSON.stringify(cont));
    await b1.click();
    const anda = async (id) => { for (let i = 0; i < 40; i++) { const t = await page.evaluate((id) => { const x = document.querySelector('video[data-video="' + id + '"]'); return x.paused ? -1 : x.currentTime; }, id); if (t > 0.4) return t; await page.waitForTimeout(250); } return 0; };
    const t1 = await anda("nieve");
    ok("El video reproduce (fuente WebM con AV1) al oprimir el botón", t1 > 0.4, "segundo " + t1);
    ok("Al reproducir, el botón grande y la etiqueta desaparecen y quedan los controles del navegador", (await b1.isHidden()) && (await page.locator("#video-nieve .vid-etq").isHidden()) && (await page.evaluate(() => document.querySelector('video[data-video="nieve"]').controls)));
    igual("Después de reproducir: una sola fuente pedida", [...new Set(video)].join(" "), "/assets/video/cj-nieve-720-v1.webm");
    await page.locator("#video-acantilado .vid-play").evaluate((b) => { b.scrollIntoView({ block: "center", behavior: "instant" }); b.click(); });
    const t2 = await anda("acantilado");
    ok("Uno a la vez: al reproducir el segundo, el primero se pausa", t2 > 0.4 && (await page.evaluate(() => document.querySelector('video[data-video="nieve"]').paused)), "segundo " + t2);
    await page.locator("#video-undia .vid-play").evaluate((b) => { b.scrollIntoView({ block: "center", behavior: "instant" }); b.click(); });
    const t3 = await anda("undia");
    ok("El reel vertical del método reproduce con su botón \"Ver el video\", y pausa al horizontal que sonaba", t3 > 0.4 && (await page.evaluate(() => document.querySelector('video[data-video="acantilado"]').paused && !document.querySelector('video[data-video="undia"]').muted)), "segundo " + t3);
    await page.locator("#video-fomo .vid-play").evaluate((b) => { b.scrollIntoView({ block: "center", behavior: "instant" }); b.click(); });
    const t4 = await anda("fomo");
    igual("Un solo video sonando a la vez en toda la página", (await page.evaluate(() => [...document.querySelectorAll("video[data-video]")].filter((x) => !x.paused).map((x) => x.dataset.video))).join(" ") + (t4 > 0.4 ? "" : " (no arrancó)"), "fomo");
    await page.evaluate(() => { const x = document.querySelector('video[data-video="nieve"]'); x.play(); }); await anda("nieve");
    igual("Medición: VideoReproducido una sola vez por video, con su nombre", (await page.evaluate(() => window.dataLayer.filter((e) => e.event === "VideoReproducido").map((e) => e.content_name))).join(" "), "nieve acantilado undia fomo");
    igual("Los eventos de siempre no cambiaron en el inicio", (await page.evaluate(() => window.dataLayer.filter((e) => e.event !== "VideoReproducido").map((e) => e.event))).join(" "), "PageView");
    // El búnker termina antes del llamado de TikTok: dura 22,9 s y el último cuadro es negro (fundido)
    const dur = await page.evaluate(async () => { const x = document.querySelector('video[data-video="bunker"]'); x.muted = true; x.preload = "auto"; x.load(); await new Promise((r) => { x.addEventListener("loadedmetadata", r, { once: true }); setTimeout(r, 8000); });
      const d = x.duration; x.currentTime = d - 0.04; await new Promise((r) => { x.addEventListener("seeked", r, { once: true }); setTimeout(r, 8000); });
      const c = document.createElement("canvas"); c.width = 64; c.height = 36; const g = c.getContext("2d"); g.drawImage(x, 0, 0, 64, 36); const p = g.getImageData(0, 0, 64, 36).data; let s = 0; for (let i = 0; i < p.length; i += 4) s += p[i] + p[i + 1] + p[i + 2];
      return { d: Math.round(d * 10) / 10, brillo: Math.round(s / (64 * 36 * 3)) }; });
    ok("El búnker dura 22,9 s (cortado antes de \"comenta IA y te explico\") y cierra en negro", dur.d === 22.9 && dur.brillo < 12, JSON.stringify(dur));
    igual("Videos: sin errores de consola", errores.join(" | "), "");
    await ctx.close();
  }

  // ---------- 5b. Clips con IA: sin sonido, de a uno, con pausa; nada antes de tiempo ----------
  {
    const ctx = await navegador.newContext(VISTAS.escritorio); const page = await ctx.newPage(); const pedidos = [], errores = [];
    page.on("request", (r) => { const u = new URL(r.url()).pathname; if (ES_CLIP.test(u) || /cj-ia-.*\.mp4$/.test(u)) pedidos.push(u.split("/").pop()); });
    page.on("pageerror", (e) => errores.push(e.message));
    await page.goto(BASE + "/", { waitUntil: "networkidle" }); await page.waitForTimeout(900);
    const c = await page.evaluate(() => [...document.querySelectorAll("#videos-ia video[data-clip]")].map((x) => ({ id: x.dataset.clip, mudo: x.muted, inline: x.playsInline, preload: x.getAttribute("preload"), auto: x.hasAttribute("autoplay"), poster: x.poster.replace(location.origin, ""), w: x.getAttribute("width"), h: x.getAttribute("height"),
      fuentes: [...x.querySelectorAll("source")].map((s) => s.getAttribute("src").split("/").pop() + ":" + s.type.split(";")[0]).join(","), sinAudio: !/opus|mp4a/.test(x.innerHTML), alt: x.getAttribute("aria-label"), forma: x.parentElement.querySelector(".vid-etq").textContent, linea: x.closest("figure").querySelector("figcaption").textContent,
      boton: x.parentElement.querySelector(".clip-ver").getAttribute("aria-label"), medido: x.hasAttribute("data-video"), caja: Math.round(x.getBoundingClientRect().height / x.getBoundingClientRect().width * 100) })));
    igual("Clips con IA: tres, con su forma y su línea", c.map((x) => x.id + ": " + x.forma + " · " + x.linea).join(" | "), "selfie: 100 % con IA · Gafas de sol · selfie en un carro | producto: 100 % con IA · Gafas de sol · el producto en detalle | editorial: 100 % con IA · Gafas de sol · editorial al atardecer");
    ok("Cada clip: mudo, playsinline, sin el atributo autoplay, preload none, carátula vertical y medidas, WebM (AV1) y MP4 (H.264) sin pista de sonido, texto alternativo que dice que es IA y qué se ve, y botón propio", c.every((x) => x.mudo && x.inline && !x.auto && x.preload === "none" && x.poster === "/assets/img/sitio/video-ia-" + x.id + "-540v-v1.webp" && x.w === "720" && x.h === "1280"
      && x.fuentes === "cj-ia-" + x.id + "-720v-v1.webm:video/webm,cj-ia-" + x.id + "-720v-v1.mp4:video/mp4" && x.sinAudio && /^Video hecho con IA, sin sonido: /.test(x.alt) && x.alt.length < 140 && x.boton === "Reproducir: " + x.linea && !x.medido && Math.abs(x.caja - 178) <= 2), JSON.stringify(c[0]));
    igual("Con la página arriba (los clips fuera de la vista) no se pide ninguno", pedidos.join(" "), "");
    const estado = () => page.evaluate(() => ({ andan: [...document.querySelectorAll("#videos-ia video[data-clip]")].filter((x) => !x.paused).map((x) => x.dataset.clip), boton: document.querySelector("#videos-ia .clips-pausa span").textContent, hero: document.getElementById("hero-video").paused,
      resaltado: [...document.querySelectorAll("#videos-ia .clip.anda video")].map((x) => x.dataset.clip).join(","), botonesOcultos: [...document.querySelectorAll("#videos-ia .clip-ver")].filter((b) => b.hidden).length }));
    await page.locator("#videos-ia .clips").evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" })); await page.waitForTimeout(1500);
    let e = await estado();
    ok("Al quedar a la vista arranca uno solo (el primero), el botón pasa a \"Pausar los videos\", el de la primera pantalla ya está quieto, y solo se pidió ese clip", e.andan.join() === "selfie" && e.boton === "Pausar los videos" && e.hero && e.resaltado === "selfie" && e.botonesOcultos === 1 && [...new Set(pedidos)].join() === "cj-ia-selfie-720v-v1.webm", JSON.stringify(e) + " " + pedidos.join(" "));
    const vistos = new Set(e.andan); let nuncaDos = true;
    for (let i = 0; i < 44 && vistos.size < 3; i++) { await page.waitForTimeout(400); e = await estado(); if (e.andan.length > 1) nuncaDos = false; e.andan.forEach((x) => vistos.add(x)); }
    ok("Al terminar uno sigue el siguiente, en ronda, y nunca se mueven dos a la vez", vistos.size === 3 && nuncaDos, [...vistos].join(" → "));
    await page.locator("#videos-ia .clips-pausa").click(); await page.waitForTimeout(300); e = await estado();
    ok("El botón los pausa todos y pasa a \"Reproducir los videos\"", e.andan.length === 0 && e.boton === "Reproducir los videos" && e.botonesOcultos === 0, JSON.stringify(e));
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" })); await page.waitForTimeout(500);
    await page.locator("#videos-ia .clips").evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" })); await page.waitForTimeout(1200);
    ok("Si la persona los pausó, no vuelven a arrancar solos al volver a pasar", (await estado()).andan.length === 0);
    await page.locator('#videos-ia .clip-ver[aria-label="Reproducir: Gafas de sol · el producto en detalle"]').click(); await page.waitForTimeout(7000); e = await estado();
    ok("Al oprimir un clip se mueve ese, y se queda repitiéndose (no pasa al siguiente)", e.andan.join() === "producto" && e.boton === "Pausar los videos", JSON.stringify(e));
    await page.locator("#video-nieve .vid-play").evaluate((b) => { b.scrollIntoView({ block: "center", behavior: "instant" }); b.click(); }); await page.waitForTimeout(1500);
    ok("Si se reproduce un video con sonido, los clips se detienen: un solo video moviéndose a la vez", await page.evaluate(() => !document.querySelector('video[data-video="nieve"]').paused && [...document.querySelectorAll("video[data-clip]")].every((x) => x.paused)));
    igual("Los clips no se miden y no dan errores", (await page.evaluate(() => window.dataLayer.map((x) => x.event + (x.content_name ? ":" + x.content_name : "")))).join(" ") + " · " + errores.join(" | "), "PageView VideoReproducido:nieve · ");
    await ctx.close();
    // Celular: tira; se mueve el que está a la vista
    const cel = await navegador.newContext(VISTAS.celular); const p2 = await cel.newPage(); await p2.goto(BASE + "/planes/", { waitUntil: "networkidle" });
    await p2.locator("#video-ia .clips").evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" })); await p2.waitForTimeout(1500);
    const m = await p2.evaluate(() => { const t = document.querySelector("#video-ia .clips"); return { tira: t.classList.contains("tira") && t.scrollWidth > t.clientWidth + 5, doc: document.documentElement.scrollWidth <= innerWidth, andan: [...document.querySelectorAll("#video-ia video[data-clip]")].filter((x) => !x.paused).map((x) => x.dataset.clip).join(), n: document.querySelectorAll("#video-ia video[data-clip]").length, boton: Math.round(document.querySelector("#video-ia .clips-pausa").getBoundingClientRect().height) }; });
    ok("/planes/ en celular: los mismos tres clips, en una tira que no desborda la página; se mueve el que está a la vista y el botón de pausa mide 44 px o más", m.tira && m.doc && m.n === 3 && m.andan === "selfie" && m.boton >= 44, JSON.stringify(m));
    await p2.locator("#video-ia .clips").evaluate((t) => t.scrollTo({ left: t.scrollWidth, behavior: "instant" })); await p2.waitForTimeout(1500);
    const m2 = await p2.evaluate(() => [...document.querySelectorAll("#video-ia video[data-clip]")].filter((x) => !x.paused).map((x) => x.dataset.clip).join());
    ok("Al deslizar la tira, deja de moverse el que salió y se mueve uno de los que quedaron a la vista", m2 === "editorial" || m2 === "producto", m2);
    await cel.close();
    // Con "menos movimiento" o con ahorro de datos no arrancan ni se piden
    for (const [caso, extra, antes] of [["menos movimiento", { reducedMotion: "reduce" }, null], ["ahorro de datos", {}, () => { Object.defineProperty(navigator, "connection", { get: () => ({ saveData: true }) }); }]]) {
      const c2 = await navegador.newContext(Object.assign({}, VISTAS.celular, extra)); if (antes) await c2.addInitScript(antes);
      const p3 = await c2.newPage(); const video = []; p3.on("request", (r) => { if (/cj-ia-/.test(r.url())) video.push(r.url().split("/").pop()); });
      await p3.goto(BASE + "/", { waitUntil: "networkidle" });
      await p3.locator("#videos-ia .clips").evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" })); await p3.waitForTimeout(1300);
      const q = await p3.evaluate(() => ({ andan: [...document.querySelectorAll("video[data-clip]")].filter((x) => !x.paused).length, boton: document.querySelector(".clips-pausa span").textContent, botones: [...document.querySelectorAll(".clip-ver")].filter((b) => !b.hidden).length }));
      ok("Clips con " + caso + ": no arrancan ni se piden; quedan las carátulas con sus botones", q.andan === 0 && q.boton === "Reproducir los videos" && q.botones === 3 && !video.length, JSON.stringify(q) + " " + video.join(" "));
      await p3.locator(".clips-pausa").click(); await p3.waitForTimeout(1500);
      ok("Clips con " + caso + ": si la persona lo pide, se mueven (uno a la vez)", (await p3.evaluate(() => [...document.querySelectorAll("video[data-clip]")].filter((x) => !x.paused).length)) === 1);
      await c2.close();
    }
    // Quien llega directo a /#videos-ia (anuncios, bio): los clips esperan a que la página termine de cargar
    const c4 = await navegador.newContext(VISTAS.celular); const p4 = await c4.newPage();
    await p4.addInitScript(() => { window.__clips = []; window.__cargo = false; addEventListener("load", () => { window.__cargo = true; });
      new PerformanceObserver((l) => { for (const en of l.getEntries()) if (/\/assets\/video\/cj-ia-/.test(en.name)) window.__clips.push(window.__cargo); }).observe({ type: "resource", buffered: true }); });
    await p4.goto(BASE + "/#videos-ia", { waitUntil: "networkidle" }); await p4.locator("#videos-ia .clips").evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" })); await p4.waitForTimeout(2500);
    const antes = await p4.evaluate(() => window.__clips);
    ok("Llegando a /#videos-ia, ningún clip se pide antes de que la página termine de cargar", antes.every(Boolean), JSON.stringify(antes));
    await c4.close();
  }

  // ---------- 6. Teclado ----------
  {
    // Con "menos movimiento" los clips no arrancan solos, así el recorrido no depende de cuál se esté moviendo
    const ctx = await navegador.newContext(Object.assign({}, VISTAS.celular, { reducedMotion: "reduce" })); const page = await ctx.newPage(); await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.addStyleTag({ content: "html{scroll-behavior:auto!important}" });
    await page.locator('#buscas a[href="/portafolios/"]').focus();
    const paradas = [];
    for (let i = 0; i < 9; i++) { await page.keyboard.press("Tab"); paradas.push(await page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(), c = getComputedStyle(e), f = document.querySelector(".wa-flota.ver"), fr = f ? f.getBoundingClientRect() : null;
      return { q: e.getAttribute("aria-label") || e.textContent.replace(/\s+/g, " ").trim().slice(0, 40), foco: c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 2, libre: r.top >= 64 && r.bottom <= innerHeight && !(fr && r.bottom > fr.top && r.right > fr.left && r.left < fr.right) }; })); }
    igual("Con teclado, después de las tarjetas: el botón de los clips, los tres clips, los tres botones de reproducir, el botón de la sección y el PDF, sin pasar por controles ocultos", paradas.map((p) => p.q).join(" | "), "Reproducir los videos | Reproducir: Gafas de sol · selfie en un carro | Reproducir: Gafas de sol · el producto en detalle | Reproducir: Gafas de sol · editorial al atardecer | Reproducir: Sin cámara y sin equipo | Reproducir: Un corto en un acantilado | Reproducir: Un corto de ciencia ficción | Armar mi plan con videos con IA | Ver el PDF de Scale AI");
    ok("…cada uno muestra el foco y nada fijo lo tapa", paradas.every((p) => p.foco && p.libre), JSON.stringify(paradas.filter((p) => !p.foco || !p.libre)));
    await page.locator('#video-bunker .vid-play').focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(1500);
    ok("Enter en el botón reproduce", await page.evaluate(() => !document.querySelector('video[data-video="bunker"]').paused));
    ok("En celular los tres horizontales van en una tira que se desliza, y la página no se desborda", await page.evaluate(() => { const t = document.querySelector("#videos-ia .vids"); return t.classList.contains("tira") && t.scrollWidth > t.clientWidth + 5 && document.documentElement.scrollWidth <= innerWidth; }));
    await page.goto(BASE + "/como-funciona/", { waitUntil: "networkidle" });
    await page.locator(".proc-imgs").focus();
    const tira = await page.evaluate(async () => { const e = document.activeElement, antes = e.scrollLeft, c = getComputedStyle(e); return { es: e.classList.contains("tira"), nombre: e.getAttribute("aria-label"), foco: c.outlineStyle !== "none", antes }; });
    await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight"); await page.waitForTimeout(500);
    ok("La tira de imágenes de Cómo funciona se alcanza con el teclado, tiene nombre, muestra el foco y se recorre con las flechas", tira.es && tira.nombre === "La estrategia del mes, el día de grabación y la entrega, en imágenes" && tira.foco && (await page.evaluate(() => document.querySelector(".proc-imgs").scrollLeft)) > tira.antes, JSON.stringify(tira));
    await ctx.close();
  }

  // ---------- 7. Sin JavaScript ----------
  {
    const ctx = await navegador.newContext(Object.assign({}, VISTAS.celular, { javaScriptEnabled: false })); const video = [];
    for (const ruta of PAGINAS) {
      const page = await ctx.newPage(); page.on("request", (r) => { if (r.url().includes("/assets/video/")) video.push(r.url()); });
      await page.goto(BASE + ruta, { waitUntil: "networkidle" });
      for (let y = 0; y < 24000; y += 500) { await page.mouse.wheel(0, 500); await page.waitForTimeout(40); }
      await page.waitForLoadState("networkidle"); await page.waitForTimeout(300);
      const d = await page.evaluate(() => ({ malas: [...document.querySelectorAll("main img")].filter((i) => getComputedStyle(i.closest("picture")).display !== "none" && i.getBoundingClientRect().right > 0 && i.getBoundingClientRect().left < innerWidth && (!i.naturalWidth || getComputedStyle(i).opacity !== "1" || getComputedStyle(i.closest(".rev") || i).opacity !== "1")).map((i) => i.currentSrc.split("/").pop()),
        videos: [...document.querySelectorAll("video[data-video]")].map((x) => x.controls && x.getBoundingClientRect().height > 100 && x.parentElement.querySelector(".vid-play").hidden),
        clips: [...document.querySelectorAll("video[data-clip]")].map((x) => x.controls && x.muted && x.loop && !!x.poster && x.getBoundingClientRect().height > 100 && x.parentElement.querySelector(".clip-ver").hidden),
        bucle: (() => { const x = document.getElementById("hero-video"); return !x ? null : x.controls && x.muted && !!x.poster && document.getElementById("hero-pausa").hidden && x.getBoundingClientRect().height > 100; })() }));
      ok("Sin JavaScript · " + ruta + ": las imágenes se ven", !d.malas.length, d.malas.join(" "));
      if (ruta === "/") ok("Sin JavaScript: los cinco videos con sonido y los tres clips con su cuadro de espera y los controles del navegador, sin los botones propios; el de la primera pantalla con su carátula y sus controles, sin el botón de pausa; y sin pedir video", d.videos.length === 5 && d.videos.every(Boolean) && d.clips.length === 3 && d.clips.every(Boolean) && d.bucle === true && !video.length, JSON.stringify(d));
      await page.close();
    }
    igual("Sin JavaScript: ninguna página pide video", video.join(" "), "");
    await ctx.close();
  }

  await navegador.close(); servidor.close();
  let fallos = 0;
  for (const x of resultados) { if (!x.pasa) fallos++; console.log((x.pasa ? "PASA  " : "FALLA ") + x.nombre + (x.detalle ? "  →  " + x.detalle.slice(0, 500) : "")); }
  console.log("\nPeso transferido por página (textos con gzip; sin reproducir video):"); for (const [k, v] of Object.entries(pesos)) console.log("  " + k.padEnd(34) + v);
  console.log("\n" + (resultados.length - fallos) + " de " + resultados.length + " pruebas pasan.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
