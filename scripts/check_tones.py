#!/usr/bin/env python3
"""Mide la curva de tono (algoritmo YIN) de grabaciones de una sílaba.
Uso: python3 scripts/check_tones.py NOMBRE archivo1.mp3 archivo2.mp3 ...
Escribe NOMBRE_f0.json con inicio/fin/mínimo en semitonos y una curva de 10 puntos.
Sirvió para detectar grabaciones cuyo tono podría no coincidir con su etiqueta."""
import subprocess, sys, os, json
import numpy as np
SR=16000
def load(path):
    raw=subprocess.run(['ffmpeg','-v','quiet','-i',path,'-ac','1','-ar',str(SR),'-f','s16le','-'],capture_output=True).stdout
    return np.frombuffer(raw,dtype=np.int16).astype(np.float32)/32768
def yin(x, fmin=70, fmax=500, frame=1024, hop=160, th=0.15):
    out=[]
    tmin=SR//fmax; tmax=SR//fmin
    for start in range(0,len(x)-frame-tmax,hop):
        f=x[start:start+frame+tmax]
        if np.sqrt(np.mean(f[:frame]**2))<0.01: out.append(np.nan); continue
        w=f[:frame]; n=len(f)
        L=1<<int(np.ceil(np.log2(n+frame)))
        R=np.fft.irfft(np.conj(np.fft.rfft(w,L))*np.fft.rfft(f,L),L)[:tmax+1]
        cs=np.concatenate([[0],np.cumsum(f*f)])
        Et=cs[np.arange(tmax+1)+frame]-cs[np.arange(tmax+1)]
        d=Et[0]+Et-2*R
        cs2=np.cumsum(d[1:]); cm=np.ones_like(d)
        cm[1:]=np.where(cs2>0,d[1:]*np.arange(1,len(d))/np.maximum(cs2,1e-12),1)
        idx=np.where(cm[tmin:]<th)[0]
        if len(idx)==0: out.append(np.nan); continue
        t=idx[0]+tmin
        while t+1<len(cm) and cm[t+1]<cm[t]: t+=1
        out.append(SR/t)
    return np.array(out)
def contour(path):
    f=yin(load(path))
    v=f[~np.isnan(f)]
    if len(v)<8: return None
    st=12*np.log2(v/100.0)
    n=len(st); a=st[:max(2,n//5)].mean(); m=st[n*2//5:n*3//5].mean(); b=st[-max(2,n//5):].mean(); lo=st.min(); loi=np.argmin(st)/n
    xs=np.linspace(0,len(st)-1,10)
    curve=np.interp(xs,np.arange(len(st)),st).tolist()
    return dict(start=a,mid=m,end=b,min=lo,minpos=loi,range=st.max()-st.min(),mean=float(st.mean()),curve=curve)
def classify(c):
    # heuristic, semitones relative to median
    d=c['end']-c['start']
    if d<-4: return 4
    if c['minpos']>0.25 and c['minpos']<0.85 and c['end']-c['min']>2.5 and c['start']-c['min']>1: return 3
    if d>3: return 2
    if abs(d)<2.5 and c['range']<4: return 1
    return 0
items=[]
for path in sys.argv[2:]:
    items.append(path)
from multiprocessing import Pool
with Pool(8) as pool:
    cs=pool.map(contour,items)
res=list(zip(items,cs))
json.dump([(p,c) for p,c in res],open(sys.argv[1]+'_f0.json','w'))
