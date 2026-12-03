// Pruebas del sitio completo: páginas, menú y pie, enlaces, direcciones viejas, referencia de campaña, sin JavaScript,
// desbordes, contraste y lo fijo de abajo en celular. Uso: node pruebas/sitio.test.js
const fs = require("fs"), path = require("path");
const { playwright, iniciar, RAIZ, PAGINAS, TODAS } = require("./apoyo");
const { chromium } = playwright();
const PUERTO = 4181, BASE = "http://127.0.0.1:" + PUERTO;
const WA = "https://wa.me/573009867822?text=";
const ARCHIVO = { "/": "index.html", "/planes/": "planes/index.html", "/contenido-con-ia/": "contenido-con-ia/index.html", "/como-funciona/": "como-funciona/index.html", "/otros-servicios/": "otros-servicios/index.html", "/portafolios/": "portafolios/index.html", "/404.html": "404.html" };
const resultados = [];
function ok(nombre, condicion, detalle) { resultados.push({ nombre, pasa: !!condicion, detalle: detalle == null ? "" : String(detalle) }); }
function igual(nombre, obtenido, esperado) { ok(nombre, obtenido === esperado, "obtenido: " + JSON.stringify(obtenido) + (obtenido === esperado ? "" : " · esperado: " + JSON.stringify(esperado))); }
const leer = (ruta) => fs.readFileSync(path.join(RAIZ, ARCHIVO[ruta]), "utf8");
const mensaje = (href) => decodeURIComponent(href.replace(WA, ""));
// Espera a que la página deje de moverse (los saltos a un ancla van con desplazamiento suave).
async function quieta(page) { let antes = -1; for (let i = 0; i < 40; i++) { const y = await page.evaluate(() => Math.round(scrollY)); if (y === antes) return; antes = y; await page.waitForTimeout(150); } }

function vigilar(page) {
  page._errores = []; page._externas = []; page._fallidas = [];
  page.on("pageerror", (e) => page._errores.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") page._errores.push(m.text()); });
  page.on("request", (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith("data:")) page._externas.push(r.url()); });
  // Un video que se deja de mirar (un clip que sale de la pantalla) corta su descarga: eso no es una petición fallida
  page.on("requestfailed", (r) => { if (!(/\/assets\/video\//.test(r.url()) && /ERR_ABORTED/.test((r.failure() || {}).errorText || ""))) page._fallidas.push(r.url()); });
  page.on("response", (r) => { if (r.status() >= 400) page._fallidas.push(r.status() + " " + r.url()); });
  return page;
}

(async () => {
  const servidor = await iniciar(PUERTO);
  const navegador = await chromium.launch();
  const nuevo = async (ancho, alto, extra) => {
    const ctx = await navegador.newContext(Object.assign({ viewport: { width: ancho, height: alto || 844 }, isMobile: ancho < 700, hasTouch: ancho < 700 }, extra || {}));
    await ctx.route(/wa\.me|whatsapp\.com|facebook\.(net|com)/, (r) => r.abort());
    return ctx;
  };

  // ---------- 1. Bloques compartidos: cabecera, cierre y pie idénticos en las siete páginas ----------
  const bloque = (html, nombre) => {
    const m = html.match(new RegExp("<!-- ===== BLOQUE COMPARTIDO · " + nombre + " ·[\\s\\S]*?<!-- ===== FIN DEL BLOQUE COMPARTIDO · " + nombre + " ===== -->"));
    return m ? m[0].replace(/ aria-current="page"/g, "") : null;
  };
  for (const nombre of ["CABECERA", "CIERRE", "PIE"]) {
    const fuente = bloque(leer("/"), nombre);
    ok("Bloque " + nombre + ": existe en index.html (la fuente)", !!fuente && fuente.length > 300, fuente ? fuente.length + " caracteres" : "no está");
    for (const ruta of TODAS.slice(1)) igual("Bloque " + nombre + " idéntico en " + ARCHIVO[ruta], bloque(leer(ruta), nombre) === fuente, true);
  }
  for (const ruta of TODAS) {
    const html = leer(ruta), actuales = [...html.matchAll(/<a href="([^"]+)" aria-current="page"/g)].map((m) => m[1]);
    igual("Página actual marcada en el menú y en el pie · " + ruta, actuales.join(" "), ruta === "/404.html" ? "" : ruta + " " + ruta);
  }
  ok("El menú va escrito en el HTML, no lo inyecta el JavaScript", !/menu-lista|<nav/.test(fs.readFileSync(path.join(RAIZ, "assets/js/app.js"), "utf8")));

  // ---------- 2. Cada página: carga, consola, red, h1, título, descripción, canónica, imágenes ----------
  const titulos = {}, descripciones = {};
  const enlaces = new Set();
  for (const ancho of [360, 768, 1280]) {
    const ctx = await nuevo(ancho, ancho < 700 ? 780 : 900);
    for (const ruta of TODAS) {
      const page = vigilar(await ctx.newPage());
      const resp = await page.goto(BASE + ruta, { waitUntil: "networkidle" });
      await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 40)); } window.scrollTo({ top: 0, behavior: "instant" }); });   // "instant": con el desplazamiento suave de la página no alcanzaría a bajar
      await page.waitForLoadState("networkidle"); await page.waitForTimeout(300);
      const d = await page.evaluate(() => ({
        ancho: document.documentElement.scrollWidth, vista: document.documentElement.clientWidth, h1: [...document.querySelectorAll("h1")].map((h) => h.innerText.replace(/\s+/g, " ").trim()),
        lang: document.documentElement.lang, titulo: document.title, desc: (document.querySelector('meta[name="description"]') || {}).content || "",
        canon: (document.querySelector('link[rel="canonical"]') || {}).href || "", og: ["og:title", "og:description", "og:image"].every((p) => document.querySelector('meta[property="' + p + '"]')),
        imgs: [...document.querySelectorAll("img")].filter((i) => !i.hasAttribute("alt") || !i.getAttribute("width") || !i.getAttribute("height") || !i.naturalWidth).length,
        salto: (document.querySelector(".salto") || {}).hash === "#principal" && !!document.getElementById("principal"),
        niveles: (() => { let antes = 0, malos = 0; document.querySelectorAll("h1,h2,h3,h4").forEach((h) => { const n = Number(h.tagName[1]); if (n > antes + 1) malos++; antes = n; }); return malos; })(),
        enlaces: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")),
      }));
      const marca = ruta + " a " + ancho + " px";
      ok("Carga " + marca + ": 200, sin errores de consola, sin fallidas ni otros dominios", resp.status() === 200 && !page._errores.length && !page._fallidas.length && !page._externas.length, [resp.status()].concat(page._errores, page._fallidas, page._externas).join(" | "));
      ok("Sin desborde horizontal · " + marca, d.ancho <= d.vista, d.ancho + " de " + d.vista);
      if (ancho === 360) {
        igual("Un solo h1 · " + ruta, d.h1.length, 1);
        ok("lang es-CO, imágenes con alt y medidas, enlace para saltar al contenido, encabezados en orden · " + ruta, d.lang === "es-CO" && d.imgs === 0 && d.salto && d.niveles === 0, [d.lang, "imágenes malas " + d.imgs, "salto " + d.salto, "saltos de nivel " + d.niveles].join(" · "));
        ok("Etiquetas para compartir · " + ruta, d.og);
        if (ruta !== "/404.html") {
          igual("Canónica · " + ruta, d.canon, "https://www.cjcasadigital.com" + ruta);
          titulos[ruta] = d.titulo; descripciones[ruta] = d.desc;
          ok("Título y descripción con largo razonable · " + ruta, d.titulo.length >= 20 && d.titulo.length <= 65 && d.desc.length >= 60 && d.desc.length <= 160, d.titulo.length + " y " + d.desc.length + " caracteres");
        }
        d.enlaces.forEach((e) => enlaces.add(ruta + " → " + e));
      }
      await page.close();
    }
    await ctx.close();
  }
  igual("Títulos únicos en las seis páginas", new Set(Object.values(titulos)).size, 6);
  igual("Descripciones únicas en las seis páginas", new Set(Object.values(descripciones)).size, 6);

  // ---------- 3. Todos los enlaces internos y sus anclas llevan a algo que existe ----------
  {
    const ctx = await nuevo(1280, 900); const page = await ctx.newPage();
    const destinos = {};   // dirección sin ancla → { estado, ids }
    let internos = 0; const rotos = [], otros = new Set();
    for (const par of enlaces) {
      const [origen, href] = par.split(" → ");
      if (/^(https:\/\/wa\.me\/573009867822\?text=|mailto:cjcasadigital@gmail\.com$|https:\/\/www\.cjcasadigital\.com\/$)/.test(href)) continue;
      if (!href.startsWith("/") && !href.startsWith("#")) { otros.add(href); continue; }
      internos++;
      const url = new URL(href, BASE + origen), sinAncla = url.pathname;
      if (!destinos[sinAncla]) {
        if (/\.pdf$/.test(sinAncla)) { const r = await page.request.get(BASE + sinAncla); destinos[sinAncla] = { estado: r.status(), ids: [], tipo: r.headers()["content-type"], peso: (await r.body()).length }; }
        else { const r = await page.goto(BASE + sinAncla, { waitUntil: "domcontentloaded" }); destinos[sinAncla] = { estado: r.status(), ids: await page.evaluate(() => [...document.querySelectorAll("[id]")].map((e) => e.id)) }; }
      }
      const dst = destinos[sinAncla];
      if (dst.estado !== 200 || (url.hash && !dst.ids.includes(decodeURIComponent(url.hash.slice(1))))) rotos.push(par + " (" + dst.estado + ")");
    }
    ok("Todos los enlaces internos y anclas llevan a algo que existe (" + internos + " enlaces en las seis páginas)", internos >= 80 && !rotos.length, rotos.join(" | "));
    igual("No hay enlaces a otros sitios fuera de WhatsApp, el correo y la dirección propia", [...otros].join(" "), "");
    const pdfs = Object.keys(destinos).filter((k) => /\.pdf$/.test(k)).sort();
    igual("Los cinco PDF siguen en su dirección", pdfs.join(" "), "/portafolios/cj-planes-de-contenido.pdf /portafolios/cj-portafolio-general.pdf /portafolios/cj-scale-ai.pdf /portafolios/cj-speak.pdf /portafolios/cj-start-content.pdf");
    for (const k of pdfs) ok("PDF abre: " + k, destinos[k].estado === 200 && /pdf/.test(destinos[k].tipo) && destinos[k].peso > 50000, destinos[k].estado + " · " + Math.round(destinos[k].peso / 1024) + " KB");
    // Cada PDF en la página de su tema, además de Portafolios y el pie
    const principal = (ruta) => leer(ruta).split('<main id="principal">')[1].split("<!-- ===== BLOQUE COMPARTIDO · CIERRE")[0];
    ok("PDF en su contexto: Planes de contenido y Start Content en /planes/", /cj-planes-de-contenido\.pdf/.test(principal("/planes/")) && /cj-start-content\.pdf/.test(principal("/planes/")));
    ok("PDF en su contexto: Speak, Scale AI y Portafolio general en /otros-servicios/", ["cj-speak.pdf", "cj-scale-ai.pdf", "cj-portafolio-general.pdf"].every((f) => principal("/otros-servicios/").includes(f)));
    igual("Portafolios: los cinco con \"Abrir PDF\" y el enlace a su página", (principal("/portafolios/").match(/Abrir PDF/g) || []).length + " · " + [...principal("/portafolios/").matchAll(/class="enlace-ir" href="([^"]+)"/g)].map((m) => m[1]).join(" "), "5 · / /planes/ /planes/#arma-tu-plan /otros-servicios/#speak /planes/#start-content");
    igual("Pie: los cinco PDF", (leer("/").split("BLOQUE COMPARTIDO · PIE")[1].match(/\.pdf"/g) || []).length, 5);
    // 404 y archivos para buscadores
    const perdida = await page.goto(BASE + "/una/direccion/que-no-existe", { waitUntil: "networkidle" });
    ok("Una dirección que no existe entrega la 404, con su menú y sus enlaces desde la raíz", perdida.status() === 404 && (await page.locator("h1").innerText()).trim().toUpperCase() === "ESTA PÁGINA NO EXISTE" && (await page.locator('main a[href="/"]').count()) === 1 && (await page.locator(".marca img").first().evaluate((i) => i.naturalWidth > 0)));
    ok("La 404 no se indexa", /<meta name="robots" content="noindex">/.test(leer("/404.html")));
    const mapa = fs.readFileSync(path.join(RAIZ, "sitemap.xml"), "utf8"), robots = fs.readFileSync(path.join(RAIZ, "robots.txt"), "utf8");
    igual("sitemap.xml: las seis páginas", [...mapa.matchAll(/<loc>https:\/\/www\.cjcasadigital\.com([^<]*)<\/loc>/g)].map((m) => m[1]).join(" "), PAGINAS.join(" "));
    ok("robots.txt apunta al sitemap", /Sitemap: https:\/\/www\.cjcasadigital\.com\/sitemap\.xml/.test(robots));
    const sinBarra = await page.goto(BASE + "/planes", { waitUntil: "domcontentloaded" });
    igual("/planes (sin barra final) termina en /planes/", page.url().replace(BASE, ""), "/planes/");
    await ctx.close();
  }

  // ---------- 4. Direcciones de cuando era una sola página ----------
  {
    const ctx = await nuevo(390, 844); const page = vigilar(await ctx.newPage());
    const viejas = { cotizador: "/planes/#arma-tu-plan", planes: "/planes/#planes", contenido: "/planes/#contenido", incluye: "/planes/#incluye", preguntas: "/planes/#preguntas",
      ia: "/otros-servicios/", como: "/como-funciona/#proceso", problema: "/como-funciona/", giro: "/como-funciona/", treinta: "/como-funciona/#proceso" };
    for (const [vieja, nueva] of Object.entries(viejas)) {
      await page.goto(BASE + "/planes/", { waitUntil: "domcontentloaded" });   // para que cada una sea una navegación completa
      await page.goto(BASE + "/#" + vieja, { waitUntil: "networkidle" });
      const destino = page.url().replace(BASE, ""), id = nueva.split("#")[1];
      ok("/#" + vieja + " → " + nueva, destino === nueva && (!id || (await page.locator("#" + id).count()) === 1), destino);
    }
    await page.goto(BASE + "/planes/", { waitUntil: "domcontentloaded" });
    await page.goto(BASE + "/?utm_campaign=promo#cotizador", { waitUntil: "networkidle" });
    igual("Una dirección vieja con campaña conserva la campaña", page.url().replace(BASE, ""), "/planes/?utm_campaign=promo#arma-tu-plan");
    await page.goto(BASE + "/#inicio", { waitUntil: "networkidle" });
    igual("/#inicio y las anclas que siguen en el inicio no se mueven", page.url().replace(BASE, ""), "/#inicio");
    igual("Sin errores al reenviar", page._errores.join(" | "), "");
    await ctx.close();
    // Sin JavaScript no hay reenvío: el inicio conserva esos id, sobre el bloque que lleva a la página nueva
    const sj = await nuevo(390, 844, { javaScriptEnabled: false }); const p2 = await sj.newPage();
    await p2.goto(BASE + "/#cotizador", { waitUntil: "networkidle" });
    const estan = await p2.evaluate((ids) => ids.filter((id) => { const e = document.getElementById(id); if (!e) return false; const cerca = e.closest("li, section"); return !!cerca.querySelector('a[href^="/planes/"], a[href^="/otros-servicios/"], a[href^="/como-funciona/"]'); }), Object.keys(viejas));
    igual("Sin JavaScript: los id viejos siguen en el inicio, junto al enlace a su página nueva", estan.length, Object.keys(viejas).length);
    await sj.close();
  }

  // ---------- 5. Menú: escritorio y hamburguesa del celular, con teclado ----------
  {
    const ctx = await nuevo(1280, 900); const page = await ctx.newPage();
    await page.goto(BASE + "/como-funciona/", { waitUntil: "networkidle" });
    igual("Menú de escritorio: cinco ítems y el botón", (await page.locator(".menu-lista a:visible").evaluateAll((as) => as.map((a) => a.innerText.trim() + "→" + a.getAttribute("href")))).join(" · ") + " · [" + (await page.locator("#barra-plan").innerText()).trim() + "→" + (await page.locator("#barra-plan").getAttribute("href")) + "]",
      "Planes y precios→/planes/ · Videos con IA→/contenido-con-ia/ · Cómo funciona→/como-funciona/ · Otros servicios→/otros-servicios/ · Portafolios→/portafolios/ · [Arma tu plan→/planes/#arma-tu-plan]");
    ok("Menú de escritorio: sin hamburguesa, y la página actual resaltada", !(await page.locator("#menu-btn").isVisible()) && (await page.locator('.menu-lista a[aria-current="page"]').innerText()).trim() === "Cómo funciona");
    igual("La barra queda fija al bajar", await page.evaluate(async () => { window.scrollTo(0, 1500); await new Promise((r) => setTimeout(r, 200)); return Math.round(document.getElementById("barra").getBoundingClientRect().top); }), 0);
    await page.locator('.menu-lista a[href="/portafolios/"]').click(); await page.waitForURL(/portafolios/);
    igual("Un clic del menú lleva a la página", page.url().replace(BASE, ""), "/portafolios/");
    await ctx.close();
  }
  for (const ancho of [360, 390]) {
    const ctx = await nuevo(ancho, 780); const page = vigilar(await ctx.newPage());
    await page.goto(BASE + "/otros-servicios/", { waitUntil: "networkidle" });
    const barra = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const l = r(".barra .marca img"), c = r("#barra-plan"), b = r("#menu-btn");
      return { logo: Math.round(l.width), orden: l.right <= c.left && c.right <= b.left, cabe: b.right <= innerWidth - 8, boton: Math.round(b.width) + "×" + Math.round(b.height), cta: Math.round(c.height) }; });
    ok("Celular " + ancho + " px: logo de 100 px o más, \"Arma tu plan\" visible sin abrir el menú y hamburguesa a la derecha", barra.logo >= 100 && barra.orden && barra.cabe && barra.boton === "44×44" && barra.cta >= 44, JSON.stringify(barra));
    if (ancho !== 390) { await ctx.close(); continue; }
    const estado = () => page.evaluate(() => ({ abierto: document.getElementById("menu-btn").getAttribute("aria-expanded"), rotulo: document.getElementById("menu-btn").getAttribute("aria-label"),
      visible: getComputedStyle(document.getElementById("menu")).display !== "none", inerte: document.querySelector("main").hasAttribute("inert") && document.querySelector("footer").hasAttribute("inert"),
      foco: (document.activeElement.innerText || document.activeElement.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim(), enBarra: document.getElementById("barra").contains(document.activeElement) }));
    let e = await estado();
    ok("Hamburguesa: cerrado al cargar", e.abierto === "false" && !e.visible && e.rotulo === "Abrir el menú", JSON.stringify(e));
    await page.locator("#menu-btn").focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(350); e = await estado();
    ok("Hamburguesa: Enter lo abre, cambia el rótulo y deja inerte el resto de la página", e.abierto === "true" && e.visible && e.rotulo === "Cerrar el menú" && e.inerte, JSON.stringify(e));
    igual("Menú del celular: ocho ítems con su línea", (await page.locator(".menu-lista a").evaluateAll((as) => as.map((a) => a.querySelector("b").innerText + " (" + a.querySelector("span").innerText + ")"))).join(" · "),
      "Inicio (Qué hacemos y por dónde empezar) · Planes y precios (Planes desde $1.600.000 al mes) · Arma tu plan (Escoge y mira el precio) · Videos con IA (Míralos y súmalos a tu plan) · Cómo funciona (El Método Un Día, paso a paso) · Otros servicios (Página web, automatización, capacitación y Speak) · Portafolios (Los cinco PDF para leer o reenviar) · Preguntas (Tiempo, pauta, garantía y cómo empezar)");
    igual("Menú del celular: al final, Arma tu plan y WhatsApp", (await page.locator(".menu-fin a").evaluateAll((as) => as.map((a) => a.innerText.trim()))).join(" · "), "Arma tu plan · Escríbenos por WhatsApp");
    ok("Menú del celular: ocupa la pantalla debajo de la barra y marca la página actual", await page.evaluate(() => { const r = document.getElementById("menu").getBoundingClientRect(); return r.left === 0 && Math.round(r.right) === innerWidth && Math.round(r.bottom) === innerHeight && Math.round(r.top) === Math.round(document.getElementById("barra").getBoundingClientRect().bottom); }) && (await page.locator('.menu-lista a[aria-current="page"] b').innerText()) === "Otros servicios");
    await page.keyboard.press("Tab"); e = await estado();
    ok("Hamburguesa: Tab entra al menú por el primer ítem", e.foco.startsWith("Inicio"), e.foco);
    const recorrido = [e.foco.split(" Qué")[0]]; let fuera = 0;
    for (let i = 0; i < 14; i++) { await page.keyboard.press("Tab"); e = await estado(); if (!e.enBarra) fuera++; recorrido.push(e.foco.slice(0, 22)); }
    ok("Hamburguesa: el foco no sale del menú mientras está abierto (da la vuelta)", fuera === 0 && recorrido.filter((x) => x.startsWith("Inicio")).length === 2, recorrido.join(" › "));
    await page.locator("#menu-btn").focus(); await page.keyboard.press("Shift+Tab"); e = await estado();
    ok("Hamburguesa: Mayús+Tab desde el botón va al logo y sigue dentro", e.enBarra, e.foco);
    await page.keyboard.press("Escape"); await page.waitForTimeout(200); e = await estado();
    ok("Hamburguesa: Escape lo cierra, devuelve el foco al botón y la página deja de estar inerte", e.abierto === "false" && !e.visible && e.foco === "Abrir el menú" && !e.inerte, JSON.stringify(e));
    await page.keyboard.press("Space"); await page.waitForTimeout(250);
    ok("Hamburguesa: la barra espaciadora también abre", (await estado()).abierto === "true");
    await page.locator("#menu-btn").click(); await page.waitForTimeout(200);
    ok("Hamburguesa: el mismo botón cierra", (await estado()).abierto === "false");
    await page.locator("#menu-btn").click(); await page.locator('.menu-lista a[href="/planes/#preguntas"]').click(); await page.waitForURL(/planes\/#preguntas/); await page.waitForLoadState("networkidle"); await quieta(page);
    ok("Menú del celular: \"Preguntas\" lleva a /planes/#preguntas y la sección queda a la vista, debajo de las barras", await page.evaluate(() => { const t = document.getElementById("preguntas").getBoundingClientRect().top; return t >= 100 && t < 260; }), await page.evaluate(() => Math.round(document.getElementById("preguntas").getBoundingClientRect().top)));
    await page.locator("#menu-btn").click(); await page.locator('.menu-lista a[href="/planes/#arma-tu-plan"]').click(); await page.waitForTimeout(900);
    ok("Menú del celular: un ancla de la misma página cierra el menú y baja", (await estado()).abierto === "false" && page.url().endsWith("#arma-tu-plan"));
    igual("Menú: sin errores de consola", page._errores.join(" | "), "");
    await ctx.close();
  }

  // ---------- 6. Fijo abajo en celular: barra del plan en /planes/, WhatsApp en las demás. Un solo número ----------
  {
    const ctx = await nuevo(390, 844); const numeros = new Set();
    for (const ruta of TODAS) {
      const page = await ctx.newPage(); await page.goto(BASE + ruta, { waitUntil: "networkidle" });
      const antes = await page.evaluate(() => { const f = document.getElementById("wa-flota"); return f ? getComputedStyle(f).visibility : "no hay"; });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight * 0.5)); await page.waitForTimeout(600);
      const d = await page.evaluate(() => { const v = (e) => !!e && getComputedStyle(e).visibility === "visible" && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().bottom <= innerHeight + 1 && e.getBoundingClientRect().top > innerHeight - 120;
        return { barra: document.querySelectorAll(".plan-barra").length, flota: document.querySelectorAll(".wa-flota").length, barraVisible: v(document.querySelector(".plan-barra")), flotaVisible: v(document.querySelector(".wa-flota")),
          alto: document.querySelector(".wa-flota") ? Math.round(document.querySelector(".wa-flota").getBoundingClientRect().height) : 0, wa: [...document.querySelectorAll('a[href*="wa.me"], a[href*="whatsapp"]')].map((a) => a.getAttribute("href")) }; });
      d.wa.forEach((h) => numeros.add((h.match(/wa\.me\/(\d+)/) || [0, "otro: " + h])[1]));
      if (ruta === "/planes/") ok("Fijo abajo en /planes/: la barra del plan, sin botón flotante", d.barra === 1 && d.flota === 0 && d.barraVisible, JSON.stringify(d).slice(0, 90));
      else ok("Fijo abajo en " + ruta + ": WhatsApp flotante (aparece al bajar), sin barra del plan", d.barra === 0 && d.flota === 1 && antes === "hidden" && d.flotaVisible && d.alto >= 44, antes + " → " + JSON.stringify(d).slice(0, 90));
      if (ruta === "/") igual("WhatsApp flotante: su mensaje y su nombre accesible", mensaje(await page.locator("#wa-flota").getAttribute("href")) + " · " + (await page.locator("#wa-flota").getAttribute("aria-label")), "Hola, CJ. Vi la página y quiero mi diagnóstico de 15 minutos. · Escríbenos por WhatsApp");
      await page.close();
    }
    igual("Un solo número de WhatsApp en todo el sitio", [...numeros].join(" "), "573009867822");
    await ctx.close();
    const esc = await nuevo(1280, 900); const p2 = await esc.newPage(); await p2.goto(BASE + "/", { waitUntil: "networkidle" }); await p2.evaluate(() => window.scrollTo(0, 1200)); await p2.waitForTimeout(400);
    ok("En escritorio no hay botón flotante", !(await p2.locator("#wa-flota").isVisible()));
    await esc.close();
  }

  // ---------- 7. La referencia de campaña no se pierde al navegar ----------
  {
    const ctx = await nuevo(390, 844); const page = vigilar(await ctx.newPage());
    await page.goto(BASE + "/?utm_campaign=noviembre&utm_source=instagram", { waitUntil: "networkidle" });
    ok("Con campaña, los enlaces de WhatsApp del inicio ya llevan la referencia", mensaje(await page.locator(".acciones a[data-wa]").getAttribute("href")).endsWith(" Ref: noviembre"));
    await page.locator('.busca[href="/planes/"]').click(); await page.waitForURL(/\/planes\/$/); await page.waitForLoadState("networkidle");
    igual("Del inicio a /planes/ por una tarjeta: el plan sigue llevando la referencia", mensaje(await page.locator("#r-wa").getAttribute("href")), "Hola, CJ. Armé este plan en la página: Plan 8 (6 videos y 2 carruseles). Mensual: $1.600.000. Quiero mi diagnóstico de 15 minutos. Ref: noviembre");
    await page.goto(BASE + "/otros-servicios/", { waitUntil: "networkidle" });
    ok("…y también los \"Háblanos\" de Otros servicios", mensaje(await page.locator("#ia .serv a").first().getAttribute("href")) === "Hola, CJ. Quiero una página web para mi negocio. Ref: noviembre");
    await page.goto(BASE + "/planes/", { waitUntil: "networkidle" });
    await page.locator("#cal .cal-red button:nth-child(2)").evaluate((b) => { b.scrollIntoView({ block: "center" }); b.click(); });
    await page.locator("#cal-armar").evaluate((a) => a.click()); await page.waitForURL(/contenidos=9/); await page.waitForLoadState("networkidle"); await page.waitForTimeout(700);
    igual("Del calendario al cotizador: cantidad y referencia", mensaje(await page.locator("#r-wa").getAttribute("href")), "Hola, CJ. Armé este plan en la página: Plan 9 (7 videos y 2 carruseles). Mensual: $1.800.000. Quiero mi diagnóstico de 15 minutos. Ref: noviembre");
    await page.goto(BASE + "/planes/?utm_source=facebook", { waitUntil: "networkidle" });
    ok("Una campaña nueva reemplaza la anterior", mensaje(await page.locator("#r-wa").getAttribute("href")).endsWith(" Ref: facebook"));
    igual("Referencia: sin errores de consola", page._errores.join(" | "), "");
    const otra = await ctx.newPage(); await otra.goto(BASE + "/planes/", { waitUntil: "networkidle" });
    ok("Otra visita (otra pestaña) sin campaña no hereda la referencia", !/Ref:/.test(mensaje(await otra.locator("#r-wa").getAttribute("href"))));
    // Si el navegador no deja guardar, la página no se rompe
    const cerrado = await nuevo(390, 844); await cerrado.addInitScript(() => { Object.defineProperty(window, "sessionStorage", { get() { throw new Error("bloqueado"); } }); });
    const p3 = vigilar(await cerrado.newPage()); await p3.goto(BASE + "/planes/?utm_campaign=prueba", { waitUntil: "networkidle" });
    ok("Sin permiso para guardar en el navegador: no hay errores y la referencia de la dirección sirve", !p3._errores.length && mensaje(await p3.locator("#r-wa").getAttribute("href")).endsWith(" Ref: prueba"), p3._errores.join(" | "));
    await cerrado.close(); await ctx.close();
  }

  // ---------- 8. Inicio: tarjetas, tres pasos, precios desde CJ_PLAN, medición ----------
  {
    const ctx = await nuevo(390, 844); const page = vigilar(await ctx.newPage()); await page.goto(BASE + "/", { waitUntil: "networkidle" });
    const txt = (sel) => page.locator(sel).evaluateAll((es) => es.map((e) => e.textContent.replace(/\s+/g, " ").trim()));
    igual("Inicio: titular, bajada y botones", (await txt("#inicio h1, #inicio .sub, #inicio .acciones a")).join(" | "), "Que te vea la gente que te puede comprar | Hacemos el contenido de tu marca para que se vea profesional, se entienda y le llegue a quien debe. Tú grabas un día al mes. | Arma tu plan | Escríbenos por WhatsApp");
    igual("Inicio: el precio \"desde\" va en una sola línea pequeña, con las cifras de CJ_PLAN", (await txt(".hero-desde")).join(""), "Planes desde $1.600.000 al mes. Plan completo desde $2.500.000.");
    igual("Inicio: en orden, primera pantalla, qué cambia, método, videos con IA, por qué ahora, ¿qué buscas?, garantía y cierre", (await page.locator("main > section").evaluateAll((x) => x.map((e) => e.id))).join(" "), "inicio que-cambia metodo videos-ia por-que-ahora buscas garantia cierre");
    igual("Inicio: qué cambia en tu marca, en tres casos (la frase del dueño → qué hacemos → qué cambia)", (await txt("#que-cambia h2, #que-cambia .casos-sub")).join(" · ") + " · " + (await page.locator(".caso").evaluateAll((cs) => cs.map((c) => c.querySelector(".caso-frase").textContent + " [" + [...c.querySelectorAll("dt")].map((d) => d.textContent).join("/") + "] " + [...c.querySelectorAll("dd")].map((d) => d.textContent).join(" → ")))).join(" | "),
      "Qué cambia en tu marca · Tres casos. Mira cuál es el tuyo. · “Publico, pero no me ve la gente que me compra.” [Qué hacemos/Qué cambia] Definimos a quién quieres llegar y le ponemos pauta a tu mejor contenido.* → Tu contenido se le muestra a ese público. | “Publico, pero quiero que se vea más profesional.” [Qué hacemos/Qué cambia] Guion, dirección, luces PRO y edición en cada pieza. → Tu marca se ve cuidada en todo lo que publica. | “Quiero que más gente entienda mi marca y me escriba.” [Qué hacemos/Qué cambia] Un mensaje claro, todas las semanas, y pauta para llevarlo más lejos.* → Más gente sabe qué vendes: de ahí pueden salir más clientes.");
    ok("Inicio: los tres casos son una lista de tres, cada frase es un encabezado, la nota del asterisco está y el enlace lleva a qué cambia con cada plan; ya no están los renglones hoy / con nosotros ni los mini calendarios", (await page.locator("ol.casos > li.caso").count()) === 3 && (await page.locator(".caso h3.caso-frase").count()) === 3
      && (await txt("#que-cambia .letra-ch")).join("") === "*Con el plan completo." && (await page.locator("#que-cambia .enlace-ir").getAttribute("href")) === "/planes/#que-cambia" && (await txt("#que-cambia .enlace-ir")).join("") === "Ver qué cambia con cada plan" && (await page.locator("#que-cambia .rachas-red, .cambia-lista").count()) === 0);
    igual("Inicio: Método Un Día en corto: su frase, cinco pasos de una línea, el pie y el enlace", (await txt("#metodo .etq, #metodo h2, #metodo .met-cab .dest")).join(" · ") + " · " + (await page.locator("#metodo .met li").evaluateAll((ls) => ls.map((l) => l.querySelector(".n").textContent + " " + l.querySelector("h3").textContent + ": " + l.querySelector("p").textContent))).join(" | ") + " · " + (await txt("#metodo .met-pie, #metodo .met-ir")).join(" · "),
      "Cómo trabajamos · Método Un Día · Un día de grabación. Contenido todo el mes. · 1 Estrategia del mes: A quién llegarle y qué decir. | 2 Guiones: Cada pieza, escrita antes de grabar. | 3 El Día: Grabamos todo en una jornada. | 4 Entrega: Piezas editadas, listas para publicar. | 5 Publicación y pauta: Publicamos y le ponemos pauta. · Los pasos 1 y 5 vienen en el plan completo. · Ver el método paso a paso");
    ok("Inicio: los pasos 1 y 5 llevan la marca del plan completo, el 3 va resaltado, el enlace lleva al método; salieron \"Tu parte del mes\" y el calendario que se toca", (await page.locator("#metodo .met li.pc .n").allTextContents()).join("") === "15" && (await page.locator("#metodo .met li.dia h3").textContent()) === "El Día" && (await page.locator("#metodo .met-ir").getAttribute("href")) === "/como-funciona/"
      && (await page.locator("#cal, .met-parte").count()) === 0 && !/Tu parte del mes/.test(await page.locator("main").textContent()));
    igual("Inicio: el avance de videos con IA: antetítulo, título, línea y botón a la página", (await txt("#videos-ia .etq, #videos-ia h2, #videos-ia .cuerpo")).join(" | ") + " · " + (await page.locator("#videos-ia .avance-cab a").evaluateAll((as) => as.map((a) => a.textContent.trim() + "→" + a.getAttribute("href")))).join(" "),
      "Videos con IA | Cuesta creer que nadie los grabó | Videos hechos con IA para que tu marca se vea distinta y salga más sin grabar más. · Ver los videos con IA→/contenido-con-ia/");
    igual("Inicio: tu cliente ya está en redes: la cifra, la línea (que ya no la repite) y la fuente", (await txt("#por-que-ahora h2, #por-que-ahora .dato-n, #por-que-ahora .cuerpo, #por-que-ahora .fuente")).join(" | "), "Tu cliente ya está en redes | 47 % | Casi la mitad de los colombianos descubre productos nuevos ahí. Si este mes no sales, este mes ven a otros. | EY, Future Consumer Index 2025, Colombia.");
    ok("Inicio: el gráfico del dato tiene 47 puntos resaltados de 100", (await page.locator(".puntos i").count()) === 100 && (await page.locator(".puntos i.s").count()) === 47);
    igual("Inicio: ¿Qué buscas?, en cuatro renglones con su enlace", (await page.locator(".buscas a.busca").evaluateAll((as) => as.map((a) => a.querySelector("b").textContent + " · " + a.querySelector(".busca-ir").textContent.trim() + "→" + a.getAttribute("href")))).join(" | "),
      "Contenido para mis redes cada mes · Ver los planes→/planes/ | Empezar con algo pequeño · Ver Start Content→/planes/#start-content | Perderle el miedo a la cámara · Ver Speak→/otros-servicios/#speak | Página web, automatización o IA para mi negocio · Ver otros servicios→/otros-servicios/");
    ok("Inicio: todo el renglón se puede tocar (64 px de alto o más) y ya no trae precios ni líneas de logro", await page.locator(".busca").evaluateAll((as) => as.every((a) => { const r = a.getBoundingClientRect(), li = a.parentElement.getBoundingClientRect(); return r.width >= li.width - 1 && r.height >= 64 && r.height >= li.height - 1; })) && !/\$/.test(await page.locator("#buscas").textContent()));
    igual("Inicio: la garantía, en una línea antes del cierre", (await txt("#garantia p")).join(""), "Antes de empezar acordamos contigo cuántas piezas son y qué día las recibes. Eso lo garantizamos.");
    const orden = await page.evaluate(() => { const y = (s) => Math.round(document.querySelector(s).getBoundingClientRect().top + scrollY); return { boton: y(".acciones"), cambia: y("#que-cambia"), alto: innerHeight, pantallas: Math.round(document.documentElement.scrollHeight / innerHeight * 10) / 10,
      palabras: (document.querySelector("main").innerText.match(/[\p{L}\p{N}$%.]+/gu) || []).length }; });
    ok("Inicio en celular: titular y botones en la primera pantalla; la página no pasa de 10 pantallas ni de 650 palabras a la vista", orden.boton < orden.alto && orden.cambia > orden.boton && orden.pantallas <= 10 && orden.palabras <= 650, JSON.stringify(orden));
    await page.locator('.busca[href="/planes/#start-content"]').click(); await page.waitForURL(/start-content/); await page.waitForLoadState("networkidle"); await quieta(page);
    ok("Tarjeta \"algo pequeño\" llega a Start Content, a la vista", await page.evaluate(() => { const t = document.getElementById("start-content").getBoundingClientRect().top; return t >= 100 && t < 260; }));
    const precios = await page.evaluate(() => { const P = window.CJ.plan, f = window.CJ.pesos; return { sc: document.querySelector('#start-content [data-p="startContent"]').textContent === f(P.startContent.precio), valor: P.startContent.precio }; });
    ok("Start Content sale de CJ_PLAN.startContent", precios.sc && precios.valor === 1200000);
    await page.goto(BASE + "/otros-servicios/", { waitUntil: "networkidle" });
    igual("Otros servicios: las cuatro tarjetas de IA", (await page.locator("#ia .serv h3").allInnerTexts()).join(" | "), "Página web | Automatización de procesos | Capacitación en IA para tu equipo | Portafolio y presentaciones");
    igual("Otros servicios: cada \"Háblanos\" abre WhatsApp con su mensaje", (await page.locator("#ia .serv a").evaluateAll((as) => as.map((a) => decodeURIComponent(a.href.split("text=")[1])))).join(" | "), "Hola, CJ. Quiero una página web para mi negocio. | Hola, CJ. Quiero automatizar un proceso de mi negocio. | Hola, CJ. Quiero una capacitación en IA para mi equipo. | Hola, CJ. Quiero un portafolio o una presentación para mi negocio.");
    igual("Speak: precios desde CJ_PLAN.speak, y \"Sumarlo a mi plan\" lleva la opción", (await page.locator(".speak").evaluateAll((ls) => ls.map((l) => l.querySelector("h3").innerText + " · " + l.querySelector(".speak-d").innerText + " · " + l.querySelector(".speak-p").innerText.replace(/\s+/g, " ").trim() + " → " + l.querySelector("a").getAttribute("href")))).join(" | "),
      "SPEAK PRO · 4 clases · $800.000, una vez → /planes/?speak=pro#arma-tu-plan | SPEAK PRO MAX · 8 clases · $1.600.000, una vez → /planes/?speak=promax#arma-tu-plan");
    igual("Speak: mensaje de WhatsApp", mensaje(await page.locator("#speak a[data-wa]").getAttribute("href")), "Hola, CJ. Quiero saber más de Speak, las clases para hablar frente a cámara.");
    const capa = await page.evaluate(() => window.dataLayer.map((e) => e.event).join(","));
    ok("Medición igual en todas las páginas: PageView, sin píxel cargado", capa === "PageView" && (await page.evaluate(() => typeof window.fbq === "undefined")), capa);
    await page.goto(BASE + "/como-funciona/", { waitUntil: "networkidle" });
    igual("Cómo funciona: la línea de apoyo", (await page.locator("#cabecera .sub").textContent()), "Cómo hacemos que tu marca se vea profesional y le llegue a la gente correcta, paso a paso.");
    igual("Cómo funciona: título, y el Método Un Día en cinco pasos", (await page.locator("h1").textContent()) + " · " + (await page.locator("#proceso .met li").evaluateAll((ls) => ls.map((l) => l.textContent.replace(/\s+/g, " ").trim()))).join(" | "),
      "Método Un Día: tu contenido del mes, grabando un solo día · 1Estrategia del mesDefinimos a qué personas quieres llegar, estudiamos a tu competencia y armamos el mensaje, los temas y el calendario. | 2GuionesEscribimos cada video y cada texto antes de grabar. | 3El DíaGrabamos todo en una jornada de 4 a 6 horas, con dirección. Antes te preparamos en dos sesiones. | 4EntregaCada pieza llega editada o diseñada, con portada, descripción e historia de apoyo. Tienes una ronda de ajustes. | 5Publicación y pautaPublicamos, respondemos y ponemos pauta. Con lo que funcionó este mes, ajustamos el siguiente.");
    igual("Cómo funciona: el pie de los pasos y la entrada", (await page.locator("#proceso .met-pie, #proceso .para-empezar").allTextContents()).map((t) => t.trim()).join(" | "), "Los pasos 1 y 5 vienen en el plan completo. Con solo contenidos se suman aparte. | Para empezar: diagnóstico de 15 minutos, gratis.");
    igual("Cómo funciona: la versión honesta cierra dándole pie al método, y la garantía dice solo lo que sí", (await page.locator("#version-honesta .hon-pie, #version-honesta .hon-remate").allTextContents()).join(" ") + " | " + (await page.locator("#garantia .garantia .cuerpo").textContent()), "Todo eso tiene método. Este es el nuestro. Aquí está el método completo, sin guardarnos nada. Si lo quieres hacer por tu cuenta, te sirve igual. | Antes de empezar acordamos contigo cuántas piezas son y qué día las recibes. Eso depende de nosotros y eso es lo que garantizamos.");
    igual("Cómo funciona: en orden, las frases, la versión honesta (cinco líneas, con su fuente), el método, el ritmo del mes y la garantía", (await page.locator("main > section").evaluateAll((x) => x.map((e) => e.id))).join(" ") + " · " + (await page.locator("#version-honesta .honesta li").count()) + " · " + (await page.locator("#version-honesta .fuente").textContent()) + " · " + (await page.locator("#version-honesta #giro h3").textContent()),
      "cabecera problema version-honesta proceso ritmo-del-mes garantia cierre · 5 · EY, Future Consumer Index 2025, Colombia. · La gente le cree a una persona");
    igual("Cómo funciona: su siguiente paso es ver los planes", (await page.locator("#garantia .sig a").innerText()).trim() + " → " + (await page.locator("#garantia .sig a").getAttribute("href")), "Ver los planes → /planes/");
    igual("Páginas sin cotizador: sin errores de consola", page._errores.join(" | "), "");
    await ctx.close();
  }

  // ---------- 9. Planes y precios: pestañas pegadas arriba ----------
  for (const ancho of [390, 1280]) {
    const ctx = await nuevo(ancho, ancho < 700 ? 844 : 900); const page = await ctx.newPage(); await page.goto(BASE + "/planes/", { waitUntil: "networkidle" });
    igual("Pestañas de /planes/ · " + ancho + " px", (await page.locator("#pestanas a").evaluateAll((as) => as.map((a) => a.innerText.trim() + a.getAttribute("href")))).join(" "), "Qué cambia#que-cambia Planes#planes Arma tu plan#arma-tu-plan Qué incluye#incluye Start Content#start-content Preguntas#preguntas");
    await page.locator('#pestanas a[href="#incluye"]').evaluate((a) => a.click()); await page.waitForTimeout(300); await quieta(page); await page.waitForTimeout(300);
    const d = await page.evaluate(() => { const b = document.getElementById("barra").getBoundingClientRect(), p = document.getElementById("pestanas").getBoundingClientRect(), s = document.getElementById("incluye").getBoundingClientRect(), f = document.querySelector(".plan-barra").getBoundingClientRect();
      return { pegadas: Math.round(p.top) === Math.round(b.bottom), seccion: Math.round(s.top - p.bottom), actual: (document.querySelector('#pestanas a[aria-current]') || {}).innerText, alto: Math.round(p.height), libre: Math.round((getComputedStyle(document.querySelector(".plan-barra")).display === "none" ? innerHeight : f.top) - p.bottom), vista: innerHeight }; });
    ok("Pestañas · " + ancho + " px: pegadas debajo de la barra, llevan a la sección sin taparla y marcan dónde vas", d.pegadas && d.seccion >= 0 && d.seccion < 40 && d.actual === "Qué incluye" && d.libre > d.vista * 0.6, JSON.stringify(d));
    await ctx.close();
  }

  // ---------- 9b. Planes y precios: primero qué cambia y cómo trabajamos; el precio, después ----------
  {
    const ctx = await nuevo(390, 844); const page = vigilar(await ctx.newPage()); await page.goto(BASE + "/planes/", { waitUntil: "networkidle" });
    const txt = (sel) => page.locator(sel).evaluateAll((es) => es.map((e) => e.textContent.replace(/\s+/g, " ").trim()));
    igual("/planes/: título de logro y línea del \"desde\"", (await txt("h1, #cabecera .hero-desde")).join(" | "), "De publicar por rachas a salir todas las semanas | Desde $1.600.000 al mes con solo contenidos. Plan completo desde $2.500.000.");
    igual("/planes/: qué cambia con cada plan", (await page.locator(".ritmo-p").evaluateAll((as) => as.map((a) => a.querySelector("h3").textContent + ": " + a.querySelector(".dest").textContent + " · " + [...a.querySelectorAll("dt")].map((d) => d.textContent).join("/") + " · " + a.querySelector("dd.fuerte").textContent))).join(" | "),
      "Plan 8: Para dejar de desaparecer · Para quién es/Qué cambia/Trae · Tienes para salir 2 veces por semana: quien entre a tu perfil ve una marca activa. | Plan 12: Para que te tengan presente · Para quién es/Qué cambia/Trae · Tienes para salir 3 veces por semana: alcanza para mostrar qué vendes, cómo trabajas y responder dudas. | Plan 15: Para estar casi a diario · Para quién es/Qué cambia/Trae · Tienes para salir un día sí y un día no: cada línea de tu negocio tiene su espacio.");
    igual("/planes/: líneas de apoyo de la cabecera y del bloque de los tres planes", (await txt("#cabecera .sub, #que-cambia .ritmos-sub")).join(" | "), "Tres planes para que tu marca se vea profesional y salga 2, 3 o casi 4 veces por semana. Armas el tuyo y ves el total antes de escribirnos. | Los tres traen guion, dirección y edición en cada pieza. Cambia cada cuánto sale tu marca.");
    igual("/planes/: el calendario que se toca va antes de los tres planes con precio, con sus textos de siempre", (await page.evaluate(() => { const c = document.getElementById("calendario"), p = document.getElementById("planes"); return (c.compareDocumentPosition(p) & 4 ? "antes" : "después") + " · " + c.querySelector("h2").textContent + " · " + [...c.querySelectorAll(".cal-pista, .leyenda span, #cal-armar")].map((e) => e.textContent.trim()).join(" / "); })), "antes · Un día de grabación. Contenido todo el mes. · Toca los días en que quieres publicar. / Grabación / Publicación / Mes tipo / Armar este plan");
    ok("/planes/: ese bloque y el de la versión honesta van sin precio, antes de las tarjetas con precio; \"Recomendado\" solo en Plan 12 y los tres enlaces llevan a los precios", !/\$/.test((await txt("#que-cambia, #version-honesta")).join(" ")) && (await page.locator("#que-cambia .sello").count()) === 1 && (await txt(".ritmo-p.rec h3")).join("") === "Plan 12"
      && (await page.locator('#que-cambia a[href="#planes"]').count()) === 3 && (await page.evaluate(() => document.getElementById("version-honesta").getBoundingClientRect().bottom <= document.getElementById("planes").getBoundingClientRect().top + 1)));
    igual("/planes/: el calendario de cada tarjeta marca 8, 12 y 15 días de publicación de 28", (await page.locator(".ritmo-cal .rachas-red").evaluateAll((rs) => rs.map((r) => r.querySelectorAll(".p").length + "/" + r.children.length + ":" + /(\d+) días/.exec(r.getAttribute("aria-label"))[1]))).join(" "), "8/28:8 12/28:12 15/28:15");
    igual("/planes/: la versión honesta, en tres líneas, con su fuente", (await txt("#version-honesta .honesta li, #version-honesta .fuente")).join(" | "), "Tu cliente ya está en redes: el 47 % de los colombianos descubre productos nuevos ahí. | Para que te vea hay que salir todas las semanas, con un plan de qué decir. | Alguien tiene que hacer todo ese trabajo, cada mes. | EY, Future Consumer Index 2025, Colombia.");
    igual("/planes/: el método en una franja de cinco pasos, con los mismos textos del inicio, su pie y la garantía", (await txt("#version-honesta .hon-met h3")).join("") + " · " + (await page.locator(".franja-met li").evaluateAll((ls) => ls.map((l) => l.querySelector("h4").textContent + ": " + l.querySelector("p").textContent))).join(" | ") + " · " + (await txt("#version-honesta .met-pie, #version-honesta .garantia-linea p")).join(" · "),
      "Así lo hacemos: Método Un Día · Estrategia del mes: Definimos a qué personas quieres llegar, estudiamos a tu competencia y armamos el mensaje, los temas y el calendario. | Guiones: Cada video y cada texto, escritos antes de grabar. | El Día: Grabamos todo en una jornada, con dirección, micrófonos, trípodes y luces PRO. Tú pones la cara. | Entrega: Cada pieza editada o diseñada, con su portada y su descripción. | Publicación y pauta: Publicamos, respondemos y ponemos pauta. Con lo que funcionó este mes, ajustamos el siguiente. · Los pasos 1 y 5 vienen en el plan completo. · Garantizamos el número de piezas y la fecha de entrega. Ver cómo funciona");
    const titulosPasos = async (sel, h) => (await page.locator(sel).evaluateAll((ls, h) => ls.map((l) => l.querySelector(h).textContent), h)).join(" | ");
    const enPlanes = await titulosPasos(".franja-met li", "h4");
    await page.goto(BASE + "/", { waitUntil: "networkidle" }); const enInicio = await titulosPasos("#metodo .met li", "h3");
    await page.goto(BASE + "/como-funciona/", { waitUntil: "networkidle" }); const enComo = await titulosPasos("#proceso .met li", "h3");
    await page.goto(BASE + "/planes/", { waitUntil: "networkidle" });
    igual("Los cinco pasos se llaman igual en el inicio, en /planes/ y en /como-funciona/", [enInicio, enPlanes, enComo].join(" || "), Array(3).fill("Estrategia del mes | Guiones | El Día | Entrega | Publicación y pauta").join(" || "));
    igual("/planes/: las tarjetas con precio, con su título y una línea antes del precio", (await txt("#planes h2, .plan-linea")).join(" | "), "Los tres planes, con su precio | Dos por semana, todo el mes, con un día de grabación. | Tres por semana, con el mismo día de grabación. | Un día sí y un día no, con el mismo día de grabación.");
    igual("/planes/: quién hace qué con solo contenidos y con el plan completo", (await page.locator(".quien tr").evaluateAll((fs) => fs.map((f) => [...f.children].map((c) => c.textContent.replace(/\s+/g, " ").trim()).join(" · ")))).join(" | "),
      "Quién lo hace · Solo contenidos · Plan completo | La estrategia: tu público, tu competencia y qué decir cada mes · Se suma aparte · Nosotros | Guiones y textos · Nosotros · Nosotros | La grabación: dirección, micrófonos, trípodes y luces PRO · NosotrosTú pones la cara · NosotrosTú pones la cara | Edición o diseño, portada, descripción e historia · Nosotros · Nosotros | Publicar cada pieza · Tú · Nosotrosen una red | Responder comentarios y mensajes · Tú · Nosotros | Pauta: una campaña con tu mejor contenido · Se suma aparte · NosotrosLa inversión en anuncios va aparte | Reporte del mes y ajuste del siguiente · No · Sí");
    ok("/planes/: esa tabla es una tabla de verdad (encabezados de columna y de fila, y nombre)", (await page.locator('.quien thead th[scope="col"]').count()) === 3 && (await page.locator('.quien tbody th[scope="row"]').count()) === 8 && (await page.locator(".quien caption").count()) === 1);
    // "Quiero el plan completo" fuera del cotizador: completa el plan que la persona tenga armado, sin cambiarle la mezcla, y la lleva al cotizador
    await page.evaluate(() => { document.querySelector('[data-atajo="p12"]').click(); document.querySelector('.pp[data-tipo="videos"][data-d="1"]').click(); });
    await page.locator("[data-completar]").evaluate((b) => { b.scrollIntoView({ block: "center" }); b.click(); }); await quieta(page); await page.waitForTimeout(700);
    igual("\"Quiero el plan completo\" (junto a la tabla) completa el plan armado sin cambiar la mezcla y lleva al cotizador", (await page.evaluate(() => { const c = window.CJ.calcular(window.CJ.estado); return c.nombre + " · " + c.mezcla + " · " + window.CJ.pesos(c.mensual) + " · " + (document.activeElement.id) + " · " + (document.getElementById("arma-tu-plan").getBoundingClientRect().top < 200); })), "Plan 13 completo · 9 videos, 2 carruseles y 2 estáticas · $3.750.000 · cot-tit · true");
    igual("/planes/: video con IA, resumido: la línea con el precio, las tres muestras y sus dos salidas", (await txt("#video-ia .etq, #video-ia h2, #video-ia .cuerpo")).join(" | ") + " · " + (await page.locator("#video-ia video").count()) + " · " + (await page.locator("#video-ia .via-acc a").evaluateAll((as) => as.map((a) => a.textContent.trim() + "→" + a.getAttribute("href")))).join(" "),
      "Video con IA · Método Un Día + IA | Publica más videos de los que grabas | Escenas que no podrías grabar y más videos sin grabar más. Cada video con IA suma $250.000 a tu plan. Tú escoges cuántos, desde uno. · 3 · Sumar videos con IA a mi plan→#arma-tu-plan Ver todos los videos con IA→/contenido-con-ia/");
    ok("/planes/: de ahí salieron los tres cortos, las cuatro cuentas claras y el PDF de Scale AI (viven en la página de videos con IA)", (await page.locator("#video-ia .vids, #video-ia .claras, #video-ia a[href$='cj-scale-ai.pdf']").count()) === 0 && (await page.evaluate(() => document.querySelector('#video-ia [data-p="videoIA"]').textContent === window.CJ.pesos(window.CJ.plan.videoConIA))));
    igual("/planes/: la cuenta de hacerlo tú mismo: siete tareas, y 56, 84 y 105 al mes", (await page.locator(".tareas li").count()) + " · " + (await page.locator(".cuentas li").evaluateAll((ls) => ls.map((l) => l.querySelector(".cu-c b").textContent + "×7=" + l.querySelector(".cu-n").textContent + " (" + l.querySelectorAll(".cu-pts i").length + " puntos)"))).join(" "), "7 · 8×7=56 (56 puntos) 12×7=84 (84 puntos) 15×7=105 (105 puntos)");
    ok("/planes/: la cuenta sale de la oferta: 7 tareas por los contenidos de Plan 8, 12 y 15", await page.evaluate(() => [...document.querySelectorAll(".cuentas li")].every((l) => Number(l.querySelector(".cu-n").textContent) === 7 * Number(l.querySelector(".cu-c b").textContent)) && [...document.querySelectorAll(".cu-c b")].map((b) => b.textContent).join(" ") === Object.values(window.CJ.plan.atajos).map((a) => a.videos + a.carruseles + a.estaticas).join(" ")));
    igual("/planes/: la cuenta, en su orden: lo que falta, el cierre, el remate, la letra pequeña y el botón", (await page.locator(".cuenta-fin > *").evaluateAll((es) => es.map((e) => e.textContent.replace(/\s+/g, " ").trim().slice(0, 28) + (e.getAttribute("href") ? "→" + e.getAttribute("href") : "")))).join(" | "), "Y falta responder comentario | Eso es un trabajo aparte del | Si tu negocio ya te ocupa el | Con solo contenidos, publica | Armar mi plan→#arma-tu-plan");
    const filasRitmo = () => page.locator(".ritmo-f").evaluateAll((fs) => fs.map((f) => [...f.children].map((c) => [...c.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim()).join(" · ")).join(" | "));
    const ritmo = await filasRitmo();
    igual("/planes/: tus primeros 30 días, el ritmo del mes por momentos", (await txt("#primeros-30-dias h2")).join("") + " · " + ritmo,
      "Tus primeros 30 días · Para empezar · Diagnóstico de 15 minutos · Nos cuentas de tu negocio · Entendemos qué necesitas | Antes del Día · Estrategia del mes* y guiones · Lees tus guiones · Hacemos la estrategia* y escribimos cada pieza | Antes del Día · Preparación para cámara · Dos sesiones cortas · Te preparamos para grabar | El Día · Grabación de 4 a 6 horas · Pones la cara · Dirección, micrófonos, trípodes y luces PRO | Después del Día · Edición, diseño y entrega · Revisas. Tienes una ronda de ajustes por pieza · Editamos, diseñamos y entregamos cada pieza con portada, descripción e historia | Todo el mes* · Publicación, respuestas y pauta · Atiendes tu negocio · Publicamos, respondemos comentarios y mensajes, manejamos tu campaña y te damos el reporte");
    ok("El ritmo del mes se anuncia como tabla (4 columnas, 6 filas con su encabezado), con la nota del asterisco y el remate", await page.evaluate(() => { const t = document.querySelector(".ritmo"); return t.getAttribute("role") === "table" && !!t.getAttribute("aria-label") && t.querySelectorAll('[role="columnheader"]').length === 4 && t.querySelectorAll('[role="row"]').length === 7 && t.querySelectorAll('[role="rowheader"]').length === 6 && t.querySelectorAll('[role="cell"]').length === 18; })
      && (await txt("#primeros-30-dias .letra-ch, #primeros-30-dias .ritmo-fin")).join(" | ") === "*Con el plan completo. | Tu parte del mes: un día de grabación y dos sesiones cortas.");
    igual("/planes/: Start Content, con el logro primero y una línea antes del precio", (await txt("#start-content .cuerpo, .sc-linea, .sc-precio")).join(" | "), "En 15 días sabes cómo trabajamos, con 4 videos tuyos en la mano. | 3 videos donde sales tú y 1 hecho con IA, editados, con portada y descripción. | Se paga una sola vez. Ves cómo trabajamos y después decides si sigues con un plan mensual. | Cuatro videos, una fecha y un solo pago. | $1.200.000, pago único");
    igual("/planes/: diez preguntas; las dos nuevas van primero, y \"¿Qué garantizan?\" responde solo con lo que sí", (await page.locator(".faq-b").count()) + " · " + (await txt(".faq-b")).slice(0, 2).join(" | ") + " · " + (await txt("#f6 p")).join(""), "10 · ¿Qué es el Método Un Día? | ¿Y si prefiero hacerlo yo? · El número de piezas y la fecha de entrega, que es lo que depende de nosotros.");
    igual("/planes/: \"¿Qué es el plan completo?\" cuenta la estrategia", (await txt("#f8 p")).join(""), "Tus contenidos del mes, con una estrategia detrás: definimos a qué personas quieres llegar, estudiamos a tu competencia y cada mes ajustamos con lo que funcionó. Además manejamos una red por ti y ponemos pauta sobre tu mejor contenido, para que lo vea gente que todavía no te conoce. Es el que recomendamos.");
    igual("/planes/: \"¿Qué pasa si quiero más contenido?\", con los precios de CJ_PLAN", (await txt("#f5 p")).join("") + " · " + (await page.evaluate(() => { const P = window.CJ.plan; return [P.porContenido, P.extra.video, P.extra.videoConIA, P.extra.diaDeGrabacion].join("/"); })), "Depende de cuándo lo pidas. Antes del día de grabación entra a tus guiones y se graba ese mismo día: $200.000 por contenido. Si después de grabar necesitas un video más, lo hacemos aparte por $300.000, o con IA por $500.000. Y si quieres grabar varios, sumas otro día de grabación: $500.000 por el día, más los videos que grabes. Un carrusel o una estática se piden cuando quieras. Lo que más conviene es decidir antes de grabar. · 200000/300000/500000/500000");
    igual("/planes/: \"Con el plan completo, además\": la estrategia en cuatro pasos, con su cierre y su letra pequeña (reemplaza la nota de lo que se suma aparte)", (await txt("#estrategia h3, #estrategia .estr-entrada")).join(" · ") + " · " + (await page.locator(".estr-pasos li").evaluateAll((ls) => ls.map((l) => l.querySelector("h4").textContent + ": " + l.querySelector("p").textContent))).join(" | ") + " · " + (await txt("#estrategia .estr-cierre, #estrategia .estr-nota")).join(" · ") + " · " + (await page.locator(".no-incluye").count()),
      "Con el plan completo, además · Tus contenidos salen con una estrategia detrás. · Tu público: Definimos a qué personas quieres llegar. | Tu competencia: Estudiamos qué publican los negocios como el tuyo. | Ajuste cada mes: Revisamos qué contenidos funcionaron y con quién, y con eso planeamos el mes siguiente. | Pauta: Lo que aprendemos decide a quién le mostramos tu mejor contenido. · Así, cada mes sabemos mejor a quién llegarle. · También trae el manejo de una red: publicamos y respondemos por ti. Con solo contenidos, todo esto se suma aparte. · 0");
    igual("/planes/: el cotizador describe la estrategia con la frase nueva (su precio sigue saliendo de CJ_PLAN)", (await txt("#op-estrategia .op-n, #op-estrategia .op-d, #op-estrategia .op-p")).join(" · "), "Estrategia del mes · A qué personas llegar, qué hace tu competencia y qué decir este mes. · $250.000 al mes");
    igual("/planes/: el remate de la versión honesta le da pie al método", (await txt("#version-honesta .hon-pie")).join(""), "Todo eso tiene método. Este es el nuestro.");
    ok("/planes/: la garantía ya no se repite en \"Lo que trae cualquier plan\"", (await page.locator("#incluye .garantia-linea").count()) === 0 && (await page.locator(".garantia-linea").count()) === 1);
    await page.goto(BASE + "/como-funciona/", { waitUntil: "networkidle" });
    igual("El ritmo del mes dice lo mismo en /planes/ y en /como-funciona/", await filasRitmo(), ritmo);
    await page.goto(BASE + "/portafolios/", { waitUntil: "networkidle" });
    igual("Portafolios: la línea de apoyo y la línea de logro de cada PDF", (await txt("#cabecera .sub, .porta h2 + p")).join(" | "), "En cada uno está el método completo, paso a paso. Ábrelos, descárgalos o reenvíaselos a quien decide contigo. | Qué cambia en tu marca y cómo lo hacemos, con todos los servicios en un solo documento. | Cómo pasar de publicar por rachas a salir todas las semanas: el Método Un Día, los tres ritmos y sus precios. | Cómo publicar más videos de los que grabas, con videos hechos con IA dentro de tu plan. | Cómo aprender a hablarle a la cámara sin enredarte, en 4 u 8 clases. | Cómo probarnos en 15 días: 4 videos listos y un solo pago.");
    await page.goto(BASE + "/otros-servicios/", { waitUntil: "networkidle" });
    igual("Otros servicios: \"Míralo en PDF\" con las mismas líneas de logro de Portafolios", (await txt("#pdf .pdf-t")).join(" | "), "Portafolio generalQué cambia en tu marca y cómo lo hacemos, con todos los servicios en un solo documento. | Scale AICómo publicar más videos de los que grabas, con videos hechos con IA dentro de tu plan.");
    igual("Otros servicios: las dos líneas nuevas y el antetítulo de Speak", (await txt("#ia .cuerpo.logro, #speak .etq, #speak .cuerpo.logro")).join(" | "), "Le quitamos a tu negocio trabajo que hoy se hace a mano: informes, cotizaciones, seguimiento y agenda. | Speak · Antes del Día | Es la preparación para cámara del Método Un Día, con más clases.");
    igual("Páginas nuevas: sin errores de consola", page._errores.join(" | "), "");
    await ctx.close();
  }

  // ---------- 9c. Pedidos del usuario del 2/12/2026: nada de "no garantizamos", y calendarios repartidos ----------
  {
    // En ninguna página se dice lo que NO se garantiza o NO se promete (eso se habla en la cotización). Se revisa el archivo entero: texto, metadatos y lo oculto.
    const vetado = /no prometemos|no promete|prometerte|nadie te puede garantizar|nosotros tampoco|no garantiza|si no garantizan|nadie los controla|sin garant[ií]a/i, donde = [];
    for (const ruta of TODAS) { const m = leer(ruta).match(vetado); if (m) donde.push(ruta + " «" + m[0] + "»"); }
    igual("Ninguna página dice lo que no se garantiza o no se promete", donde.join(" | "), "");
    // De los productos que salen en los videos se dice qué son, nunca de quién son: ni en el texto, ni en alt, ni en nombres de archivo
    const ajeno = /para un cliente|para una marca|de un cliente|de una marca|nuestro cliente|trabajamos con|hemos trabajado/i, deQuien = [];
    for (const ruta of TODAS) { const m = leer(ruta).match(ajeno); if (m) deQuien.push(ruta + " «" + m[0] + "»"); }
    igual("Ninguna página dice de quién son los productos de los videos ni nombra clientes", deQuien.join(" | "), "");
    igual("Los archivos de los clips con IA tienen nombres neutros", fs.readdirSync(path.join(RAIZ, "assets/video")).filter((f) => /^cj-ia-/.test(f)).sort().join(" "), "cj-ia-lago-720v-v1.mp4 cj-ia-lago-720v-v1.webm cj-ia-producto-720v-v1.mp4 cj-ia-producto-720v-v1.webm cj-ia-tigre-720v-v1.mp4 cj-ia-tigre-720v-v1.webm");
    ok("Lo que sí se garantiza sigue dicho en el inicio, en /planes/ y en /como-funciona/", /Eso lo garantizamos\./.test(leer("/")) && ["/planes/", "/como-funciona/"].every((r) => /Garantizamos el número de piezas y la fecha de entrega\./.test(leer(r))));
    // Calendarios: las publicaciones van repartidas por el mes. Ninguno repite los mismos días dos semanas seguidas, ni deja las marcas en dos o tres columnas.
    const semanas = (html, desde) => { const t = html.slice(html.indexOf(desde)); const celdas = [...t.slice(0, t.indexOf("</div>")).matchAll(/<i( class="([pg])")?[^>]*>(<svg.*?<\/svg>)?<\/i>/g)].map((m) => m[2] || ""); return [0, 1, 2, 3].map((s) => celdas.slice(s * 7, s * 7 + 7)); };
    const casos = { "calendario que se toca": semanas(leer("/planes/"), 'class="cal-red"') };
    ["8", "12", "15"].forEach((n) => { casos["/planes/ · Plan " + n] = semanas(leer("/planes/"), 'aria-label="Un mes con ' + n + ' días de publicación'); });
    const malos = [];
    for (const [nombre, sem] of Object.entries(casos)) {
      const dias = sem.map((s) => s.map((c, k) => (c === "p" ? k : "")).join("")), porColumna = [0, 1, 2, 3, 4, 5, 6].map((k) => sem.filter((s) => s[k] === "p").length), total = sem.flat().filter((c) => c === "p").length;
      const repetida = dias.some((d, k) => k > 0 && d === dias[k - 1]), columnas = porColumna.filter(Boolean).length;
      if (sem.flat().length !== 28 || repetida || columnas < 6 || Math.max(...porColumna) > Math.ceil(total / 7) + 1) malos.push(nombre + " " + dias.join("/") + " · por día " + porColumna.join(""));
    }
    igual("Calendarios repartidos: ninguna semana repite los días de la anterior y las marcas ocupan seis o siete días distintos", malos.join(" | "), "");
    igual("Calendario que se toca: sigue con un día de grabación (lunes de la semana 1) y ocho de publicación", casos["calendario que se toca"].flat().join(",").replace(/,/g, "|").split("|").filter((c) => c === "g").length + " · " + casos["calendario que se toca"][0][0] + " · " + casos["calendario que se toca"].flat().filter((c) => c === "p").length, "1 · g · 8");
  }

  // ---------- 9d. Página de videos con IA ----------
  {
    const ctx = await nuevo(390, 844); const page = vigilar(await ctx.newPage()); await page.goto(BASE + "/contenido-con-ia/", { waitUntil: "networkidle" });
    const txt = (sel) => page.locator(sel).evaluateAll((es) => es.map((e) => e.textContent.replace(/\s+/g, " ").trim()));
    igual("Videos con IA: cabecera y sus dos botones", (await txt("#cabecera .etq, h1, #cabecera .sub")).join(" | ") + " · " + (await page.locator("#cabecera .cab-acc a").evaluateAll((as) => as.map((a) => a.textContent.trim() + "→" + a.getAttribute("href")))).join(" "),
      "Videos con IA | Si todos publican lo mismo, destaca el que se ve distinto | Hacemos videos con IA para que tu marca muestre lo que una cámara no alcanza a grabar. Míralos: cuesta creer que nadie los grabó. · Ver los videos→#videos Sumarlos a mi plan→/planes/#arma-tu-plan");
    igual("Videos con IA: en orden, qué gana tu marca, los tres videos de producto, los tres cortos, las tres formas y cómo entra al plan", (await page.locator("main > section").evaluateAll((x) => x.map((e) => e.id + (e.querySelector("h2") ? " «" + e.querySelector("h2").textContent + "»" : "")))).join(" · "),
      "cabecera · que-gana «Qué gana tu marca» · videos «Una marca ya confía en nosotros. Esto es lo que le hacemos.» · escenas «Escenas de cine, sin salir a grabar» · formas «Tres formas de hacer un video» · tu-plan «Cómo entra a tu plan» · cierre «El siguiente paso es un mensaje»");
    igual("Videos con IA: qué gana tu marca, cuatro puntos y el remate", (await page.locator(".gana li").evaluateAll((ls) => ls.map((l) => l.querySelector("h3").textContent + " " + l.querySelector("p").textContent))).join(" | ") + " · " + (await txt(".gana-fin")).join(""),
      "Se ve más creativa. Lugares, escenas y efectos que no caben en un día de grabación. | Videos más dinámicos. Más cambios de escena y más ritmo en cada video. | Escenas que no podrías grabar. Tu producto en la nieve, en la playa o en otra ciudad, sin viajar. | Sale más sin grabar más. Los videos con IA no dependen de tu agenda. · Cualquier negocio de tu sector puede empezar a hacerlo. Mejor que el primero seas tú.");
    igual("Videos con IA: las líneas de los dos grupos", (await txt(".grupo-sub")).join(" | "), "Tres videos de producto, 100 % con IA. Míralos con sonido. | Para cuando quieres que tu contenido impacte: historias y lugares que no se pueden grabar en tu local.");
    igual("Videos con IA: tres formas, en corto, y su remate", (await txt(".formas-c li p, .formas-fin")).join(" | "), "Grabado contigo. Sales tú. La gente le cree a una persona. | Grabado contigo + IA. Sales tú, y la IA pone las escenas que faltan. | 100 % con IA. Nadie graba. Son los videos de esta página. | Tu plan puede mezclar las tres.");
    igual("Videos con IA: cómo entra a tu plan, con el precio de CJ_PLAN, las cuatro cuentas claras y los botones", (await txt("#tu-plan .cuerpo, #tu-plan .claras li")).join(" | ") + " · " + (await page.locator("#tu-plan .plan-acc a").evaluateAll((as) => as.map((a) => a.textContent.trim() + "→" + (a.hasAttribute("data-wa") ? "WhatsApp" : a.getAttribute("href"))))).join(" ") + " · " + (await page.evaluate(() => document.querySelector('#tu-plan [data-p="videoIA"]').textContent === window.CJ.pesos(window.CJ.plan.videoConIA))),
      "Cada video con IA suma $250.000 a tu plan. Tú escoges cuántos, desde uno. | Con el plan completo, la estrategia del mes decide contigo cuáles videos se graban y cuáles se hacen con IA. | Es IA, y te lo decimos sin rodeos | Tu cara y tu voz, solo con tu permiso | Tú revisas cada video | No te reemplaza: en los demás videos sales tú · Armar mi plan con videos con IA→/planes/#arma-tu-plan Quiero videos con IA para mi marca→WhatsApp Ver el PDF de Scale AI→/portafolios/cj-scale-ai.pdf · true");
    igual("Videos con IA: el botón de WhatsApp lleva su mensaje", mensaje(await page.locator("#tu-plan a[data-wa]").getAttribute("href")), "Hola, CJ. Vi los videos con IA y quiero saber cómo se verían en mi marca.");
    await page.locator('#cabecera a[href="#videos"]').click(); await quieta(page);
    ok("Videos con IA: \"Ver los videos\" baja al primer grupo, a la vista debajo de la barra", await page.evaluate(() => { const t = document.getElementById("videos").getBoundingClientRect().top; return t >= 60 && t < 200; }), await page.evaluate(() => Math.round(document.getElementById("videos").getBoundingClientRect().top)));
    const cabeza = leer("/contenido-con-ia/");
    ok("Videos con IA: título, descripción, canónica e imagen para compartir propios; está en el menú, en el pie y en el sitemap", /<title>Videos con IA para tu marca · CJ Casa Digital<\/title>/.test(cabeza) && /<meta name="description" content="Videos hechos con IA para que tu marca se vea distinta y salga más sin grabar más\. Mira las muestras y súmalos a tu plan\. Bogotá\.">/.test(cabeza)
      && /<meta property="og:image" content="https:\/\/www\.cjcasadigital\.com\/assets\/img\/og\.png">/.test(cabeza) && TODAS.every((r) => (leer(r).match(/href="\/contenido-con-ia\/"/g) || []).length >= 2) && /contenido-con-ia\/<\/loc>/.test(fs.readFileSync(path.join(RAIZ, "sitemap.xml"), "utf8")));
    igual("Videos con IA: sin errores de consola", page._errores.join(" | "), "");
    await ctx.close();
  }

  // ---------- 10. Sin JavaScript: las seis páginas se navegan y se leen completas ----------
  for (const ancho of [390, 1280]) {
    const ctx = await nuevo(ancho, 844, { javaScriptEnabled: false });
    for (const ruta of PAGINAS) {
      const page = await ctx.newPage(); await page.goto(BASE + ruta, { waitUntil: "networkidle" });
      const d = await page.evaluate(() => ({
        ocultos: [...document.querySelectorAll("main .rev, main h1, main h2, main p, main li")].filter((e) => !e.closest("[hidden]") && (getComputedStyle(e).opacity !== "1" || getComputedStyle(e).visibility !== "visible")).length,
        menu: [...document.querySelectorAll(".menu-lista a, .barra noscript a, a.menu-btn")].filter((a) => a.getClientRects().length).length, pie: [...document.querySelectorAll(".pie-col a")].filter((a) => a.getClientRects().length).length,
        boton: !!document.querySelector("button.menu-btn") && getComputedStyle(document.querySelector("button.menu-btn")).display !== "none",
        faq: [...document.querySelectorAll(".faq-p")].filter((p) => p.getBoundingClientRect().height < 20).length, flota: !document.querySelector(".wa-flota") || getComputedStyle(document.querySelector(".wa-flota")).visibility === "visible" || innerWidth >= 1000 }));
      ok("Sin JavaScript · " + ruta + " a " + ancho + " px: todo el texto visible, menú alcanzable y pie completo", d.ocultos === 0 && d.menu >= 1 && d.pie === 13 && !d.boton && d.faq === 0 && d.flota, JSON.stringify(d));
      if (ancho === 390 && ruta === "/") {
        await page.locator(".barra a.menu-btn").click(); await page.waitForTimeout(1300);
        ok("Sin JavaScript en celular: el botón de menú lleva al mapa del pie", page.url().endsWith("#mapa") && (await page.evaluate(() => document.getElementById("mapa").getBoundingClientRect().top < innerHeight)));
        await page.locator('.pie-col a[href="/como-funciona/"]').evaluate((e) => e.click()); await page.waitForURL(/como-funciona/);
        ok("Sin JavaScript: se navega de una página a otra", (await page.locator("h1").innerText()).length > 10);
      }
      await page.close();
    }
    await ctx.close();
  }

  // ---------- 11. Sin desbordes de 320 a 1920 px, con el cotizador en su estado más cargado ----------
  for (const ancho of [320, 360, 375, 390, 414, 430, 600, 768, 1000, 1024, 1280, 1440, 1920]) {
    const ctx = await nuevo(ancho, 850); const malos = [];
    for (const ruta of TODAS) {
      const page = await ctx.newPage(); await page.goto(BASE + ruta, { waitUntil: "networkidle" });
      if (ruta === "/planes/") await page.evaluate(() => { const clic = (s) => document.querySelectorAll(s).forEach((e) => e.click());
        clic('[data-atajo="p15"]'); clic("#btn-completo"); clic('[data-red="Facebook"], [data-red="TikTok"], [data-red="LinkedIn"]'); clic('input[name="pauta"][value="completa"]');
        for (let i = 0; i < 9; i++) clic("#ia-mas"); clic("[data-interes]"); clic('input[name="speak"][value="promax"]'); clic(".faq-b"); });
      if (ruta === "/planes/") await page.evaluate(() => document.querySelectorAll("#cal .cal-red button:not(.p):not(.g)").forEach((b, k) => { if (k < 7) b.click(); }));
      if (ancho < 1000) { await page.evaluate(() => document.getElementById("menu-btn").click()); await page.waitForTimeout(150); const m = await page.evaluate(() => { const p = document.getElementById("menu"); return p.scrollWidth > p.clientWidth + 1 ? "menú" : ""; }); if (m) malos.push(ruta + " " + m); await page.evaluate(() => document.getElementById("menu-btn").click()); }
      // Con todo ya revelado: un .rev sin revelar tiene transform y contiene a sus hijos absolutos; al revelarse deja de hacerlo.
      // Así se escapó un texto .sr dentro de una tira y ensanchó la página en el celular (3/12/2026).
      await page.evaluate(() => document.querySelectorAll(".rev").forEach((e) => e.classList.add("visto")));
      await page.waitForTimeout(500);
      const r = await page.evaluate(() => {
        const vista = document.documentElement.clientWidth, fuera = [];
        document.querySelectorAll("body *").forEach((el) => {
          if (el.closest(".oculto, .sr, .salto, symbol, .pestanas ul, .tira, [hidden], .menu") || el.tagName === "INPUT") return;
          const c = el.getBoundingClientRect(); if (!c.width || !c.height) return;
          if (c.right > vista + 0.5 || c.left < -0.5) fuera.push(el.tagName.toLowerCase() + "." + (el.className.baseVal == null ? el.className : el.className.baseVal));
        });
        document.querySelectorAll(".caja:not(.pestanas ul), .bloque, .completo, .op, .resumen, .resumen-nombre, .resumen-total, .plan, .plan-precios, .pie-datos, .pie-col, .serv, .servs, .busca, .tres li, .franja, .speak, .sc-caja, .giro, .garantia, .garantia-linea, .no-incluye, .chip, .atajo, .btn, .contador, .ia-linea, .plan-barra-t, .barra-in, .pasos li, .lista li, .faq-b, .cal-pie, .hero, .hero-txt, .hero-marco, .cambia-cab, .cambia-lista p, .met li, .met-parte, .vid-marco, .dato, .ritmo-p, .franja-met li, .quien, .quien td, .quien th, .q, .claras li, .tareas li, .cuentas li, .ritmo-f, .r-tu, .r-nos, .sc-caja, .estr, .estr-pasos li, .estr-nota, .caso, .caso-cambia, .casos-pie, .hero-botones, .avance-cab, .atajos-c .busca, .gar-franja p, .gana li, .formas-c li, .plan-acc, .cab-acc, .cal-red2").forEach((c) => {
          const rc = c.getBoundingClientRect(); if (!rc.width) return;
          c.querySelectorAll("*").forEach((el) => { if (el.closest(".sr, [hidden], .menu, .tira") || el.tagName === "INPUT") return; const r = el.getBoundingClientRect(); if (r.width && r.height && (r.right > rc.right + 1 || r.left < rc.left - 1)) fuera.push("se sale de ." + c.className.split(" ")[0] + ": " + (el.textContent || "").trim().slice(0, 20)); });
        });
        document.querySelectorAll("h1, h2, h3, p, strong, b, dd, li, a, button, output").forEach((el) => { if (el.closest(".sr, .oculto, .salto, .pestanas ul, [hidden], .menu") || el.classList.contains("tira")) return;
          if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline" && el.clientWidth > 0) fuera.push("texto más ancho que su caja: " + (el.textContent || "").trim().slice(0, 20)); });
        return { doc: document.documentElement.scrollWidth, vista, fuera: [...new Set(fuera)].slice(0, 6) };
      });
      if (r.doc > r.vista || r.fuera.length) malos.push(ruta + " " + r.doc + "/" + r.vista + " " + r.fuera.join(" ; "));
      await page.close();
    }
    ok("Sin desbordes a " + ancho + " px en las seis páginas", !malos.length, malos.join(" | "));
    await ctx.close();
  }

  // ---------- 12. Teclado: el foco se ve y nada fijo lo tapa ----------
  {
    const ctx = await nuevo(390, 844); const tapados = [], sinFoco = []; let total = 0;
    for (const ruta of PAGINAS) {
      const page = await ctx.newPage(); await page.goto(BASE + ruta, { waitUntil: "networkidle" });
      await page.addStyleTag({ content: "html{scroll-behavior:auto!important}" });
      await page.evaluate(() => window.scrollTo(0, 700)); await page.waitForTimeout(500);   // con lo fijo de abajo ya visible
      await page.keyboard.press("Tab");
      const n = await page.evaluate(() => [...document.querySelectorAll("a[href], button, input")].filter((e) => !e.disabled && e.getClientRects().length && getComputedStyle(e).visibility === "visible").length);
      for (let i = 0; i < n + 2; i++) {
        const f = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null;
          const mostrado = e.tagName === "INPUT" ? e.nextElementSibling : e.tagName === "VIDEO" ? e.parentElement : e, r = mostrado.getBoundingClientRect(), c = getComputedStyle(mostrado);
          const arriba = Math.max(...[...document.querySelectorAll(".barra, .pestanas")].map((x) => x.getBoundingClientRect()).filter((x) => x.top <= 70 || x.top === document.getElementById("barra").getBoundingClientRect().bottom).map((x) => x.bottom));
          const fijo = document.querySelector(".plan-barra.ver, .wa-flota.ver"), fr = fijo ? fijo.getBoundingClientRect() : null;
          const enBarra = !!e.closest(".barra, .pestanas, .plan-barra, .wa-flota, .salto");
          const tapado = !enBarra && (r.top < arriba - 1 || (fr && r.bottom > fr.top + 1 && r.right > fr.left && r.left < fr.right) || r.bottom > innerHeight + 1);
          return { quien: (e.innerText || e.getAttribute("aria-label") || e.name || e.id || e.tagName).replace(/\s+/g, " ").trim().slice(0, 26), tapado, foco: c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 2 }; });
        if (f) { total++; if (f.tapado) tapados.push(ruta + " «" + f.quien + "»"); if (!f.foco) sinFoco.push(ruta + " «" + f.quien + "»"); }
        await page.keyboard.press("Tab");
      }
      await page.close();
    }
    ok("Con teclado en celular: ningún elemento con foco queda tapado por las barras fijas (" + total + " paradas)", total > 150 && !tapados.length, tapados.slice(0, 8).join(" | "));
    ok("Con teclado: el foco siempre se ve", !sinFoco.length, sinFoco.slice(0, 8).join(" | "));
    const p = await ctx.newPage(); await p.goto(BASE + "/planes/", { waitUntil: "networkidle" }); await p.keyboard.press("Tab");
    const salto = await p.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return e.className + " · " + e.innerText.trim() + " · " + (r.top >= 0 && r.height >= 40); });
    await p.keyboard.press("Enter"); await p.waitForTimeout(300);
    ok("Lo primero con Tab es \"Saltar al contenido\", se ve y lleva al contenido", salto === "salto · Saltar al contenido · true" && p.url().endsWith("#principal"), salto);
    await ctx.close();
  }

  // ---------- 13. Contraste, medido sobre el render ----------
  {
    const medir = () => {
      const num = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
      const sobre = (a, b) => ({ r: a.r * a.a + b.r * (1 - a.a), g: a.g * a.a + b.g * (1 - a.a), b: a.b * a.a + b.b * (1 - a.a), a: 1 });
      const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      const fondo = (el) => { const capas = []; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage !== "none" && /gradient/.test(s.backgroundImage)) return null; const c = num(s.backgroundColor); if (c.a > 0) { capas.push(c); if (c.a === 1) break; } }
        let base = { r: 1, g: 18, b: 11, a: 1 }; for (let i = capas.length - 1; i >= 0; i--) base = sobre(capas[i], base); return base; };
      const pares = {}, malos = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (!n.textContent.trim()) continue;
        const el = n.parentElement; if (!el || el.closest(".sr, .oculto, script, style, noscript, [hidden], .salto")) continue;
        const s = getComputedStyle(el); if (s.visibility !== "visible" || !el.getClientRects().length) continue;
        let opaco = 1; for (let e = el; e; e = e.parentElement) opaco *= parseFloat(getComputedStyle(e).opacity); if (opaco < 0.99) continue;   // lo desactivado o a medio aparecer
        const f = fondo(el); if (!f) continue;
        const t = sobre(num(s.color), f), l1 = lum(t), l2 = lum(f), razon = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        const px = parseFloat(s.fontSize), grande = px >= 24 || (px >= 18.66 && parseInt(s.fontWeight, 10) >= 700), minimo = grande ? 3 : 4.5;
        const clave = s.color + " sobre rgb(" + [f.r, f.g, f.b].map(Math.round).join(",") + ")" + (grande ? " (grande)" : "");
        if (!pares[clave] || razon < pares[clave]) pares[clave] = Math.round(razon * 100) / 100;
        if (razon < minimo) malos.push(n.textContent.trim().slice(0, 24) + " " + razon.toFixed(2) + " " + clave);
      }
      return { pares, malos: [...new Set(malos)].slice(0, 8) };
    };
    let minimo = 99, cuantos = new Set();
    for (const ancho of [390, 1280]) {
      const ctx = await nuevo(ancho, 844);
      for (const ruta of TODAS) {
        const page = await ctx.newPage(); await page.goto(BASE + ruta, { waitUntil: "networkidle" });
        await page.addStyleTag({ content: ".js .rev{opacity:1!important;transform:none!important}*{transition:none!important;animation:none!important}" });
        if (ruta === "/planes/") await page.evaluate(() => { document.querySelector('[data-atajo="p12"]').click(); document.getElementById("btn-completo").click(); document.getElementById("ia-mas").click(); document.querySelector('input[name="speak"][value="pro"]').click(); document.querySelector('[data-interes]').click(); document.querySelectorAll(".faq-b").forEach((b) => b.click()); });
        if (ruta === "/planes/") await page.evaluate(() => { document.getElementById("cal").classList.add("on"); document.querySelector("#cal .cal-red button:nth-child(2)").click(); });
        if (ancho < 1000) await page.evaluate(() => document.getElementById("menu-btn").click());
        await page.waitForTimeout(700);
        const r = await page.evaluate(medir);
        if (ancho < 1000) { await page.evaluate(() => document.getElementById("menu-btn").click()); await page.waitForTimeout(100); const r2 = await page.evaluate(medir); Object.assign(r.pares, r2.pares); r.malos = r.malos.concat(r2.malos); }
        Object.entries(r.pares).forEach(([k, v]) => { cuantos.add(k); if (v < minimo) minimo = v; });
        ok("Contraste AA · " + ruta + " a " + ancho + " px (" + Object.keys(r.pares).length + " pares de texto y fondo)", !r.malos.length, r.malos.join(" | "));
        await page.close();
      }
      await ctx.close();
    }
    ok("Contraste: el par más bajo de todo el sitio pasa (" + cuantos.size + " pares distintos; mínimo " + minimo + ":1)", minimo >= 3);
  }

  await navegador.close(); servidor.close();
  let fallos = 0;
  for (const x of resultados) { if (!x.pasa) fallos++; console.log((x.pasa ? "PASA  " : "FALLA ") + x.nombre + (x.detalle ? "  →  " + x.detalle.slice(0, 600) : "")); }
  console.log("\n" + (resultados.length - fallos) + " de " + resultados.length + " pruebas pasan.");
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
