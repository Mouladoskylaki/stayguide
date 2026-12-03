"""Reproduce synthetic feasibility fixtures using already installed Pillow; no network."""
from pathlib import Path
from PIL import Image, ImageDraw, TiffImagePlugin
import hashlib, json, struct
root=Path(__file__).resolve().parent
im=Image.new('RGB',(1200,800),'white');d=ImageDraw.Draw(im)
for box,color in [((0,0,599,399),'red'),((600,0,1199,399),'green'),((0,400,599,799),'blue'),((600,400,1199,799),'yellow')]:d.rectangle(box,fill=color)
for x in range(0,1200,40):d.line((x,0,1199-x,799),fill='white',width=2)
im.save(root/'valid.jpg',quality=90);im.save(root/'valid.png');im.save(root/'valid.webp',quality=90)
exif=Image.Exif();exif[271]='SYNTHETIC CAMERA';exif[272]='TEST MODEL';exif[274]=6
R=TiffImagePlugin.IFDRational
exif[34853]={1:'N',2:(R(1),R(2),R(3)),3:'E',4:(R(4),R(5),R(6))}
im.save(root/'metadata-oriented.jpg',quality=90,exif=exif)
def app(marker,payload):return bytes([255,marker])+struct.pack('>H',len(payload)+2)+payload
xmp=b'http://ns.adobe.com/xap/1.0/\0'+b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><synthetic>SYNTHETIC-XMP</synthetic></x:xmpmeta>'
iptc=b'\x1c\x02\x50\x00\x0fSYNTHETIC-AUTHOR'
resource=b'8BIM\x04\x04\x00\x00'+struct.pack('>I',len(iptc))+iptc+(b'\0' if len(iptc)%2 else b'')
b=(root/'metadata-oriented.jpg').read_bytes();(root/'metadata-oriented.jpg').write_bytes(b[:2]+app(225,xmp)+app(237,b'Photoshop 3.0\0'+resource)+b[2:])
a=Image.new('RGB',(32,24),'red');b=Image.new('RGB',(32,24),'blue');a.save(root/'animated.webp',save_all=True,append_images=[b],duration=100,loop=0)
(root/'truncated.jpg').write_bytes((root/'valid.jpg').read_bytes()[:100])
(root/'corrupt.png').write_bytes(b'\x89PNG\r\n\x1a\n'+b'broken')
(root/'disguised-html.jpg').write_text('<html><script>synthetic</script></html>\n')
(root/'disguised-svg.png').write_text('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>\n')
(root/'png-named-jpeg.jpg').write_bytes((root/'valid.png').read_bytes())
Image.new('RGB',(6000,4100),'navy').save(root/'oversized-pixels.png')
Image.new('RGB',(8193,1),'navy').save(root/'oversized-axis.png')
Image.new('RGB',(2048,8),'navy').save(root/'extreme-aspect.png')
records=[]
for p in sorted(root.iterdir()):
 if p.suffix not in ['.jpg','.png','.webp']:continue
 try:
  with Image.open(p) as pic:
   info={'format':pic.format,'width':pic.width,'height':pic.height,'frames':getattr(pic,'n_frames',1)};pic.load()
 except Exception:info={'decode':'rejected'}
 records.append({'file':p.name,'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),**info})
(root/'manifest.json').write_text(json.dumps({'syntheticOnly':True,'generator':'Pillow 10.2.0; generate.py','verification':'Pillow header identification plus actual load; SHA-256','unavailable':['C2PA fixture generation/verification; no signing tool installed','HEIC input fixture and decoder not evaluated'],'fixtures':records},indent=2)+'\n')
