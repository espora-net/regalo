"""Prepara el grabado de reserva, la imagen social y el primer plano transparente."""

import argparse
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

RAIZ = Path(__file__).resolve().parents[1]
TAMANO = (1536, 922)


def preparar(maestro, cartel, destino, revision=None):
    imagen = Image.open(maestro).convert("RGB").resize(TAMANO, Image.Resampling.LANCZOS)
    cartel = Image.open(cartel).convert("RGB").resize(TAMANO, Image.Resampling.LANCZOS)
    destino.mkdir(parents=True, exist_ok=True)
    # El cartel, con sol y cigüeñas fijos, queda solo como imagen para redes sociales.
    cartel.save(destino / "plaza-cervantes-cartel.jpg", quality=88, subsampling=0, optimize=True)

    # El cielo es el papel conectado al borde superior; los contornos cerrados
    # conservan las fachadas opacas para que no se vean astros a traves de ellas.
    tinta = ImageOps.grayscale(imagen).point(lambda valor: 255 if valor < 214 else 0)
    barreras = tinta.filter(ImageFilter.MaxFilter(3))
    ImageDraw.Draw(barreras).rectangle((0, 610, TAMANO[0], TAMANO[1]), fill=255)
    ImageDraw.floodfill(barreras, (0, 0), 128)
    cielo = barreras.point(lambda valor: 255 if valor == 128 else 0)
    alfa = ImageChops.invert(cielo).filter(ImageFilter.MinFilter(3))
    alfa = ImageChops.lighter(alfa, tinta).filter(ImageFilter.GaussianBlur(0.35))
    if alfa.getextrema() != (0, 255):
        raise ValueError("No se han separado el cielo y la arquitectura")
    primer_plano = imagen.convert("RGBA")
    primer_plano.putalpha(alfa)
    primer_plano.save(destino / "plaza-cervantes-capa.webp", quality=93, method=6, exact=True)

    # Reserva neutra mientras carga la escena: misma arquitectura que el lienzo,
    # sin astros, aves ni nidos, y cielo del color del papel.
    for ancho in (640, 1024, 1536):
        copia = primer_plano.resize((ancho, round(ancho * TAMANO[1] / TAMANO[0])), Image.Resampling.LANCZOS)
        for extension, opciones in (
            ("webp", {"quality": 90, "method": 6, "exact": True}),
            ("avif", {"quality": 72, "speed": 6}),
        ):
            copia.save(destino / f"plaza-cervantes-reserva-{ancho}.{extension}", **opciones)
        copia.save(destino / f"plaza-cervantes-reserva-{ancho}.png", optimize=True)
    if revision:
        fondo = Image.new("RGBA", TAMANO, "#192d28")
        fondo.alpha_composite(primer_plano)
        dibujo = ImageDraw.Draw(fondo)
        for x in range(0, TAMANO[0], 100):
            dibujo.line((x, 0, x, TAMANO[1]), fill="#a7b4a377")
            dibujo.text((x + 3, 18), str(x), fill="#cc644f")
        for y in range(100, TAMANO[1], 100):
            dibujo.line((0, y, TAMANO[0], y), fill="#a7b4a377")
            dibujo.text((5, y + 3), str(y), fill="#cc644f")
        fondo.save(revision)
    print(f"Grabado preparado: {TAMANO[0]}x{TAMANO[1]}, 9 reservas transparentes, cartel social y primer plano.")


if __name__ == "__main__":
    argumentos = argparse.ArgumentParser(description=__doc__)
    argumentos.add_argument("--maestro", type=Path, default=RAIZ / "arte/plaza-verde-maestro.png")
    argumentos.add_argument("--cartel", type=Path, default=RAIZ / "arte/plaza-poster.png")
    argumentos.add_argument("--destino", type=Path, default=RAIZ / "web/estilo/pie")
    argumentos.add_argument("--revision", type=Path)
    opciones = argumentos.parse_args()
    preparar(opciones.maestro, opciones.cartel, opciones.destino, opciones.revision)
