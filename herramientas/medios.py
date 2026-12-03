#!/usr/bin/env python3
"""Saca los medios del sitio (imágenes, portadas de los PDF y videos) en los tamaños y formatos que se publican.

No se publica (.vercelignore) y no es un paso de compilación: se corre a mano cuando cambia una imagen, un PDF o un video.
Usa Pillow, pdftoppm y ffmpeg, que ya están instalados. Las fuentes grandes (PNG de 2k, videos en 4K) NO entran al repo:
se le pasan por carpeta.

    python3 herramientas/medios.py imagenes  <carpeta con las fuentes PNG>   # las del sitio, según la tabla IMAGENES
    python3 herramientas/medios.py portadas                                 # la página 1 de cada PDF de portafolios/
    python3 herramientas/medios.py videos    <carpeta con los videos>       # los horizontales (16:9), según la tabla VIDEOS
    python3 herramientas/medios.py verticales <carpeta con los videos>      # los verticales (9:16) y el bucle mudo, según VIDEOS_VERTICALES
    python3 herramientas/medios.py clips     <carpeta con los recortes>     # los clips con IA, según CLIPS_IA
    python3 herramientas/medios.py una <fuente> <nombre> --proporcion 3:2 --anchos 480,800,1200 [--foco 0.5,0.5]
    python3 herramientas/medios.py pesos                                    # lista lo publicado y avisa lo que pasa del tope

Todos los archivos llevan la versión en el nombre (-v1). Vercel los guarda en caché un año (vercel.json), así que
cuando una imagen o un video cambia, se sube la versión (VERSION) y se cambia el nombre en el HTML.
"""
import argparse, pathlib, subprocess, sys, tempfile
from PIL import Image

RAIZ = pathlib.Path(__file__).resolve().parent.parent
VERSION = "v1"
VERSION_PORTADAS = "v4"   # v4: portafolios versión 5, ronda 3 (3 de diciembre de 2026)
DIR_IMG, DIR_PORTADAS, DIR_VIDEO = RAIZ / "assets/img/sitio", RAIZ / "assets/img/portadas", RAIZ / "assets/video"

# Calidad de partida y piso. Si un archivo pasa su tope, se baja de 5 en 5 hasta el piso.
CALIDAD = {"avif": (50, 40), "webp": (76, 68), "jpg": (78, 70)}
# Tope de peso por archivo, en KB, según el ancho (plan visual, 6.1). El JPEG solo es respaldo y no tiene tope propio.
TOPES = {480: {"avif": 15, "webp": 25}, 800: {"avif": 40, "webp": 60}, 1200: {"avif": 90, "webp": 150},
         220: {"avif": 10, "webp": 14}, 400: {"avif": 20, "webp": 28}, 640: {"avif": 40, "webp": 56}, 960: {"webp": 60}}
JPEG_DE_RESPALDO = {480: False, 800: True, 1200: False, 220: False, 400: True, 640: False}

# nombre de salida: (archivo fuente, proporción, anchos, foco x,y de 0 a 1 para el recorte)
IMAGENES = {
    "01-planes-cabecera": ("01-planes-cabecera.png", (16, 9), (800, 1200), (0.5, 0.5)),
    "02-estrategia":      ("02-estrategia.png", (3, 2), (480, 800, 1200), (0.5, 0.55)),
    "03-set":             ("03-set.png", (3, 2), (480, 800, 1200), (0.5, 0.5)),
    "04-edicion":         ("04-edicion.png", (3, 2), (480, 800, 1200), (0.5, 0.62)),
    "05-web":             ("05-web.png", (4, 3), (480, 800, 1200), (0.5, 0.5)),
    "06-automatizacion":  ("06-automatizacion.png", (4, 3), (480, 800, 1200), (0.5, 0.5)),
    "07-capacitacion":    ("07-capacitacion.png", (4, 3), (480, 800, 1200), (0.5, 0.5)),
    "08-portafolio":      ("08-portafolio.png", (4, 3), (480, 800, 1200), (0.5, 0.5)),
    "09-speak":           ("09-speak.png", (3, 2), (480, 800, 1200), (0.5, 0.5)),
    "tarjeta-1-contenido":     ("tarjeta-1-contenido.png", (4, 3), (480, 800, 1200), (0.5, 0.5)),
    "tarjeta-2-start-content": ("tarjeta-2-start-content.png", (4, 3), (480, 800), (0.5, 0.5)),
    "tarjeta-3-speak":         ("tarjeta-3-speak.png", (4, 3), (480, 800), (0.5, 0.5)),
    "tarjeta-4-ia-negocio":    ("tarjeta-4-ia-negocio.png", (4, 3), (480, 800), (0.5, 0.5)),
    "tarjeta-5-portafolios":   ("tarjeta-5-portafolios.png", (4, 3), (480, 800), (0.5, 0.5)),
}
PDFS = ["cj-portafolio-general", "cj-planes-de-contenido", "cj-scale-ai", "cj-speak", "cj-start-content"]
ANCHOS_PORTADA = (220, 400, 640)

# nombre: (archivo fuente, hasta qué segundo (None = entero), segundo del cuadro de espera)
VIDEOS = {
    "nieve":      ("copy_AA450D5D-EC15-4B85-AFAC-328A7AEB224E.mov", None, 2.6),
    "acantilado": ("copy_EBAAC85B-9F49-4C1A-8487-F9991A671773.mov", None, 0.6),
    # Se corta en 22,9 s: el cuadro siguiente abre la escena de "comenta IA y te explico", que es de TikTok.
    "bunker":     ("copy_E80DDF26-E811-4263-A5B9-88EDFFAE5385.mov", 22.9, 10.167),
}
TOPE_VIDEO_MB = {"webm": 2.5, "mp4": 4.0}

# Verticales (9:16), a 720 × 1280 y a los cuadros de la fuente (24).
# nombre: (archivo fuente, segundo de la carátula, con bucle mudo, con la versión con sonido).
# Los que se publicaron en diciembre de 2026 se sacaron con estos mismos ajustes (un guion de ffmpeg aparte) desde los másteres:
# hero-cj-v3-2-master.mp4, CJ-Reel-Film-Look-v8-9x16.mp4 y CJ-FOMO-pauta-v4-siyei.mp4.
# El bucle es el mismo video del hero, sin sonido y a 540 × 960: es lo único que se reproduce solo (primera pantalla del inicio).
# Del hero se publican el bucle y la versión con sonido: la segunda solo se pide cuando la persona oprime "Sonido" en la primera pantalla.
VIDEOS_VERTICALES = {
    "hero":  ("hero-cj-v3-2-master.mp4", 0.5, True, True),
    "undia": ("CJ-Reel-Film-Look-v8-9x16.mp4", 0.3, False, True),
    "fomo":  ("CJ-FOMO-pauta-v4-siyei.mp4", 0.3, False, True),
}
TOPE_BUCLE_KB = {"webm": 650, "mp4": 1024}

# Clips con IA (9:16, 720 × 1280, con sonido, de 5 a 10 s): las muestras "100 % con IA" del inicio, de /planes/ y de /contenido-con-ia/.
# nombre: (recorte ya revisado, carátula). La fuente de cada uno es un recorte en H.264 con AAC a 720 × 1280, ya cortado en el tramo que se
# revisó cuadro por cuadro y se escuchó (ni en la imagen ni en el sonido se nombra de quién es el producto). El MP4 se publica tal cual
# (sin volver a comprimir, sin metadatos) y el WebM (AV1 con Opus) se saca de él.
#   tigre:    una pieza propia de CJ (una modelo con gafas y un cachorro de tigre; cierra con el logo), completa, 7,7 s. La música original no se pudo identificar y se cambió por una propia
#             (generada en la cuenta del usuario), acelerada un 5 % para que el primer tiempo de cada compás caiga en los cortes
#             de 3,07 s, 5,00 s y 6,93 s; antes del primer corte (1,77 s) suena apagada.
#             Reemplazó al clip de la pareja en selfie por pedido del usuario (3/12/2026).
#   producto: generación directa (hf_20260929_003132_…), de 0,333 a 5,75 s; el sonido original se quitó y lleva música propia.
#   lago:     un reel editorial ya montado, en tres tramos (0,000–0,967 s, 2,000–3,500 s y 7,500–10,433 s) y con recorte; lleva música propia.
# El detalle (archivos originales, niveles de sonido y por qué estos tres) está en el informe de selección del repo del equipo
# (clientes/cj-casa-digital/web/). Regla: los nombres de archivo dicen qué se ve, nunca de quién es el producto.
CLIPS_IA = {
    "tigre":    ("04-modelo-y-tigre_720x1280.mp4", "04-modelo-y-tigre_720x1280_caratula.jpg"),
    "producto": ("02-producto-en-manos_720x1280.mp4", "02-producto-en-manos_720x1280_caratula.jpg"),
    "lago":     ("03-editorial-lago_720x1280.mp4", "03-editorial-lago_720x1280_caratula.jpg"),
}
TOPE_CLIP_KB = {"webm": 1300, "mp4": 1500}   # el más largo dura 10 s


def kb(ruta): return ruta.stat().st_size / 1024

def recortar(im, proporcion, foco=(0.5, 0.5)):
    """Recorta a la proporción pedida, sin deformar, dejando el punto de foco lo más centrado que se pueda."""
    w, h = im.size; pw, ph = proporcion
    if w * ph > h * pw:   # sobra ancho
        nw = round(h * pw / ph); x = min(max(round(w * foco[0] - nw / 2), 0), w - nw); return im.crop((x, 0, x + nw, h))
    nh = round(w * ph / pw); y = min(max(round(h * foco[1] - nh / 2), 0), h - nh); return im.crop((0, y, w, y + nh))

def guardar(im, ruta, formato, tope_kb=None):
    """Guarda en el formato pedido; si pasa el tope, baja la calidad de 5 en 5 hasta el piso."""
    calidad, piso = CALIDAD[formato]
    while True:
        if formato == "avif": im.save(ruta, "AVIF", quality=calidad, speed=4)
        elif formato == "webp": im.save(ruta, "WEBP", quality=calidad, method=6)
        else: im.save(ruta, "JPEG", quality=calidad, progressive=True, optimize=True)
        if tope_kb is None or kb(ruta) <= tope_kb or calidad - 5 < piso: return calidad
        calidad -= 5

def exportar(im, carpeta, nombre, anchos, jpeg_en=None, version=None):
    carpeta.mkdir(parents=True, exist_ok=True)
    im = im.convert("RGB")
    for ancho in anchos:
        if ancho > im.size[0]: print(f"  OJO: {nombre} se amplía a {ancho} px (la fuente mide {im.size[0]})")
        chica = im.resize((ancho, round(ancho * im.size[1] / im.size[0])), Image.LANCZOS)
        formatos = ["avif", "webp"] + (["jpg"] if (jpeg_en or JPEG_DE_RESPALDO).get(ancho) else [])
        for formato in formatos:
            ruta = carpeta / f"{nombre}-{ancho}-{version or VERSION}.{formato}"
            tope = TOPES.get(ancho, {}).get(formato)
            calidad = guardar(chica, ruta, formato, tope)
            aviso = "  << PASA EL TOPE de %d KB" % tope if tope and kb(ruta) > tope else ""
            print(f"  {ruta.relative_to(RAIZ)}  {chica.size[0]}×{chica.size[1]}  {kb(ruta):.1f} KB  (calidad {calidad}){aviso}")

def imagenes(carpeta, solo=None):
    carpeta = pathlib.Path(carpeta)
    for nombre, (fuente, proporcion, anchos, foco) in IMAGENES.items():
        if solo and nombre not in solo: continue
        ruta = carpeta / fuente
        if not ruta.exists(): print(f"FALTA la fuente {ruta}"); continue
        print(nombre); exportar(recortar(Image.open(ruta), proporcion, foco), DIR_IMG, nombre, anchos)

def portadas():
    """La portada es la página 1 del PDF publicado: si un PDF se vuelve a sacar, se vuelve a correr esto."""
    with tempfile.TemporaryDirectory() as tmp:
        for pdf in PDFS:
            base = pathlib.Path(tmp) / pdf
            subprocess.run(["pdftoppm", "-f", "1", "-l", "1", "-r", "110", "-png", "-singlefile", str(RAIZ / "portafolios" / f"{pdf}.pdf"), str(base)], check=True)
            print(pdf); exportar(Image.open(f"{base}.png"), DIR_PORTADAS, pdf, ANCHOS_PORTADA, version=VERSION_PORTADAS)

def ffmpeg(*args): subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, args)], check=True)

def video(fuente, nombre, hasta=None, cuadro=1.0):
    """720p a 30 cuadros: AV1 en WebM (primera fuente) y H.264 en MP4 (Safari y iPhone). Un cuadro clave cada 2 s.
    Si se corta, cierra con un fundido corto de imagen y de sonido. El cuadro de espera va a assets/img/sitio/."""
    DIR_VIDEO.mkdir(parents=True, exist_ok=True); DIR_IMG.mkdir(parents=True, exist_ok=True)
    escala = "fps=30,scale=1280:720:force_original_aspect_ratio=increase:flags=lanczos,crop=1280:720,format=yuv420p"
    corte, vf, af = [], escala, "anull"
    if hasta:
        corte = ["-t", f"{hasta:.3f}"]
        vf += f",fade=t=out:st={hasta - 0.3:.3f}:d=0.3"; af = f"afade=t=out:st={hasta - 0.4:.3f}:d=0.4"
    webm, mp4 = DIR_VIDEO / f"cj-{nombre}-720-{VERSION}.webm", DIR_VIDEO / f"cj-{nombre}-720-{VERSION}.mp4"
    ffmpeg("-i", fuente, *corte, "-vf", vf, "-af", af, "-c:v", "libsvtav1", "-preset", "6", "-crf", "42", "-g", "60",
           "-svtav1-params", "tune=0", "-c:a", "libopus", "-b:a", "64k", "-ac", "2", "-map_metadata", "-1", webm)
    ffmpeg("-i", fuente, *corte, "-vf", vf, "-af", af, "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-maxrate", "1100k",
           "-bufsize", "2200k", "-profile:v", "high", "-g", "60", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "96k", "-ac", "2",
           "-map_metadata", "-1", mp4)
    with tempfile.TemporaryDirectory() as tmp:
        png = pathlib.Path(tmp) / "cuadro.png"
        ffmpeg("-ss", f"{cuadro:.3f}", "-i", fuente, "-frames:v", "1", "-vf", "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080", png)
        print(f"cuadro de espera de {nombre} (segundo {cuadro})")
        im = Image.open(png).convert("RGB").resize((960, 540), Image.LANCZOS)
        ruta = DIR_IMG / f"video-{nombre}-960-{VERSION}.webp"; guardar(im, ruta, "webp", TOPES[960]["webp"])   # el atributo poster solo admite un archivo
        print(f"  {ruta.relative_to(RAIZ)}  {kb(ruta):.1f} KB")
    for ruta in (webm, mp4):
        mb = ruta.stat().st_size / 1048576; tope = TOPE_VIDEO_MB[ruta.suffix[1:]]
        dur = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(ruta)], capture_output=True, text=True).stdout.strip()
        print(f"  {ruta.relative_to(RAIZ)}  {mb:.2f} MB  {float(dur):.2f} s" + ("  << PASA EL TOPE de %.1f MB" % tope if mb > tope else ""))

def video_vertical(fuente, nombre, cuadro=0.5, con_bucle=False, con_sonido=True):
    """720 × 1280: AV1 en WebM (primera fuente) y H.264 en MP4 (Safari y iPhone), un cuadro clave cada 2 s. La carátula, a 540 × 960
    en WebP (la que usa el atributo poster) y en JPEG. Con con_bucle, además el bucle mudo a 540 × 960 para la primera pantalla."""
    DIR_VIDEO.mkdir(parents=True, exist_ok=True); DIR_IMG.mkdir(parents=True, exist_ok=True)
    vf = "scale=720:1280:flags=lanczos,format=yuv420p"
    webm, mp4 = DIR_VIDEO / f"cj-{nombre}-720v-{VERSION}.webm", DIR_VIDEO / f"cj-{nombre}-720v-{VERSION}.mp4"
    salidas = []
    if con_sonido:
        ffmpeg("-i", fuente, "-vf", vf, "-c:v", "libsvtav1", "-preset", "6", "-crf", "40", "-g", "48", "-svtav1-params", "tune=0",
               "-c:a", "libopus", "-b:a", "64k", "-ac", "2", "-map_metadata", "-1", webm)
        ffmpeg("-i", fuente, "-vf", vf, "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-maxrate", "1400k", "-bufsize", "2800k",
               "-profile:v", "high", "-g", "48", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "96k", "-ac", "2", "-map_metadata", "-1", mp4)
        salidas = [webm, mp4]
    if con_bucle:
        vfb = "scale=540:960:flags=lanczos,format=yuv420p"
        bw, bm = DIR_VIDEO / f"cj-{nombre}-bucle-540v-{VERSION}.webm", DIR_VIDEO / f"cj-{nombre}-bucle-540v-{VERSION}.mp4"
        ffmpeg("-i", fuente, "-vf", vfb, "-an", "-c:v", "libsvtav1", "-preset", "6", "-crf", "44", "-g", "48", "-svtav1-params", "tune=0", "-map_metadata", "-1", bw)
        ffmpeg("-i", fuente, "-vf", vfb, "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-maxrate", "900k", "-bufsize", "1800k",
               "-profile:v", "high", "-g", "48", "-movflags", "+faststart", "-map_metadata", "-1", bm)
        salidas += [bw, bm]
    with tempfile.TemporaryDirectory() as tmp:
        png = pathlib.Path(tmp) / "cuadro.png"
        ffmpeg("-ss", f"{cuadro:.3f}", "-i", fuente, "-frames:v", "1", "-vf", "scale=540:960:flags=lanczos", png)
        im = Image.open(png).convert("RGB")
        im.save(DIR_IMG / f"video-{nombre}-540v-{VERSION}.webp", "WEBP", quality=74, method=6)
        im.save(DIR_IMG / f"video-{nombre}-540v-{VERSION}.jpg", "JPEG", quality=76, optimize=True)
        print(f"carátula de {nombre} (segundo {cuadro}): {kb(DIR_IMG / f'video-{nombre}-540v-{VERSION}.webp'):.1f} KB en WebP")
    for ruta in salidas:
        es_bucle = "-bucle-" in ruta.name
        tope = TOPE_BUCLE_KB[ruta.suffix[1:]] if es_bucle else TOPE_VIDEO_MB[ruta.suffix[1:]] * 1024
        print(f"  {ruta.relative_to(RAIZ)}  {kb(ruta) / 1024:.2f} MB" + ("  << PASA EL TOPE de %d KB" % tope if kb(ruta) > tope else ""))

def verticales(carpeta, solo=None):
    for nombre, (fuente, cuadro, con_bucle, con_sonido) in VIDEOS_VERTICALES.items():
        if solo and nombre not in solo: continue
        ruta = pathlib.Path(carpeta) / fuente
        if not ruta.exists(): print(f"FALTA la fuente {ruta}"); continue
        print(nombre); video_vertical(ruta, nombre, cuadro, con_bucle, con_sonido)

def clips(carpeta, solo=None):
    carpeta = pathlib.Path(carpeta); DIR_VIDEO.mkdir(parents=True, exist_ok=True); DIR_IMG.mkdir(parents=True, exist_ok=True)
    for nombre, (fuente, caratula) in CLIPS_IA.items():
        if solo and nombre not in solo: continue
        if not (carpeta / fuente).exists(): print(f"FALTA la fuente {carpeta / fuente}"); continue
        webm, mp4 = DIR_VIDEO / f"cj-ia-{nombre}-720v-{VERSION}.webm", DIR_VIDEO / f"cj-ia-{nombre}-720v-{VERSION}.mp4"
        ffmpeg("-i", carpeta / fuente, "-c:v", "libsvtav1", "-preset", "5", "-crf", "38", "-g", "48", "-svtav1-params", "tune=0",
               "-pix_fmt", "yuv420p", "-c:a", "libopus", "-b:a", "64k", "-ac", "2", "-map_metadata", "-1", webm)
        ffmpeg("-i", carpeta / fuente, "-c", "copy", "-map_metadata", "-1", "-movflags", "+faststart", mp4)
        im = Image.open(carpeta / caratula).convert("RGB").resize((540, 960), Image.LANCZOS)
        im.save(DIR_IMG / f"video-ia-{nombre}-540v-{VERSION}.webp", "WEBP", quality=74, method=6)
        im.save(DIR_IMG / f"video-ia-{nombre}-540v-{VERSION}.jpg", "JPEG", quality=76, optimize=True)
        for ruta in (webm, mp4):
            tope = TOPE_CLIP_KB[ruta.suffix[1:]]
            print(f"  {ruta.relative_to(RAIZ)}  {kb(ruta):.0f} KB" + ("  << PASA EL TOPE de %d KB" % tope if kb(ruta) > tope else ""))

def videos(carpeta, solo=None):
    for nombre, (fuente, hasta, cuadro) in VIDEOS.items():
        if solo and nombre not in solo: continue
        ruta = pathlib.Path(carpeta) / fuente
        if not ruta.exists(): print(f"FALTA la fuente {ruta}"); continue
        print(nombre); video(ruta, nombre, hasta, cuadro)

def pesos():
    malos = 0
    for carpeta in (DIR_IMG, DIR_PORTADAS, DIR_VIDEO):
        total = 0
        for ruta in sorted(carpeta.glob("*")):
            total += ruta.stat().st_size; partes = ruta.stem.split("-")
            tope = None
            if "-bucle-" in ruta.name: tope = TOPE_BUCLE_KB[ruta.suffix[1:]]
            elif ruta.name.startswith("cj-ia-"): tope = TOPE_CLIP_KB[ruta.suffix[1:]]
            elif ruta.suffix in (".webm", ".mp4"): tope = TOPE_VIDEO_MB[ruta.suffix[1:]] * 1024
            elif len(partes) > 2 and partes[-2].isdigit(): tope = TOPES.get(int(partes[-2]), {}).get(ruta.suffix[1:])
            if tope and kb(ruta) > tope: malos += 1; print(f"PASA EL TOPE ({tope:.0f} KB): {ruta.relative_to(RAIZ)}  {kb(ruta):.1f} KB")
        print(f"{carpeta.relative_to(RAIZ)}: {len(list(carpeta.glob('*')))} archivos, {total / 1048576:.2f} MB")
    return malos

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="orden", required=True)
    a = sub.add_parser("imagenes"); a.add_argument("carpeta"); a.add_argument("--solo", nargs="*")
    sub.add_parser("portadas")
    a = sub.add_parser("videos"); a.add_argument("carpeta"); a.add_argument("--solo", nargs="*")
    a = sub.add_parser("verticales"); a.add_argument("carpeta"); a.add_argument("--solo", nargs="*")
    a = sub.add_parser("clips"); a.add_argument("carpeta"); a.add_argument("--solo", nargs="*")
    a = sub.add_parser("una"); a.add_argument("fuente"); a.add_argument("nombre"); a.add_argument("--proporcion", default="4:3")
    a.add_argument("--anchos", default="480,800,1200"); a.add_argument("--foco", default="0.5,0.5")
    sub.add_parser("pesos")
    o = p.parse_args()
    if o.orden == "imagenes": imagenes(o.carpeta, o.solo)
    elif o.orden == "portadas": portadas()
    elif o.orden == "videos": videos(o.carpeta, o.solo)
    elif o.orden == "verticales": verticales(o.carpeta, o.solo)
    elif o.orden == "clips": clips(o.carpeta, o.solo)
    elif o.orden == "una":
        exportar(recortar(Image.open(o.fuente), tuple(map(int, o.proporcion.split(":"))), tuple(map(float, o.foco.split(",")))), DIR_IMG, o.nombre, tuple(map(int, o.anchos.split(","))))
    elif o.orden == "pesos": sys.exit(1 if pesos() else 0)
