from PIL import Image,ImageChops
import glob,os,unicodedata,re
for f in glob.glob('saida/Casa de*.png')+glob.glob('saida/Prédio com*.png')+glob.glob('saida/Torre*.png'):
    im=Image.open(f).convert('RGB'); im=im.crop((0,60,im.width,im.height)); c=im.getpixel((im.width-3,3)); x0,y0,x1,y1=ImageChops.difference(im,Image.new('RGB',im.size,c)).point(lambda v:255 if v>10 else 0).getbbox()
    w,h=x1-x0+30,y1-y0+30
    if w/h>1.2:h=int(w/1.2)
    else:w=int(h*1.2)
    o=Image.new('RGB',(w,h),c); o.paste(im,(w//2-(x0+x1)//2,h//2-(y0+y1)//2))
    s=unicodedata.normalize('NFD',os.path.basename(f)[:-4]); s=''.join(k for k in s if not unicodedata.combining(k)).lower(); s=re.sub('[^a-z0-9]+',' ',s).strip().replace(' ','-')
    o.resize((480,400),Image.LANCZOS).save(f'site/comodos/{s}.webp',quality=84); print(s)
