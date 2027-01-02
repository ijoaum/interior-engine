import glob
import os
import re
import unicodedata

from PIL import Image, ImageChops


def main():
    patterns = ('output/Casa de*.png', 'output/Prédio com*.png', 'output/Torre*.png')
    for filename in (item for pattern in patterns for item in glob.glob(pattern)):
        with Image.open(filename) as source:
            image = source.convert('RGB').crop((0, 60, source.width, source.height))
        background = image.getpixel((image.width - 3, 3))
        difference = ImageChops.difference(image, Image.new('RGB', image.size, background))
        left, top, right, bottom = difference.point(lambda value: 255 if value > 10 else 0).getbbox()

        width, height = right - left + 30, bottom - top + 30
        if width / height > 1.2:
            height = int(width / 1.2)
        else:
            width = int(height * 1.2)
        thumbnail = Image.new('RGB', (width, height), background)
        thumbnail.paste(image, (width // 2 - (left + right) // 2, height // 2 - (top + bottom) // 2))
        normalized = unicodedata.normalize('NFD', os.path.basename(filename)[:-4])
        name = ''.join(character for character in normalized if not unicodedata.combining(character)).lower()
        name = re.sub('[^a-z0-9]+', ' ', name).strip().replace(' ', '-')
        thumbnail.resize((480, 400), Image.LANCZOS).save(f'site/data/rooms/{name}.webp', quality=84)
        print(name)


if __name__ == '__main__':
    main()
