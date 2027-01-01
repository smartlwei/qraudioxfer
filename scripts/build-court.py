"""Generate Court 07 offline samples with Pillow, ReportLab and FFmpeg."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from reportlab import rl_config
import zipfile
import base64,gzip,hashlib,io,json,math,os,struct,subprocess,tempfile,zlib

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'pages'/'court'
OUT.mkdir(exist_ok=True)
FONT = os.getenv('COURT_FONT','/System/Library/Fonts/Supplemental/Arial Bold.ttf')
K=1024
M=K*K
ink='#1d1b3b'
sun='#ffcf38'
red='#fa5641'
cream='#fff6df'
teal='#22bcb4'
def scene(t, number):
    im=Image.new('RGB',(960,600),'#5346c6')
    d=ImageDraw.Draw(im)
    def text(x,y,s,size,c=cream):
        d.text((x,y),s,font=ImageFont.truetype(FONT,size),fill=c,anchor='lm')
    def dot(x,y,r,c,edge=ink,w=6):
        d.ellipse((x-r,y-r,x+r,y+r),c,edge,w)
    def line(points,c=ink,w=6):
        d.line(points,c,w,joint='curve')
    # Sunset bleachers and court markings.
    for i in range(9):
        d.rectangle((0,145+i*23,960,158+i*23),'#6255d2')
    for i in range(24):
        x=i*42
        y=322+int(10*math.sin(t*math.tau*4+i*5))
        dot(x,y,24,ink)
        line([(x-20,y-20),(x,y+14),(x+20,y-27)],ink,9)
    d.rectangle((0,343,960,599),teal)
    d.ellipse((-160,363,930,647),outline=cream,width=5)
    line([(550,354),(491,600)],cream,4)
    text(42,53,'COURT 07',54,sun)
    text(44,102,'THE LAST NUGGET   /   STREETBALL',18)
    d.rounded_rectangle((716,28,917,94),16,ink)
    text(740,61,'00 : 0'+str(max(0,6-int(t*6))),36,sun)
    line([(866,376),(866,120)],ink,20)
    d.rounded_rectangle((829,118,888,229),9,cream,ink,6)
    for a in range(6):
        line([(723+a*23,210),(752+a*12,280)],cream,4)
    line([(750,280),(816,280)],cream,4)
    # Dribble twice, jump and throw, then waddle away.
    u=min(1,max(0,(t-.34)/.40))
    x=226+321*u-321*max(0,(t-.8)/.2)
    hop=math.sin(math.pi*u)
    y=341-142*hop+9*math.sin(t*math.tau*6)
    d.ellipse((x-140,465,x+140,497),'#12908d')
    for side in (-1,1):
        foot=x+side*(54+17*math.sin(t*math.tau*6))
        line([(x+side*35,y+64),(foot,y+118),(foot+33,y+118)],ink,19)
        line([(x+side*35,y+64),(foot,y+118),(foot+33,y+118)],'#ff9938',9)
    for a in range(3):
        dot(x-40+a*29,y-105-(a%2)*13,23,red)
    dot(x,y,113,sun)
    d.pieslice((x-112,y-112,x+112,y+112),17,163,ink)
    text(x-26,y+68,'07',44,cream)
    for a in (-25,41):
        dot(x+a,y-36,24,cream)
        dot(x+a+7,y-39,10,ink)
    d.polygon([(x-9,y-8),(x+47,y-8),(x+16,y+17)],'#ff8542',ink,5)
    dot(x-94,y+33,35,'#ffae29')
    dot(x+99,y+25-hop*74,32,'#ffae29')
    if t<.54:
        bx=x+158
        by=y+8+79*abs(math.sin(math.pi*6*t))*(1-hop)-104*hop
    elif t<.78:
        f=(t-.54)/.24
        bx=544+234*f
        by=103+107*f-93*math.sin(math.pi*f)
    else:
        f=(t-.78)/.22
        bx=778-68*f
        by=210+213*min(1,f*1.6)**2-75*max(0,math.sin((f-.625)*math.pi*2.66))*(f>.625)
    dot(bx,by,49,'#ff7734')
    line([(bx-46,by),(bx+46,by)],ink,4)
    line([(bx,by-47),(bx,by+47)],ink,4)
    for a in (-1,1):
        line([(bx+18*a,by-42),(bx+32*a,by),(bx+18*a,by+42)],ink,4)
    line([(716,210),(850,210)],ink,19)
    line([(716,210),(850,210)],red,10)
    if t>.78: text(580,130,'+2!',64,sun)
    d.rectangle((0,534,960,600),ink)
    text(44,567,['01   DRIBBLE','02   TAKE OFF','03   SHOOT','04   SCORE'][sum(t>=v for v in [.34,.54,.78])],23)
    text(740,567,'FRAME  %03d'%number,22,sun)
    return im

def png():
    b=io.BytesIO()
    scene(.45,54).resize((1040,650)).save(b,'PNG',compress_level=0)
    data=b.getvalue()
    pad=bytes(2*M-len(data)-12)
    chunk=b'qrXt'+pad
    return data[:-12]+struct.pack('>I',len(pad))+chunk+struct.pack('>I',zlib.crc32(chunk))+data[-12:]

def gif():
    b=io.BytesIO()
    frames=[scene(i/120,i) for i in range(120)]
    frames[0].save(b,'GIF',save_all=True,append_images=frames[1:],duration=50,loop=0,disposal=2)
    data=b.getvalue()[:-1]
    # GIF comment sub-blocks hold any remaining bytes.
    n=5*M-len(data)-4
    if n<2: raise ValueError("GIF exceeds target size")
    chunks=[]
    while n:
        k=min(255,n-1)
        if n-k==2: k-=1
        chunks.append(bytes([k])+b' '*k)
        n-=k+1
    return data+b'!\xfe'+b''.join(chunks)+b'\0;'

def pdf():
    rl_config.useA85=0
    def render(pad):
        b=io.BytesIO()
        c=canvas.Canvas(b,pagesize=(720,540),pageCompression=0,invariant=1)
        c.setTitle('Court 07 / The Last Nugget')
        for i in range(12):
            c.setFillColor(ink)
            c.rect(0,0,720,540,fill=1,stroke=0)
            c.drawImage(ImageReader(scene(i/12,i*10)),0,90,720,450)
            c.setFillColor(cream)
            c.setFont('Helvetica-Bold',22)
            c.drawString(32,40,'THE LAST NUGGET   /   STORYBOARD')
            c.drawRightString(688,40,'%02d   /   12'%(i+1))
            if i==11: c.addLiteral('%'+(' '*pad))
            c.showPage()
        c.save()
        return b.getvalue()
    pad=0
    for _ in range(4):
        data=render(pad)
        if len(data)==20*M: return data
        pad+=20*M-len(data)
    raise ValueError('PDF size')

def video():
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'court.mp4'
        proc=subprocess.Popen(['ffmpeg','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s','960x600','-r','24','-i','-','-c:v','libx264','-pix_fmt','yuv420p','-crf','19','-threads','1','-movflags','+faststart',str(path)],stdin=subprocess.PIPE)
        for i in range(144): proc.stdin.write(scene(i/144,i).tobytes())
        proc.stdin.close()
        assert proc.wait()==0
        data=path.read_bytes()
    n=500*K-len(data)
    return data+struct.pack('>I4s',n,b'free')+bytes(n-8)

def archive(size):
    # Stored BMPs provide individually checkable frames. Fit the final crop
    # to the remaining budget and keep padding below a single scanline.
    count=size//(960*600*3)
    buf=io.BytesIO()
    def put(z,name,data):
        z.writestr(zipfile.ZipInfo(name,(2026,1,1,0,0,0)),data)
    with zipfile.ZipFile(buf,'w') as z:
        for i in range(count):
            b=io.BytesIO()
            scene(i/count,i).save(b,'BMP')
            put(z,'frames/shot-%03d.bmp'%i,b.getvalue())
        name='bonus/cover.bmp'
        used=buf.tell()+22+sum(46+len(n) for n in z.namelist())+76+2*len(name)
        remaining=size-used
        height=(remaining-54)//(960*3)
        assert height>0
        b=io.BytesIO()
        scene(.45,45).crop((0,(600-height)//2,960,(600-height)//2+height)).save(b,'BMP')
        data=b.getvalue()
        put(z,name,data)
        z.comment=b'.'*(remaining-len(data))
    return buf.getvalue()

def story():
    body="""07 号球场｜最后一投 🐥🏀
解说：倒计时六秒，场上只剩一只鸡。
教练：稳住，别急！
小鸡：教练，我一直都是鸡。

00:00  运球。观众开始数拍子。
00:02  起跳。翅膀申请临时加班。
00:03  出手。球飞得比鸡高。
00:05  进球。两分到手，全场起立。
00:06  赛后采访：请问你有什么诀窍？
       吃饱，睡好，投完就跑。

COURT 07 / THE LAST NUGGET
UTF-8 · 中文 / English / 日本語 / 🐣
""".encode()
    tail=b'END OF REPLAY / 07\n'
    return body+b'0123456789abcdef\n'*((K-len(body)-len(tail))//17)+b'.'*((K-len(body)-len(tail))%17)+tail

metadata={}
for ext,make,size in [('txt',story,K),('mp4',video,500*K),('png',png,2*M),('gif',gif,5*M),('pdf',pdf,20*M),('zip50',lambda:archive(50*M),50*M),('zip100',lambda:archive(100*M),100*M)]:
    data=make()
    assert len(data)==size
    payload=base64.b64encode(gzip.compress(data,6,mtime=0)).decode()
    metadata[ext]={'size':size,'hash':hashlib.sha256(data).hexdigest()}
    (OUT/(ext+'.js')).write_text("export default '"+payload+"'\n")
    print(ext,size,len(payload),flush=True)
(OUT/'manifest.js').write_text('export default '+json.dumps(metadata,indent=2)+'\n')
