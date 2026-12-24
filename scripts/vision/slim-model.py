# Keep only the image half of a CLIP onnx file (raw protobuf, no onnx package needed)
import sys
def rv(b,i):
    r=s=0
    while True:
        c=b[i]; i+=1; r|=(c&127)<<s; s+=7
        if c<128: return r,i
def wv(n):
    o=bytearray()
    while n>127: o.append(n&127|128); n>>=7
    o.append(n); return bytes(o)
def fields(b):
    i=0
    while i<len(b):
        st=i; k,i=rv(b,i); w=k&7
        if w==0: v,i=rv(b,i)
        elif w==2: n,i=rv(b,i); v=b[i:i+n]; i+=n
        elif w==5: v=b[i:i+4]; i+=4
        elif w==1: v=b[i:i+8]; i+=8
        yield k>>3,v,b[st:i]
def strs(b,f): return [bytes(v).decode() for n,v,_ in fields(b) if n==f]
def ld(f,p): return wv(f<<3|2)+wv(len(p))+p
src=memoryview(open(sys.argv[1],'rb').read()); head=b''; g=None
for n,v,raw in fields(src):
    if n==7: g=v
    else: head+=bytes(raw)
F=list(fields(g))
nodes=[(strs(v,1),strs(v,2),raw) for n,v,raw in F if n==1]
prod={o:i for i,(a,os,_) in enumerate(nodes) for o in os}
need=set(); seen=set(); st=['image_embeds']
while st:
    t=st.pop()
    if t in seen: continue
    seen.add(t)
    if t in prod and prod[t] not in need:
        need.add(prod[t]); st+=nodes[prod[t]][0]
out=b''; i=-1; ins=[]
for n,v,raw in F:
    if n==1:
        i+=1
        if i in need: out+=bytes(raw)
    elif n==5:
        if strs(v,8)[0] in seen: out+=bytes(raw)
    elif n==11:
        nm=strs(v,1)[0]
        if nm in seen: out+=bytes(raw); ins.append(nm)
    elif n==12:
        if strs(v,1)[0]=='image_embeds': out+=bytes(raw)
    elif n==13: pass
    else: out+=bytes(raw)
open(sys.argv[2],'wb').write(head+ld(7,out))
print('inputs',ins,'nodes',len(need),'of',len(nodes))
