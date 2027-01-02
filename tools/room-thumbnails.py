import glob
import os
import unicodedata

from PIL import Image, ImageChops


def main():
    total_bytes = 0
    background = None
    for filename in glob.glob('output/*.png'):
        with Image.open(filename) as source:
            image = source.convert('RGB').crop((0, 60, 880, 720))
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
        name = name.replace(' ', '-')
        destination = f'site/data/rooms/{name}.webp'
        thumbnail.resize((360, 300), Image.LANCZOS).save(destination, quality=82)
        total_bytes += os.path.getsize(destination)
    print(len(os.listdir('site/data/rooms')), total_bytes, background)


if __name__ == '__main__':
    main()
