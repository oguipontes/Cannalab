"""Gera o ícone do app (aplicativo/icone.png) com as mesmas formas de interface/public/favicon.svg.

    python3 instalacao/comum/gerar_icone.py

Desenha em 1024 px e reduz para 512 px (bordas suaves). Requer Pillow.
O instalador do Windows converte este PNG em .ico sozinho.
"""

from pathlib import Path

from PIL import Image, ImageDraw

RAIZ = Path(__file__).resolve().parents[2]
E = 1024 / 64  # escala: o desenho original é 64x64


def bezier(p0, p1, p2, p3, n=40):
    return [
        tuple((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t**2 * c + t**3 * d
              for a, b, c, d in zip(p0, p1, p2, p3, strict=True))
        for t in (i / n for i in range(n + 1))
    ]


def esc(pontos):
    return [(x * E, y * E) for x, y in pontos]


img = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle((0, 0, 1023, 1023), radius=int(15 * E), fill="#18201b")

# folha central
folha = bezier((32, 12), (38, 19), (41, 27), (41, 34)) + bezier((41, 34), (41, 41), (37, 46), (32, 48)) \
    + bezier((32, 48), (27, 46), (23, 41), (23, 34)) + bezier((23, 34), (23, 27), (26, 19), (32, 12))
d.polygon(esc(folha), fill="#9ed8b4")
d.line(esc([(32, 22), (32, 52)]), fill="#18201b", width=int(2.5 * E))

# folhas laterais
esq = bezier((14, 30), (21, 30), (27, 34), (30, 40)) + bezier((30, 40), (24, 42), (17, 40), (14, 30))
dir_ = [(64 - x, y) for x, y in esq]
d.polygon(esc(esq), fill="#7fc49b")
d.polygon(esc(dir_), fill="#7fc49b")

destino = RAIZ / "aplicativo" / "icone.png"
img.resize((512, 512), Image.LANCZOS).save(destino)
print(f"Ícone salvo em {destino}")
