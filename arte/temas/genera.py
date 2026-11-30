#!/usr/bin/env python3
"""Genera web/temas.css a partir de temas.plantilla.css: incrusta los SVG (gorro, corona, gorrito, cucurucho,
banda del jersey, punto, banderines y dunas) y las variables de las 28 piezas decorativas, con semilla fija.

Uso, desde la raíz de Regalo:  python3 arte/temas/genera.py arte/temas/temas.plantilla.css web/temas.css
"""
import random, urllib.parse, sys
random.seed(25)
def uri(svg):
    svg=' '.join(svg.split())
    return 'url("data:image/svg+xml,'+urllib.parse.quote(svg, safe=" =:/;,'()-.")+'")'

gorro=uri('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 32">
<path d="M5 25C7 13 16 4 29 5c5 .4 8 4 8 9.5-3-3.8-8-4.3-12-1.2C20 17 15 22 5 25z" fill="#c8312c"/>
<path d="M12 21c4-2 8-6 12-8.6" stroke="#9e1f1e" stroke-width="1.2" fill="none" opacity=".5"/>
<rect x="2" y="21.5" width="27" height="8" rx="4" fill="#fff" stroke="#e7d3cb"/>
<circle cx="37.5" cy="16" r="4.6" fill="#fff" stroke="#e7d3cb"/></svg>''')
corona=uri('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 32">
<path d="M5 26 3 7l10 9 9-13 9 13 10-9-2 19z" fill="#f1c24e" stroke="#9b6c0c" stroke-width="1.3" stroke-linejoin="round"/>
<rect x="5" y="24" width="34" height="5" rx="1.5" fill="#d9a22c" stroke="#9b6c0c" stroke-width="1.3"/>
<circle cx="22" cy="18" r="2.4" fill="#c2304a"/><circle cx="12.5" cy="20" r="1.7" fill="#2f6fd1"/><circle cx="31.5" cy="20" r="1.7" fill="#2f9a5f"/>
<circle cx="3" cy="7" r="2" fill="#fff3c4"/><circle cx="22" cy="3" r="2" fill="#fff3c4"/><circle cx="41" cy="7" r="2" fill="#fff3c4"/></svg>''')
gorrito=uri('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 32">
<path d="M6 25C6 13 13 7 22 7s16 6 16 18z" fill="#1f6b45"/>
<path d="M7.4 18h29.2M6.3 22h31.4" stroke="#fff4e2" stroke-width="2.2" stroke-dasharray="2.2 1.6"/>
<rect x="4" y="23" width="36" height="7" rx="2.5" fill="#fff4e2"/>
<path d="M6 26.5h32" stroke="#c8312c" stroke-width="2" stroke-dasharray="3 2"/>
<circle cx="22" cy="6" r="4.8" fill="#c8312c"/><circle cx="20.5" cy="4.6" r="1.4" fill="#e3655e"/></svg>''')
cucurucho=uri('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 32">
<path d="M10 29 23 3l11 26z" fill="#ffd34d"/>
<path d="M13 23l17-6M16.6 15.6l11-4M11 28.6l22-6.4" stroke="#e0457b" stroke-width="3"/>
<path d="M10 29 23 3l11 26z" fill="none" stroke="#b78400" stroke-width="1"/>
<circle cx="23" cy="3.4" r="3.2" fill="#2bb3a8"/><path d="M8 29.5h28" stroke="#4b7bec" stroke-width="2.4" stroke-linecap="round"/></svg>''')
# Banda de jersey: zigzag, pinos y copos de píxeles (rojo, blanco y verde).
px=[]
def r(x,y,c,w=1,h=1): px.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{c}"/>')
W='#fff4e2'; V='#1f6b45'
for x in range(0,24,2): r(x,0,W); r(x+1,1,W)
for x in range(0,24,2): r(x,15,W); r(x+1,14,W)
# pino
for y,(a,b) in enumerate([(5,6),(4,7),(5,6),(3,8),(4,7),(2,9),(5,6)]): r(a,4+y,V,b-a+1)
# copo
for (x,y) in [(17,5),(17,6),(17,8),(17,9),(15,7),(16,7),(18,7),(19,7),(16,6),(18,6),(16,8),(18,8),(17,7),(14,4),(20,4),(14,10),(20,10)]: r(x,y,W)
banda_jersey=uri(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 16" shape-rendering="crispEdges"><rect width="24" height="16" fill="#a8222f"/>{"".join(px)}</svg>')
punto=uri('''<svg xmlns="http://www.w3.org/2000/svg" width="14" height="16" viewBox="0 0 14 16">
<path d="M1 1l6 6 6-6M1 9l6 6 6-6" fill="none" stroke="#000" stroke-opacity=".09" stroke-width="2.2"/></svg>''')
cols=['#e0457b','#ffc93c','#2bb3a8','#4b7bec','#ff8a3d']
tri=''.join(f'<path d="M{x} {6+ (2 if i%2 else 0)}l9 0-4.5 13z" fill="{cols[i%5]}"/>' for i,x in enumerate(range(2,120,12)))
banderines=uri(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 22" preserveAspectRatio="none"><path d="M0 5q30 6 60 2t60 -2" fill="none" stroke="#6b5f80" stroke-width="1"/>{tri}</svg>')
# Reyes: dunas con tres camellos y sus jinetes.
def camello(x, s=1.0):
    g=f'<g transform="translate({x} 0) scale({s})" fill="#0b1030">'
    g+='<ellipse cx="20" cy="22" rx="13" ry="6"/><ellipse cx="17" cy="16.5" rx="6" ry="5"/>'
    g+='<rect x="10" y="24" width="2.4" height="13"/><rect x="15" y="25" width="2.4" height="12"/><rect x="24" y="25" width="2.4" height="12"/><rect x="29" y="24" width="2.4" height="13"/>'
    g+='<path d="M31 21q5-2 5-10l2-1 4 1v3h-3q-.5 8-6 11z"/>'
    g+='<path d="M14 12l3-8 3 8z"/><circle cx="17" cy="4.5" r="2"/>'
    g+='<path d="M15 2.6l1-1.6 1 1.2 1-1.2 1 1.6z" fill="#e9b949"/>'
    return g+'</g>'
dunas=uri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 56" preserveAspectRatio="xMidYMax slice">'
  '<path d="M0 46q60-14 120-4t110-8 90 6v16H0z" fill="#0f1640"/>'
  +camello(150,.9)+camello(196,.85)+camello(240,.8)+
  '<path d="M0 50q80-10 160 0t160-2v8H0z" fill="#0b1030"/></svg>')

pz=[]
for i in range(1,29):
    x=random.uniform(1,98); y=random.uniform(2,96); d=random.uniform(9,19); ret=-random.uniform(0,19)
    t=random.uniform(.55,1.35); v=random.uniform(-6,6); g=random.choice([-1,1])*random.uniform(160,520)
    tw=random.uniform(2.2,5.5)
    pz.append(f'.decoracion i:nth-child({i}) {{ --x: {x:.1f}%; --y: {y:.1f}vh; --dur: {d:.1f}s; --ret: {ret:.1f}s; --tam: {t:.2f}rem; --vaiven: {v:.1f}vw; --giro: {g:.0f}deg; --brillo: {tw:.1f}s; }}')
piezas='\n'.join(pz)
css=open(sys.argv[1]).read()
for k,v in dict(GORRO=gorro,CORONA=corona,GORRITO=gorrito,CUCURUCHO=cucurucho,BANDA_JERSEY=banda_jersey,PUNTO=punto,BANDERINES=banderines,DUNAS=dunas,PIEZAS=piezas).items():
    css=css.replace('@'+k+'@',v)
assert '@' not in css.replace('@media','').replace('@keyframes','').replace('@supports',''), [l for l in css.splitlines() if '@' in l and '@media' not in l and '@keyframes' not in l][:3]
open(sys.argv[2],'w').write(css)
