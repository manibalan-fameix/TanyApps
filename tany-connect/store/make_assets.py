# Makes the Microsoft Store package's images from Tany's own app icon (public/brand/icon-512.png), unchanged.
# Run from tany-connect/: python3 store/make_assets.py  (needs Pillow)
from PIL import Image

logo = Image.open("../public/brand/icon-512.png").convert("RGBA")


def square(size, name, pad=0.0):
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = round(size * (1 - 2 * pad))
    canvas.alpha_composite(logo.resize((inner, inner), Image.LANCZOS), ((size - inner) // 2, (size - inner) // 2))
    canvas.save(f"store/Assets/{name}.png")


def wide(w, h, name):
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    inner = round(h * 0.8)
    canvas.alpha_composite(logo.resize((inner, inner), Image.LANCZOS), ((w - inner) // 2, (h - inner) // 2))
    canvas.save(f"store/Assets/{name}.png")


square(44, "Square44x44Logo")
square(150, "Square150x150Logo", pad=0.1)
square(50, "StoreLogo")
wide(310, 150, "Wide310x150Logo")
print("ok")
