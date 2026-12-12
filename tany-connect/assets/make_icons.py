# Makes Tany Connect's Windows icons from Tany's own app icon (public/brand/icon-512.png), unchanged:
#   tany.ico      the logo, at every size Windows uses (16 to 256 px)
#   tany-off.ico  the same logo in grey, for the tray when something needs a look
# Run from tany-connect/: python3 assets/make_icons.py  (needs Pillow)
from PIL import Image, ImageOps

SIZES = [(16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (64, 64), (128, 128), (256, 256)]
logo = Image.open("../public/brand/icon-512.png").convert("RGBA")
logo.save("assets/tany.ico", sizes=SIZES)

grey = ImageOps.grayscale(logo).convert("RGBA")
grey.putalpha(logo.getchannel("A"))
grey.save("assets/tany-off.ico", sizes=SIZES)
print("ok")
