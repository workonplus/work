#!/usr/bin/env python3
"""강아지 그림 00(app/icons/faces/00.png)을 색 면 여섯 장짜리 선 그림(SVG path)으로 옮긴다 → scripts/app-icon/face-00.svg.
앱 아이콘 SVG(app/app-icon.svg·favicon.svg)를 PNG를 품지 않고 가볍게(약 7KB) 두려고 쓴다. 그림 00을 바꿀 때만 돌리고,
그다음 build-app-icons.py를 돌린다. 필요한 것: numpy·opencv-python·scipy·pillow·potracer.

    python3 scripts/app-icon/trace-face-00.py
"""
from pathlib import Path

import numpy as np, cv2
from PIL import Image
import potrace
REPO=Path(__file__).resolve().parents[2]
SRC=REPO/'app/icons/faces/00.png'
im=Image.open(SRC).convert('RGBA');K=3
a=np.array(im).astype(np.float32)
rgb=a[...,:3];al=a[...,3]/255
big=lambda x:cv2.resize(x,None,fx=K,fy=K,interpolation=cv2.INTER_CUBIC)
R=big(rgb);A=big(al)
R=cv2.bilateralFilter(R.astype(np.float32),9,30,5)
P=np.array([[250,244,232],[244,227,202],[229,203,170],[50,36,28],[251,171,159],[110,90,80]],np.float32)
lab=np.argmin(((R[:,:,None]-P)**2).sum(-1),-1)
E=lambda n:cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(n,n))
sil=(A>.5)
from scipy import ndimage as nd
edge=sil&~(cv2.erode(sil.astype(np.uint8),E(11))>0)
feat=((lab==3)|(lab==5)|(lab==4))&sil
feat=cv2.morphologyEx(feat.astype(np.uint8),cv2.MORPH_OPEN,E(3))>0
rim=(edge|(cv2.dilate(feat.astype(np.uint8),E(11))>0))
idx=nd.distance_transform_edt(rim|~sil,return_distances=False,return_indices=True)
base=lab[idx[0],idx[1]]
dark=((lab==3)|(lab==5))&sil
pink=(lab==4)&sil
near=cv2.dilate((dark|pink).astype(np.uint8),E(13))>0
tan2=(base==2)&sil; tan=((base==1)|(base==2))&sil
def clean(m,n,near_cut=True):
    if near_cut: pass
    m=cv2.morphologyEx(m.astype(np.uint8),cv2.MORPH_OPEN,E(n))
    return m>0
def soft(m,g): return cv2.GaussianBlur(m.astype(np.float32),(0,0),g)>.5
tan=soft(clean(tan,9),4);tan2=soft(clean(tan2,9),4)
hi=soft((lab==5)&sil,2.5);hi=hi&(cv2.erode(cv2.morphologyEx(dark.astype(np.uint8),cv2.MORPH_CLOSE,E(25)),E(13))>0);sil=soft(sil,1.5)
tan&=cv2.dilate(sil.astype(np.uint8),E(3))>0
# 귀/얼굴 바깥쪽 가장자리까지 색이 차게
layers=[('#faf4e8',sil,40),('#f4e3ca',tan,150),('#e5cbaa',tan2,200),('#fbab9f',pink,60),('#32241c',dark,30),('#6e5a50',hi,150)]
def path(m,turd):
    pl=potrace.Bitmap(~m).trace(turdsize=turd*3,alphamax=1.1,opttolerance=2.2)
    S=1/K; o=[]
    f=lambda p:(round(p.x*S),round(p.y*S))
    for c in pl:
        x,y=f(c.start_point);o.append(f'M{x} {y}');cur=(x,y)
        for s in c.segments:
            pts=[s.c,s.end_point] if s.is_corner else [s.c1,s.c2,s.end_point]
            q=[f(p) for p in pts]
            if s.is_corner:
                for p in q:
                    if p!=cur:o.append(f'l{p[0]-cur[0]} {p[1]-cur[1]}');cur=p
            else:
                d=' '.join(f'{p[0]-cur[0]} {p[1]-cur[1]}' for p in q);o.append('c'+d);cur=q[-1]
        o.append('z')
    return ''.join(o).replace(' -','-')
out=[]
for c,m,t in layers:
    d=path(m,t);print(c,len(d));out.append(f'<path fill="{c}" d="{d}"/>')
body=''.join(out)
(Path(__file__).resolve().parent/'face-00.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 432">{body}</svg>\n',encoding='utf-8')
print('face-00.svg',len(body))
