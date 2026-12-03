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
// Los clips con IA (con sonido, de 5 a 10 s) se piden, como los demás, solo cuando la persona los reproduce; tienen su tope (TOPE_CLIP_KB).
const TOPE_CLIP_KB = { webm: 1300, mp4: 1500 };   // el más largo dura 10 s y lleva voces
const ES_CLIP = /^\/assets\/video\/cj-ia-(pareja|producto|lago)-720v-v1\.webm$/;
// El del inicio no cuenta el bucle mudo de la primera pantalla, que se pide después de cargar y tiene su propio tope (TOPE_BUCLE_KB).
const TOPE_BUCLE_KB = { webm: 650, mp4: 1024 };
const TOPE_PAGINA = { celular: { "/": 450, "/planes/": 260, "/contenido-con-ia/": 300, "/como-funciona/": 300, "/otros-servicios/": 250, "/portafolios/": 200 },
                      escritorio: { "/": 450, "/planes/": 290, "/contenido-con-ia/": 300, "/como-funciona/": 300, "/otros-servicios/": 350, "/portafolios/": 200 } };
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
  const esperadas = { "/": 4, "/planes/": 1, "/contenido-con-ia/": 0, "/como-funciona/": 3, "/otros-servicios/": 5, "/portafolios/": 5, "/404.html": 0 };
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
      igual("Al bajar no se pide ningún video más · " + marca, [...pedidos].filter((u) => u.startsWith("/assets/video/") && u !== BUCLE).join(" "), "");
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

  // ---------- 3. Inicio: orden, primera pantalla y atajos ----------
  for (const [vista, opciones] of Object.entries(VISTAS)) {
    const ctx = await navegador.newContext(opciones); const page = await ctx.newPage(); await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await bajar(page); await page.waitForLoadState("networkidle"); await page.waitForTimeout(400);   // los atajos no están en la primera pantalla: sus imágenes cargan al acercarse
    igual("Atajos del inicio: los cuatro con su imagen 3D · " + vista, (await page.locator(".busca .busca-img img").evaluateAll((is) => is.map((i) => (i.currentSrc.match(/tarjeta-\d-[a-z-]+?(?=-\d+-v)/) || [""])[0]))).join(" "), "tarjeta-1-contenido tarjeta-2-start-content tarjeta-3-speak tarjeta-4-ia-negocio");
    const t = await page.evaluate(() => { const c = (s) => document.querySelector(s).getBoundingClientRect(); const a = c(".atajos-c li:nth-child(1) .busca-img"), b = c(".atajos-c li:nth-child(2) .busca-img");
      const v = c(".hero-marco"), h = c("#inicio h1"), bs = [...document.querySelectorAll("#inicio .acciones a")].map((x) => x.getBoundingClientRect()), toca = (r) => r.left < v.right && r.right > v.left && r.top < v.bottom && r.bottom > v.top;
      return { miniatura: Math.round(a.width) + "×" + Math.round(a.height), otra: Math.round(b.width) + "×" + Math.round(b.height), doc: document.documentElement.scrollWidth <= innerWidth,
        orden: [...document.querySelectorAll("main > section")].map((s) => s.id).join(" "), video: Math.round(v.width) + "×" + Math.round(v.height), videoAbajo: Math.round(v.bottom), titulo: Math.round(h.bottom), botones: Math.round(Math.max(...bs.map((r) => r.bottom))),
        tapa: toca(h) || bs.some(toca), precio: Math.round(c(".hero-desde").top), letra: parseFloat(getComputedStyle(document.querySelector(".hero-desde")).fontSize) }; });
    igual("Orden del inicio: primera pantalla, qué cambia, método, videos con IA, por qué ahora, ¿qué buscas?, garantía y cierre · " + vista, t.orden, "inicio que-cambia metodo videos-ia por-que-ahora buscas garantia cierre");
    ok("Atajos en renglones, con miniatura cuadrada (72 px en celular, 88 en escritorio), sin desbordar la página · " + vista, t.miniatura === (vista === "celular" ? "72×72" : "88×88") && t.otra === t.miniatura && t.doc, JSON.stringify(t));
    ok("Primera pantalla: caben el video vertical (9:16), el titular y los dos botones, y el video no tapa ni al titular ni a los botones · " + vista, t.videoAbajo < opciones.viewport.height && t.titulo < opciones.viewport.height && t.botones < opciones.viewport.height && !t.tapa && /^(\d+)×(\d+)$/.test(t.video) && Math.abs(Number(t.video.split("×")[1]) / Number(t.video.split("×")[0]) - 16 / 9) < 0.02, JSON.stringify(t));
    ok("El precio \"desde\" va en letra pequeña debajo de los botones, y el calendario ya no está en el inicio (está en /planes/) · " + vista, t.letra <= 15 && t.precio >= t.botones - (vista === "celular" ? 0 : 1) && (await page.locator("#cal, #inicio picture").count()) === 0, JSON.stringify(t));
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

  // ---------- 4. Video de la primera pantalla: carátula primero, mudo y en bucle, con pausa y con botón de sonido ----------
  {
    const ctx = await navegador.newContext(VISTAS.celular); const page = await ctx.newPage(); const errores = [], hero = [];
    page.on("pageerror", (e) => errores.push(e.message));
    page.on("request", (r) => { const u = new URL(r.url()).pathname; if (/cj-hero-720v/.test(u)) hero.push(u.split("/").pop()); });
    await page.addInitScript(() => { window.__antes = []; window.__cargo = false; addEventListener("load", () => { window.__cargo = true; });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) if (/\/assets\/(video\/|img\/sitio\/video-hero)/.test(e.name)) window.__antes.push({ u: e.name.split("/").pop(), cargado: window.__cargo, inicio: Math.round(e.startTime) }); }).observe({ type: "resource", buffered: true }); });
    await page.goto(BASE + "/", { waitUntil: "networkidle" }); await page.waitForTimeout(1200);
    const v = await page.evaluate(() => { const x = document.getElementById("hero-video"), b = document.getElementById("hero-pausa"), s = document.getElementById("hero-sonido"), r = b.getBoundingClientRect(), rs = s.getBoundingClientRect(), m = document.querySelector(".hero-marco").getBoundingClientRect();
      const lum = (c) => { const [r1, g, bl] = c.match(/[\d.]+/g).map(Number).map((q) => { q /= 255; return q <= 0.03928 ? q / 12.92 : Math.pow((q + 0.055) / 1.055, 2.4); }); return 0.2126 * r1 + 0.7152 * g + 0.0722 * bl; };
      const f = lum(getComputedStyle(b).backgroundColor), i = lum(getComputedStyle(b).color), fs2 = lum(getComputedStyle(s).backgroundColor), is2 = lum(getComputedStyle(s).color);
      return { anda: !x.paused, mudo: x.muted, bucle: x.loop, inline: x.playsInline, controles: x.controls, preload: x.getAttribute("preload"), auto: x.hasAttribute("autoplay"), poster: x.poster.replace(location.origin, ""), w: x.getAttribute("width"), h: x.getAttribute("height"),
        fuentes: [...x.querySelectorAll("source")].map((s) => s.getAttribute("src").split(".").pop() + ":" + s.type.split(";")[0]).join(","), sinAudio: !/opus|mp4a/.test(x.innerHTML), alt: x.getAttribute("aria-label"), medida: x.hasAttribute("data-video"),
        etiqueta: document.querySelector(".hero-etq").textContent.trim(), sello: document.querySelector(".hero-sello").textContent.trim(), boton: b.getAttribute("aria-label"), lado: Math.round(r.width) + "×" + Math.round(r.height), dentro: r.right <= m.right && r.bottom <= m.bottom && r.left >= m.left,
        contraste: Math.round((Math.max(f, i) + 0.05) / (Math.min(f, i) + 0.05) * 10) / 10, recursos: window.__antes,
        sonido: { nombre: s.textContent.trim(), oprimido: s.getAttribute("aria-pressed"), alto: Math.round(rs.height), dentro: rs.left >= m.left && rs.right <= m.right && rs.bottom <= m.bottom, sinEncimar: rs.right <= r.left || rs.bottom <= r.top || rs.top >= r.bottom, contraste: Math.round((Math.max(fs2, is2) + 0.05) / (Math.min(fs2, is2) + 0.05) * 10) / 10 } }; });
    ok("Video de la primera pantalla: mudo, en bucle, playsinline, sin el atributo autoplay, con preload none, carátula y medidas; WebM (AV1) y MP4 (H.264) sin pista de sonido", v.mudo && v.bucle && v.inline && !v.auto && v.preload === "none" && v.poster === "/assets/img/sitio/video-hero-540v-v1.webp" && v.w === "540" && v.h === "960" && v.fuentes === "webm:video/webm,mp4:video/mp4" && v.sinAudio && !v.medida, JSON.stringify(v).slice(0, 400));
    igual("Video de la primera pantalla: etiqueta, sello y texto alternativo", v.etiqueta + " | " + v.sello + " | " + v.alt, "Así puede verse tu marca | Hecho con IA | Video de muestra: dueños de negocio en su local y productos en primer plano. Hecho con IA.");
    const caratula = v.recursos.find((r) => /video-hero-540v/.test(r.u)), bucle = v.recursos.filter((r) => /hero-bucle/.test(r.u));
    ok("Carátula primero: la carátula se pide antes de que termine de cargar la página, y el video solo después (una sola fuente, la muda)", caratula && !caratula.cargado && bucle.length >= 1 && bucle.every((r) => r.cargado && /\.webm$/.test(r.u)) && v.recursos.every((r) => /video-hero-540v|hero-bucle/.test(r.u)) && !hero.length, JSON.stringify(v.recursos) + " " + hero.join(" "));
    ok("Arranca solo, sin los controles del navegador, y el botón dice \"Pausar el video\" (44 px o más, dentro del video, con contraste)", v.anda && !v.controles && v.boton === "Pausar el video" && v.lado === "44×44" && v.dentro && v.contraste >= 4.5, JSON.stringify({ anda: v.anda, boton: v.boton, lado: v.lado, contraste: v.contraste }));
    ok("Botón \"Sonido\": a la vista junto a la pausa, sin encimarse, dentro del video, de 44 px de alto o más, con contraste, y apagado al cargar", v.sonido.nombre === "Sonido" && v.sonido.oprimido === "false" && v.sonido.alto >= 44 && v.sonido.dentro && v.sonido.sinEncimar && v.sonido.contraste >= 4.5, JSON.stringify(v.sonido));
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
    // Sonido
    const estado = () => page.evaluate(() => { const x = document.getElementById("hero-video"); return { anda: !x.paused, mudo: x.muted, bucle: x.loop, oprimido: document.getElementById("hero-sonido").getAttribute("aria-pressed"), fuente: (x.currentSrc || "").split("/").pop(), t: Math.round(x.currentTime * 10) / 10 }; });
    await page.waitForTimeout(1500); await page.locator("#hero-sonido").click(); await page.waitForTimeout(1500);
    let e = await estado();
    ok("Al oprimir \"Sonido\" suena desde el principio: pide la versión con sonido (solo entonces), deja de estar mudo, el botón queda oprimido y cuenta como video reproducido", e.anda && !e.mudo && !e.bucle && e.oprimido === "true" && e.fuente === "cj-hero-720v-v1.webm" && e.t < 2.5 && [...new Set(hero)].join() === "cj-hero-720v-v1.webm"
      && (await page.evaluate(() => window.dataLayer.filter((x) => x.event === "VideoReproducido").map((x) => x.content_name).join())) === "hero", JSON.stringify(e) + " " + hero.join(" "));
    await page.locator("#hero-sonido").click(); await page.waitForTimeout(900); e = await estado();
    ok("Al oprimirlo otra vez vuelve al bucle mudo y sigue andando", e.anda && e.mudo && e.bucle && e.oprimido === "false" && e.fuente === "cj-hero-bucle-540v-v1.webm", JSON.stringify(e));
    await page.locator("#hero-sonido").focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(1200);
    await page.evaluate(() => { const x = document.getElementById("hero-video"); x.currentTime = x.duration - 0.4; }); await page.waitForTimeout(1800); e = await estado();
    ok("Con teclado también suena; al terminar el video con sonido, vuelve solo al bucle mudo", e.anda && e.mudo && e.bucle && e.oprimido === "false" && e.fuente === "cj-hero-bucle-540v-v1.webm", JSON.stringify(e));
    await page.locator("#hero-sonido").click(); await page.waitForTimeout(900);
    await page.locator("#video-undia .vid-play").evaluate((b) => b.click()); await page.waitForTimeout(1200); e = await estado();
    ok("Si empieza a sonar otro video, el de la primera pantalla vuelve a mudo: un solo video sonando a la vez", e.mudo && e.oprimido === "false" && (await page.evaluate(() => !document.querySelector('video[data-video="undia"]').paused)), JSON.stringify(e));
    await page.evaluate(() => { document.querySelector('video[data-video="undia"]').pause(); window.scrollTo({ top: 0, behavior: "instant" }); }); await page.waitForTimeout(700);
    await page.locator("#hero-sonido").click(); await page.waitForTimeout(900);
    await page.evaluate(() => window.scrollTo({ top: 2500, behavior: "instant" })); await page.waitForTimeout(600); e = await estado();
    ok("Si sale de la pantalla mientras suena, se calla y se detiene", !e.anda && e.mudo && e.oprimido === "false", JSON.stringify(e));
    igual("Video de la primera pantalla: sin errores", errores.join(" | "), "");
    await ctx.close();
    // Con "menos movimiento" o con ahorro de datos no arranca ni se pide: queda la carátula y el botón para reproducirlo
    for (const [caso, extra, antes] of [["menos movimiento", { reducedMotion: "reduce" }, null], ["ahorro de datos", {}, () => { Object.defineProperty(navigator, "connection", { get: () => ({ saveData: true }) }); }]]) {
      const c2 = await navegador.newContext(Object.assign({}, VISTAS.celular, extra)); if (antes) await c2.addInitScript(antes);
      const p2 = await c2.newPage(); const video = []; p2.on("request", (r) => { if (r.url().includes("/assets/video/")) video.push(r.url()); });
      await p2.goto(BASE + "/", { waitUntil: "networkidle" }); await p2.waitForTimeout(900);
      const q = await p2.evaluate(() => ({ pausado: document.getElementById("hero-video").paused, boton: document.getElementById("hero-pausa").getAttribute("aria-label"), visible: !document.getElementById("hero-pausa").hidden, sonido: !document.getElementById("hero-sonido").hidden }));
      ok("Con " + caso + ": el video no arranca ni se pide; queda la carátula con los botones \"Reproducir el video\" y \"Sonido\"", q.pausado && q.boton === "Reproducir el video" && q.visible && q.sonido && !video.length, JSON.stringify(q) + " " + video.join(" "));
      await p2.locator("#hero-pausa").click(); await p2.waitForTimeout(1500);
      ok("Con " + caso + ": si la persona lo pide, reproduce", await p2.evaluate(() => !document.getElementById("hero-video").paused) && video.length >= 1);
      await c2.close();
    }
  }

  // ---------- 5. Videos con sonido: no se piden antes de reproducir, reproducen, uno a la vez, medición ----------
  {
    const ctx = await navegador.newContext(VISTAS.celular); const page = await ctx.newPage(); const video = [], errores = [];
    page.on("request", (r) => { const u = new URL(r.url()).pathname; if (u.startsWith("/assets/video/") && u !== BUCLE) video.push(u); });
    page.on("pageerror", (e) => errores.push(e.message));
    const leer = () => page.evaluate(() => [...document.querySelectorAll("video[data-video]")].map((x) => { const boton = x.parentElement.querySelector(".vid-play"), fig = x.closest("figure"), tit = x.getAttribute("aria-labelledby"), desc = document.getElementById(x.getAttribute("aria-describedby"));
      return { id: x.dataset.video, vertical: fig.classList.contains("vid-v"), preload: x.getAttribute("preload"), inline: x.playsInline, auto: x.autoplay || x.muted, bucle: x.loop, poster: x.poster.replace(location.origin, ""), w: x.getAttribute("width"), h: x.getAttribute("height"),
        fuentes: [...x.querySelectorAll("source")].map((s) => s.getAttribute("src").split(".").pop() + ":" + s.type.split(";")[0] + (/opus|mp4a/.test(s.type) ? "+sonido" : "")).join(","), nombre: tit ? document.getElementById(tit).textContent : x.getAttribute("aria-label"), desc: !!desc && desc.textContent.length > 30, descALaVista: !!desc && !desc.classList.contains("sr"),
        boton: (boton.getAttribute("aria-label") || boton.textContent).trim(), botonVisible: !boton.hidden, respaldo: !!x.querySelector('a[href$=".mp4"]'), etiqueta: fig.querySelector(".vid-etq").textContent.trim(), meta: fig.querySelector(".vid-meta") ? fig.querySelector(".vid-meta").innerText : "",
        aLaVista: fig.querySelector("figcaption").classList.contains("sr") ? "" : [...fig.querySelectorAll("figcaption > :not(.sr)")].map((n) => n.textContent.trim()).join(" / "),
        caja: Math.round(x.getBoundingClientRect().width) + "×" + Math.round(x.getBoundingClientRect().height) }; }));
    const comun = (x) => x.preload === "none" && x.inline && !x.auto && x.fuentes === "webm:video/webm+sonido,mp4:video/mp4+sonido" && x.nombre && x.desc && !x.descALaVista && !x.meta && x.respaldo && x.botonVisible;
    const horizontal = (x) => !x.vertical && comun(x) && /video-\w+-960-v1\.webp$/.test(x.poster) && x.w === "1280" && x.h === "720" && x.boton === "Reproducir: " + x.nombre && x.aLaVista === x.nombre && !x.bucle;
    const vertical = (x) => x.vertical && comun(x) && /video-[\w-]+-540v-v1\.webp$/.test(x.poster) && x.w === "720" && x.h === "1280" && x.boton === "Ver el video: " + x.nombre && Math.abs(Number(x.caja.split("×")[1]) / Number(x.caja.split("×")[0]) - 16 / 9) < 0.02;
    const CLIPS = "ia-pareja:100 % con IA:Una pareja en selfie | ia-producto:100 % con IA:El producto, de cerca | ia-lago:100 % con IA:Editorial junto al lago";
    const lista = (v) => v.map((x) => x.id + ":" + x.etiqueta + ":" + x.aLaVista).join(" | ");
    await page.goto(BASE + "/planes/", { waitUntil: "networkidle" });
    igual("Enlace del cotizador a las muestras: baja a ellas en la misma página (el plan armado no se pierde)", await page.locator(".ia-nota a").evaluate((a) => a.innerText + " → " + a.getAttribute("href") + " [" + a.target + "] " + !!document.querySelector(a.getAttribute("href") + " video")), "Mira cómo se ven → #video-ia [] true");
    let v = await leer();
    igual("/planes/: una fila con los tres videos de producto; bajo cada uno, solo la ficha y el título", lista(v), CLIPS);
    ok("/planes/: los tres son verticales, con preload none, carátula, medidas, WebM y MP4 con sonido, texto alternativo oculto, enlace de respaldo y su botón", v.length === 3 && v.every(vertical), JSON.stringify(v[0]));
    await page.goto(BASE + "/como-funciona/", { waitUntil: "networkidle" }); v = await leer();
    ok("/como-funciona/: la cabecera lleva el reel del método, con su etiqueta \"Así trabajamos\"", v.length === 1 && v[0].id === "undia" && v[0].etiqueta === "Así trabajamos" && vertical(v[0]) && (await page.locator("#cabecera #video-undia").count()) === 1, JSON.stringify(v[0]));
    await page.goto(BASE + "/otros-servicios/", { waitUntil: "networkidle" });
    igual("Enlace de Otros servicios a los videos: ahora lleva a la página de videos con IA", await page.locator(".ia-cab a.enlace-ir").evaluate((a) => a.textContent.trim() + " → " + a.getAttribute("href")), "Ver videos hechos con IA → /contenido-con-ia/");
    await page.goto(BASE + "/planes/", { waitUntil: "domcontentloaded" }); await page.goto(BASE + "/#videos-ia", { waitUntil: "networkidle" }); await page.waitForTimeout(1500);
    ok("/#videos-ia (anuncios y bio) sigue llegando: ahora al avance de videos con IA, a la vista", await page.evaluate(() => { const t = document.getElementById("videos-ia").getBoundingClientRect().top; return t >= 0 && t < 200; }), await page.evaluate(() => Math.round(document.getElementById("videos-ia").getBoundingClientRect().top)));
    v = await leer();
    igual("Inicio: cinco videos con sonido: el reel del método, una fila con los tres de producto y el reel de por qué ahora", lista(v), "undia:Así trabajamos: | " + CLIPS + " | fomo:Por qué no dejarlo para después:");
    ok("Inicio: los cinco son verticales y cumplen lo mismo; ya no hay cortos horizontales ni descripciones a la vista en el inicio", v.length === 5 && v.every(vertical) && (await page.locator(".vids, .vid-meta").count()) === 0, JSON.stringify(v.map((x) => [x.id, x.boton, x.caja])));
    igual("Los dos clips de música se repiten hasta que la persona los pausa; el de voces y los reels, no", v.filter((x) => x.bucle).map((x) => x.id).join(" "), "ia-producto ia-lago");
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 300) { window.scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 50)); } }); await page.waitForTimeout(800);
    igual("Antes de reproducir: cero peticiones de video en /planes/, /como-funciona/ y el inicio (con los cuadros de espera ya recorridos)", video.join(" "), "");
    const anda = async (id) => { for (let i = 0; i < 40; i++) { const t = await page.evaluate((id) => { const x = document.querySelector('video[data-video="' + id + '"]'); return x.paused ? -1 : x.currentTime; }, id); if (t > 0.4) return t; await page.waitForTimeout(250); } return 0; };
    await page.locator("#video-ia-pareja .vid-play").evaluate((b) => { b.scrollIntoView({ block: "center", behavior: "instant" }); b.click(); });
    const t0 = await anda("ia-pareja");
    ok("Un video de producto reproduce con sonido al tocarlo: el botón y la ficha desaparecen y quedan los controles del navegador", t0 > 0.4 && (await page.evaluate(() => { const x = document.querySelector('video[data-video="ia-pareja"]'); return !x.muted && x.volume > 0 && x.controls && x.parentElement.querySelector(".vid-play").hidden && getComputedStyle(x.parentElement.querySelector(".vid-etq")).display === "none"; })), "segundo " + t0);
    igual("Después de reproducir: una sola fuente pedida", [...new Set(video)].join(" "), "/assets/video/cj-ia-pareja-720v-v1.webm");
    await page.locator("#video-ia-lago .vid-play").evaluate((b) => { b.scrollIntoView({ block: "center", behavior: "instant" }); b.click(); });
    const t1 = await anda("ia-lago");
    ok("Uno a la vez: al reproducir otro, el primero se pausa", t1 > 0.4 && (await page.evaluate(() => document.querySelector('video[data-video="ia-pareja"]').paused)), "segundo " + t1);
    await page.waitForTimeout(6500);
    ok("El clip de música sigue andando después de sus 5 segundos (se repite)", await page.evaluate(() => !document.querySelector('video[data-video="ia-lago"]').paused));
    await page.locator("#video-fomo .vid-play").evaluate((b) => { b.scrollIntoView({ block: "center", behavior: "instant" }); b.click(); });
    const t4 = await anda("fomo");
    igual("Un solo video sonando a la vez en toda la página", (await page.evaluate(() => [...document.querySelectorAll("video[data-video]")].filter((x) => !x.paused).map((x) => x.dataset.video))).join(" ") + (t4 > 0.4 ? "" : " (no arrancó)"), "fomo");
    igual("Medición: VideoReproducido una sola vez por video, con su nombre", (await page.evaluate(() => window.dataLayer.filter((e) => e.event === "VideoReproducido").map((e) => e.content_name))).join(" "), "ia-pareja ia-lago fomo");
    igual("Los eventos de siempre no cambiaron en el inicio", (await page.evaluate(() => window.dataLayer.filter((e) => e.event !== "VideoReproducido").map((e) => e.event))).join(" "), "PageView");
    ok("El pie dice que las imágenes y los videos están hechos con IA", (await page.locator(".pie-ia").innerText()).trim() === "Las imágenes y los videos de este sitio los hicimos con IA.");

    // Página de videos con IA: los tres de producto y los tres cortos, cada grupo en su fila
    video.length = 0;
    await page.goto(BASE + "/contenido-con-ia/", { waitUntil: "networkidle" }); v = await leer();
    igual("/contenido-con-ia/: seis videos en dos grupos; bajo cada uno, solo la ficha \"100 % con IA\" y el título", lista(v), CLIPS + " | nieve:100 % con IA:Sin cámara y sin equipo | acantilado:100 % con IA:Un corto en un acantilado | bunker:100 % con IA:Un corto de ciencia ficción");
    ok("/contenido-con-ia/: los tres de producto son verticales y los tres cortos horizontales, cada grupo en su sección; sin duración, sin \"Publicado en…\" y sin descripción a la vista (pasó a texto alternativo)", v.slice(0, 3).every(vertical) && v.slice(3).every(horizontal)
      && (await page.evaluate(() => document.querySelectorAll("#videos video").length === 3 && document.querySelectorAll("#escenas video").length === 3 && !/Publicado en|\d+ s ·/.test(document.querySelector("main").innerText))), JSON.stringify(v[3]));
    const texto = await page.evaluate(() => document.documentElement.outerHTML);
    ok("La cifra y el llamado de TikTok del búnker no se repiten en ningún texto de la página", !/80\s?%|comenta IA|te explico|van a desaparecer/i.test(texto));
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 300) { window.scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 50)); } }); await page.waitForTimeout(800);
    igual("/contenido-con-ia/: antes de reproducir, cero peticiones de video", video.join(" "), "");
    ok("Los seis cuadros de espera cargaron", await page.evaluate(async () => (await Promise.all([...document.querySelectorAll("video[data-video]")].map((x) => new Promise((r) => { const i = new Image(); i.onload = () => r(i.naturalWidth === 960 || i.naturalWidth === 540); i.onerror = () => r(false); i.src = x.poster; })))).every(Boolean)));
    const b1 = page.locator("#video-nieve .vid-play"); await b1.evaluate((b) => b.scrollIntoView({ block: "center", behavior: "instant" }));
    const cont = await b1.evaluate((b) => { const lum = (c) => { const [r, g, bl] = c.match(/[\d.]+/g).map(Number).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
      const s = getComputedStyle(b), f = lum(s.backgroundColor), i = lum(getComputedStyle(b.querySelector("svg")).fill), r = b.getBoundingClientRect(); return { razon: Math.round((Math.max(f, i) + 0.05) / (Math.min(f, i) + 0.05) * 10) / 10, lado: Math.round(r.width), aro: /rgba\(1, 18, 11/.test(s.boxShadow) }; });
    ok("Botón de reproducir de los cortos: 64 px, fondo propio opaco con aro oscuro y contraste de sobra con su ícono", cont.lado === 64 && cont.aro && cont.razon >= 4.5, JSON.stringify(cont));
    await b1.click(); const tn = await anda("nieve");
    ok("Un corto reproduce (fuente WebM con AV1) al oprimir el botón; el botón grande y la ficha desaparecen y quedan los controles del navegador", tn > 0.4 && (await b1.isHidden()) && (await page.locator("#video-nieve .vid-etq").isHidden()) && (await page.evaluate(() => document.querySelector('video[data-video="nieve"]').controls)), "segundo " + tn);
    await page.locator("#video-ia-producto .vid-play").evaluate((b) => { b.scrollIntoView({ block: "center", behavior: "instant" }); b.click(); }); const tp = await anda("ia-producto");
    ok("Entre grupos también suena uno solo: al tocar un video de producto se pausa el corto", tp > 0.4 && (await page.evaluate(() => document.querySelector('video[data-video="nieve"]').paused)));
    // El búnker termina antes del llamado de TikTok: dura 22,9 s y el último cuadro es negro (fundido)
    const dur = await page.evaluate(async () => { const x = document.querySelector('video[data-video="bunker"]'); x.muted = true; x.preload = "auto"; x.load(); await new Promise((r) => { x.addEventListener("loadedmetadata", r, { once: true }); setTimeout(r, 8000); });
      const d = x.duration; x.currentTime = d - 0.04; await new Promise((r) => { x.addEventListener("seeked", r, { once: true }); setTimeout(r, 8000); });
      const c = document.createElement("canvas"); c.width = 64; c.height = 36; const g = c.getContext("2d"); g.drawImage(x, 0, 0, 64, 36); const p = g.getImageData(0, 0, 64, 36).data; let s = 0; for (let i = 0; i < p.length; i += 4) s += p[i] + p[i + 1] + p[i + 2];
      return { d: Math.round(d * 10) / 10, brillo: Math.round(s / (64 * 36 * 3)) }; });
    ok("El búnker dura 22,9 s (cortado antes de \"comenta IA y te explico\") y cierra en negro", dur.d === 22.9 && dur.brillo < 12, JSON.stringify(dur));
    // Los archivos de los clips traen pista de sonido de verdad (no solo lo dice el HTML)
    const conPista = await page.evaluate(async () => { const salida = {}; for (const n of ["pareja", "producto", "lago"]) { const x = document.createElement("video"); x.muted = true; x.preload = "auto"; x.src = "/assets/video/cj-ia-" + n + "-720v-v1.webm"; document.body.appendChild(x);
      try { await x.play(); await new Promise((r) => setTimeout(r, 700)); } catch (e) {} salida[n] = x.webkitAudioDecodedByteCount > 0 ? Math.round(x.duration * 10) / 10 : 0; x.pause(); x.remove(); } return salida; });
    ok("Los tres clips traen pista de sonido y duran lo que deben (10,1 · 5,4 · 5,4 s)", conPista.pareja >= 10 && conPista.pareja <= 10.3 && Math.abs(conPista.producto - 5.4) <= 0.1 && Math.abs(conPista.lago - 5.4) <= 0.1, JSON.stringify(conPista));
    igual("Videos: sin errores de consola", errores.join(" | "), "");
    await ctx.close();
  }

  // ---------- 6. Teclado ----------
  {
    const ctx = await navegador.newContext(VISTAS.celular); const page = await ctx.newPage(); await page.goto(BASE + "/contenido-con-ia/", { waitUntil: "networkidle" });
    await page.addStyleTag({ content: "html{scroll-behavior:auto!important}" });
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: "instant" })); await page.waitForTimeout(500);
    await page.locator('#cabecera a[href="/planes/#arma-tu-plan"]').focus();
    const paradas = [];
    for (let i = 0; i < 7; i++) { await page.keyboard.press("Tab"); paradas.push(await page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(), c = getComputedStyle(e), f = document.querySelector(".wa-flota.ver"), fr = f ? f.getBoundingClientRect() : null;
      return { q: e.getAttribute("aria-label") || e.textContent.replace(/\s+/g, " ").trim().slice(0, 40), foco: c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 2, libre: r.top >= 64 && r.bottom <= innerHeight && !(fr && r.bottom > fr.top && r.right > fr.left && r.left < fr.right) }; })); }
    igual("Con teclado, después de la cabecera: los tres videos de producto, los tres cortos y el botón del plan, sin pasar por controles ocultos", paradas.map((p) => p.q).join(" | "), "Ver el video: Una pareja en selfie | Ver el video: El producto, de cerca | Ver el video: Editorial junto al lago | Reproducir: Sin cámara y sin equipo | Reproducir: Un corto en un acantilado | Reproducir: Un corto de ciencia ficción | Armar mi plan con videos con IA");
    ok("…cada uno muestra el foco y nada fijo lo tapa", paradas.every((p) => p.foco && p.libre), JSON.stringify(paradas.filter((p) => !p.foco || !p.libre)));
    await page.locator('#video-bunker .vid-play').focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(1500);
    ok("Enter en el botón reproduce", await page.evaluate(() => !document.querySelector('video[data-video="bunker"]').paused));
    ok("En celular los videos de cada grupo van en una tira que se desliza, y la página no se desborda", await page.evaluate(() => ["#videos .clips", "#escenas .vids"].every((s) => { const t = document.querySelector(s); return t.classList.contains("tira") && t.scrollWidth > t.clientWidth + 5; }) && document.documentElement.scrollWidth <= innerWidth));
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
    const cuantos = { "/": 5, "/planes/": 3, "/contenido-con-ia/": 6, "/como-funciona/": 1, "/otros-servicios/": 0, "/portafolios/": 0 };
    for (const ruta of PAGINAS) {
      const page = await ctx.newPage(); page.on("request", (r) => { if (r.url().includes("/assets/video/")) video.push(r.url()); });
      await page.goto(BASE + ruta, { waitUntil: "networkidle" });
      for (let y = 0; y < 24000; y += 500) { await page.mouse.wheel(0, 500); await page.waitForTimeout(40); }
      await page.waitForLoadState("networkidle"); await page.waitForTimeout(300);
      const d = await page.evaluate(() => ({ malas: [...document.querySelectorAll("main img")].filter((i) => getComputedStyle(i.closest("picture")).display !== "none" && i.getBoundingClientRect().right > 0 && i.getBoundingClientRect().left < innerWidth && (!i.naturalWidth || getComputedStyle(i).opacity !== "1" || getComputedStyle(i.closest(".rev") || i).opacity !== "1")).map((i) => i.currentSrc.split("/").pop()),
        videos: [...document.querySelectorAll("video[data-video]")].map((x) => x.controls && x.getBoundingClientRect().height > 100 && x.parentElement.querySelector(".vid-play").hidden),
        bucle: (() => { const x = document.getElementById("hero-video"); return !x ? null : x.controls && x.muted && !!x.poster && document.getElementById("hero-pausa").hidden && document.getElementById("hero-sonido").hidden && x.getBoundingClientRect().height > 100; })() }));
      ok("Sin JavaScript · " + ruta + ": las imágenes se ven", !d.malas.length, d.malas.join(" "));
      ok("Sin JavaScript · " + ruta + ": sus " + cuantos[ruta] + " videos con cuadro de espera y los controles del navegador, sin los botones propios" + (ruta === "/" ? "; el de la primera pantalla con su carátula y sus controles, sin los botones de pausa y sonido" : ""), d.videos.length === cuantos[ruta] && d.videos.every(Boolean) && (ruta !== "/" || d.bucle === true), JSON.stringify(d));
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
