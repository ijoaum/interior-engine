from PIL import Image,ImageChops
import glob,os,unicodedata
tot=0
for f in glob.glob('saida/*.png'):
    im=Image.open(f).convert('RGB').crop((0,60,880,720)); c=im.getpixel((im.width-3,3)); x0,y0,x1,y1=ImageChops.difference(im,Image.new('RGB',im.size,c)).point(lambda v:255 if v>10 else 0).getbbox()
    w,h=x1-x0+30,y1-y0+30
    if w/h>1.2:h=int(w/1.2)
    else:w=int(h*1.2)
    o=Image.new('RGB',(w,h),c); o.paste(im,(w//2-(x0+x1)//2,h//2-(y0+y1)//2))
    s=unicodedata.normalize('NFD',os.path.basename(f)[:-4]); s=''.join(k for k in s if not unicodedata.combining(k)).lower().replace(' ','-')
    p=f'site/comodos/{s}.webp'; o.resize((360,300),Image.LANCZOS).save(p,quality=82); tot+=os.path.getsize(p)
print(len(os.listdir('site/comodos')),tot,c)
