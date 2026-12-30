"""Download the Residential Property Price Register, place every sale on the map, and write the site to _site/.

    pip install -r build/requirements.txt
    python build/refresh.py                 # download the current register
    python build/refresh.py PPR-ALL.zip     # or use a file you already have

Positions come from build/places.json.xz, made from OpenStreetMap (ODbL) and GeoNames (CC BY 4.0).
"""
import re,math,json,lzma,collections,unicodedata,html,sys,io,time,zipfile,shutil,datetime,urllib.request
from pathlib import Path
import pandas as pd,numpy as np

ROOT=Path(__file__).resolve().parent.parent;OUT=ROOT/'_site'
URL='https://www.propertypriceregister.ie/website/npsra/ppr/npsra-ppr.nsf/Downloads/PPR-ALL.zip/$FILE/PPR-ALL.zip'

# ---------- name matching
AB={'RD':'ROAD','AVE':'AVENUE','AV':'AVENUE','PK':'PARK','PRK':'PARK','CT':'COURT','CRT':'COURT','DR':'DRIVE','DRV':'DRIVE','GDNS':'GARDENS','GDN':'GARDENS','CL':'CLOSE','TCE':'TERRACE','TERR':'TERRACE','TER':'TERRACE','CRES':'CRESCENT','CRESENT':'CRESCENT','LWR':'LOWER','UPR':'UPPER','SQ':'SQUARE','LN':'LANE','GRN':'GREEN','GR':'GROVE','GRV':'GROVE','HSE':'HOUSE','HTS':'HEIGHTS','MT':'MOUNT','PL':'PLACE','VW':'VIEW','LWN':'LAWN','STR':'STREET','NTH':'NORTH','STH':'SOUTH','DUBLINN':'DUBLIN'}
def norm(s):
    s=unicodedata.normalize('NFD',str(s)).encode('ascii','ignore').decode().upper().replace("'",'').replace('`','').replace('&',' AND ')
    t=re.sub(r'[^A-Z0-9 ]+',' ',s).split()
    o=[]
    for i,w in enumerate(t):
        if w in('ST','SAINT'): w='ST' if i<len(t)-1 and not (i>0 and t[i+1] in('UPPER','LOWER','UPR','LWR')) else 'STREET'
        o.append(AB.get(w,w))
    return ' '.join(o)
DIR={'UPPER','LOWER','NORTH','SOUTH','EAST','WEST'}
def canon(x):
    t=x.split()
    if len(t)>2 and t[0] in DIR: t=t[1:]+t[:1]
    return ' '.join(t)
_p=json.load(lzma.open(ROOT/'build/places.json.xz','rt',encoding='utf-8'))
G={c:{x:[tuple(e) for e in l] for x,l in g.items()} for c,g in _p['names'].items()}   # county -> name -> [(lat,lon,level,is_settlement,kind)]
EIR={k:tuple(v) for k,v in _p['eircodes'].items()}
HN={tuple(k.split('|',1)):[tuple(q) for q in v] for k,v in _p['houses'].items()};cn=sorted(G)
sq=lambda x:''.join(w[:-1] if len(w)>3 and w[-1]=='S' else w for w in x.split())
SQ={c:{} for c in G}
for c in G:
    for x,l in G[c].items():
        if l: SQ[c].setdefault(sq(x),x)
def km(a,b): return math.hypot((a[0]-b[0])*111.2,(a[1]-b[1])*111.2*math.cos(math.radians(a[0])))
COU={c.upper() for c in cn}
TY=set('ROAD STREET AVENUE PARK DRIVE LANE TERRACE SQUARE CRESCENT GROVE GREEN COURT CLOSE LAWN PLACE QUAY ROW HILL HEIGHTS MANOR GARDENS WAY WALK VIEW LAWNS WOOD WOODS DOWNS RISE VILLAGE HALL ESTATE AVENUES MEWS MEADOWS VALE CRES GATE'.split())
PRE=TY|{'HOUSE','COTTAGE','LODGE','APARTMENTS','APARTMENT','BUNGALOW'}
UNIT=re.compile(r'\d+[A-Z]?|[A-Z]|NO|NUMBER|APT|APTS|APARTMENT|APARTMENTS|UNIT|BLOCK|SITE|FLAT|HOUSE|PLOT|FLOOR|AND|TO')
def parse(addr,c):
    g=G[c];out=[];post=None;hn=None;cty=False;np_=0
    parts=[p for p in (norm(p) for p in re.split('[,;]',addr)) if p]
    # "12, MAIN STREET" -> keep the number
    for i,p in enumerate(parts):
        m=re.search(r'\bDUBLIN (\d{1,2})(W?)\b',p)
        if m: post='D6W' if m[1]=='6' and m[2] else 'D%02d'%int(m[1]); p=p[:m.start()].strip()
        if not p or re.fullmatch(r'(CO|COUNTY) \w+|IRELAND',p): continue
        p=re.sub(r' DN\d+ PART OF.*','',p); p=re.sub(r' (CO|COUNTY) ('+c.upper()+')?$','',p)
        q=re.sub(r' (TOWN|VILLAGE|CITY)$','',p); p=q if q in g and p not in g else p
        if p==c.upper() and i==len(parts)-1 and i>0:
            cty=p in g; continue
        t=p.split();num=None
        while len(t)>1 and UNIT.fullmatch(t[0]):
            if re.fullmatch(r'\d+[A-Z]?',t[0]): num=t[0]
            t=t[1:]
        if len(t)==1 and re.fullmatch(r'\d+[A-Z]?',t[0]): hn=t[0]; continue
        num=num or (hn if hn and not out else None); hn=None
        w=canon(' '.join(t))
        def look(v,loose=True):
            for u in(v,v[4:] if v.startswith('THE ') else 'THE '+v):
                if g.get(u): return u
            if loose and len(v)>5: return SQ[c].get(sq(v))
        u=look(w)
        if u: out.append((g[u],i,u,num,1)); continue
        L=len(t);done=False
        for s in range(1,L):                               # "<street> <town>" run together
            v=' '.join(t[s:]);es=[e for e in g.get(v,()) if e[3]]
            if es and v not in COU|{'HOUSE','COTTAGE'}|TY:
                out.append((es,i+.5,v,None,1)); h=look(canon(' '.join(t[:s])))
                if h: out.append((g[h],i,h,num,1))
                done=True;break
        if done: continue
        if L>=2 and t[-1] in TY|DIR|{'NORTH','SOUTH'}:     # "<estate> DRIVE": use the estate
            v=' '.join(t[:-1]);es=[e for e in g.get(v,()) if e[4] in'etp' and not(e[4]=='t' and L==2 and t[-1] in('ROAD','STREET'))]
            if es and not(L==2 and t[-1] in('ROAD','STREET','LANE','QUAY')): out.append((es,i,v,None,0)); continue
        for s in range(1,L-1):                             # "<house name> COTTAGE MAIN STREET"
            if t[s-1] in PRE or t[s-1][0].isdigit():
                v=look(canon(' '.join(t[s:])),False)
                if v: n=t[s-1] if t[s-1][0].isdigit() else num; out.append((g[v],i,v,n,1));break
    if cty and not post and not any(e[3] for o in out for e in o[0]) and c!='Dublin': out.append((g[c.upper()],98,c.upper(),None,1))
    out.sort(key=lambda o:o[1]); return out,post
def groups(q,gap):
    n=len(q)
    if n<2: return 1
    return 1 if max(km(q[0],e) for e in q)<=gap else 2
def locate(addr,c,key,KC,eir=None,exact=True):
    if exact and eir and eir in EIR: return (*EIR[eir],0,'Exact Eircode')
    if c not in G: return None
    cs,post=parse(addr,c); key=key or post
    an=KC.get(key) if key else None; D=c=='Dublin'
    R=an[2] if an else 1e9; R2=max(R,9 if key and key[0]=='D' else 62)
    base=None;bi=None
    for es,i,v,num,w in reversed(cs):
        q=[e for e in es if e[3] and (an is None or km(e,an)<=(R if i==98 else R2))]
        if not q: continue
        if an: q.sort(key=lambda e:(-(e[2]==3),km(e,an)))
        elif groups(q,6)>1:
            q=[e for e in q if e[2]==3]
            if len(q)!=1: continue
        base=q[0];bi=i;bv=v;break
    if base:                                            # "<village>, <post town>": prefer the village
        for es,i,v,num,w in reversed(cs):
            if i>=bi or i<1 or not w: continue
            q=[e for e in es if e[3] and e[4]=='p' and 9<km(e,base)<=(0 if D else 38)]
            if q and not any(km(e,base)<=9 for e in es) and (an is None or km(q[0],an)<=R2) and groups(q,6)==1: base=q[0];bi=i;bv=v;break
    ref=base or an; best=(base,bv) if base else None; hit=None
    for es,i,v,num,w in reversed(cs):
        if base is not None and i>=bi: continue
        if i==0 and num is None and best and best[0][2]==1 and not any(e[4] in's' for e in es): continue   # house name
        if ref is None:
            if groups(es,1.5)==1: cand=es[0]
            else: continue
        else:
            fine=ref is not an and ref[2]==1
            lim0=(5 if D else 9) if base else R
            lim=2.5 if fine else (4 if D else 6) if ref is not an and ref[2]==2 else lim0
            lim=min(lim,lim0) if ref is not an else lim
            q=sorted((km(e,ref),e) for e in es if km(e,ref)<=lim)
            if not q:
                top=base or an or ref; q=sorted((km(e,top),e) for e in es if km(e,top)<=lim0)
                if not q or groups([e for _,e in q],1.5)>1: continue
            es1=[e for _,e in q]; cand=es1[0]
            if es1[0][4]=='s' and es1[0][2]==1:
                near=[e for e in es1 if km(e,es1[0])<=1.6]
                far=[d for d,e in q if e not in near]
                if near and not fine and len(near)>1: cand=near[len(near)//2] if q[0][0]>1 else near[0]
            else: far=[d for d,e in q if km(e,cand)>1.2]
            if far and not fine and not(far[0]>2.2*max(q[0][0],.5)): continue          # two equally likely places
        if best is None or cand[2]<=best[0][2]: best=(cand,v)
        if cand[4]=='s' or cand[2]==1:
            if num and exact:
                h=[x for x in HN.get((num,canon(v)),())if km(x,cand)<1.8]
                if h: hit=min(h,key=lambda x:km(x,cand))
                else: hit=None
        ref=cand
    if hit and best[0][2]==1: return hit[0],hit[1],0,best[1]
    if best: return best[0][0],best[0][1],best[0][2],best[1]
    if an: return an[0],an[1],4,key
    return None
def keys(d):
    s=d[d.key.notna()].drop_duplicates(['addr','county']);acc=collections.defaultdict(list)
    for k,v in EIR.items(): acc[k[:3]]+=[v]*3
    for a,c,k in zip(s.addr,s.county,s.key):
        r=locate(a,c,None,{})
        if r and r[2]<3: acc[k].append(r[:2])
    KC={}
    for k,l in acc.items():
        if len(l)<15: continue
        A=np.array(l);m=np.median(A,0);t=np.array([km(m,x) for x in A]);u=k[0]=='D'
        KC[k]=(m[0],m[1],float(np.clip(np.percentile(t,90)*1.3,2.5 if u else 6,6 if u else 34)),len(l))
    return KC

# ---------- register
def fetch():
    if len(sys.argv)>1: return Path(sys.argv[1]).read_bytes()
    for n in range(4):
        try:
            rq=urllib.request.Request(URL,headers={'User-Agent':'irish-house-sales-map refresh (weekly)'})
            b=urllib.request.urlopen(rq,timeout=180).read()
            if b[:2]!=b'PK': raise OSError('the register did not return a zip file')
            return b
        except OSError as e:
            print('Download failed:',e)
            if n==3: raise SystemExit('Could not download the register. The live site is unchanged.')
            time.sleep(30*(n+1))
def load(b):
    z=zipfile.ZipFile(io.BytesIO(b));info=next(i for i in z.infolist() if i.filename.lower().endswith('.csv'))
    global UPDATED;UPDATED=datetime.datetime(*info.date_time)      # when the register made the file, Irish time; same as "last updated" on its site
    d=pd.read_csv(z.open(info),encoding='cp1252',dtype=str)
    if len(d.columns)!=9 or not d.columns[0].startswith('Date of Sale') or d.columns[3]!='Eircode': raise SystemExit(f'The register file has changed layout: {list(d.columns)}')
    d.columns=['date','addr','county','eir','price','nfmp','vat','desc','size']
    d['addr']=d.addr.fillna('').map(html.unescape);d['ec']=d.eir.str.upper().str.replace(' ','')
    d['key']=d.ec.str.extract(r'^([AC-FHKNPRTV-Y]\d[0-9W])[0-9AC-FHKNPRTV-Y]{4}$')[0]
    d.loc[d.key.isin(['A12','A00']),'key']=None;return d
def place(d):
    KC=keys(d)
    sh=d[d.key.notna()].groupby(['key','county']).size();sh=sh/sh.groupby('key').transform('sum');dom=sh.groupby('key').idxmax().map(lambda t:t[1]).to_dict();shd=sh.to_dict()
    memo={};res=[];cc=[]
    for a,c,k,e in zip(d.addr,d.county,d.key.where(d.key.notna(),None),d.ec):
        if isinstance(k,str) and shd[(k,c)]<.01: c=dom[k]      # county typed wrongly: trust the Eircode
        elif not isinstance(k,str): k=e=None
        q=(a,c,k,e);cc.append(c)
        if q not in memo: memo[q]=locate(a,c,k,KC,e)
        res.append(memo[q])
    d['cc']=cc;d['lev']=[r[2] if r else 9 for r in res]
    d['la']=[r[0] if r else np.nan for r in res];d['lo']=[r[1] if r else np.nan for r in res];d['nm']=[r[3] if r else '' for r in res]
def tc(a):
    a=re.sub(r'\s+',' ',a).strip()
    if sum(c.islower() for c in a)>sum(c.isupper() for c in a)*.6: return a
    w=re.sub(r"[^\W\d_]+(?:'[^\W\d_]+)?",lambda m:m[0].capitalize(),a.lower())
    w=re.sub(r"\b([OD])'(\w)",lambda m:m[1].upper()+"'"+m[2].upper(),w); w=re.sub(r"\bMc(\w)",lambda m:'Mc'+m[1].upper(),w)
    w=re.sub(r'\b(\d+)([a-z])\b',lambda m:m[1]+m[2].upper(),w)
    return re.sub(r'(?<=[a-z] )(And|Of|The|At|On|Na|In)(?= )',lambda m:m[0].lower(),w)

# ---------- sale history: which sales are of the same home
def homes(d):
    """Give each home sold more than once an id (column 'home', -1 if none) and return its sales."""
    dt=pd.to_datetime(d.date,format='%d/%m/%Y')
    def aid(a,c):
        n=norm(re.sub(r'(?i)\bco(unty|\.)?\s+'+c+r'\b',' ',a))
        n=re.sub(r'( (DUBLIN|IRELAND|'+c.upper()+r')( \d{1,2}W?)?)+$','',n)
        return c+'|'+n if a.count(',') and re.search(r'\d',n) and len(n.split())>3 else None
    ids=[aid(a,c) for a,c in zip(d.addr,d.cc)];eir=d.ec.where(d.key.notna(),None)
    # an address seen with two different Eircodes is not one home, so there only the Eircode counts
    seen=collections.defaultdict(set)
    for i,e in zip(ids,eir):
        if i and isinstance(e,str): seen[i].add(e)
    grp=[]
    for i,e in zip(ids,eir):
        codes=seen.get(i,()) if i else ()
        grp.append(e if isinstance(e,str) else next(iter(codes)) if len(codes)==1 else i if not codes else None)
    g=pd.DataFrame({'g':grp,'t':dt,'p':d.p,'f':d.f}).dropna(subset=['g']);g=g[g.groupby('g').g.transform('size')>1].sort_values(['g','t'],kind='stable')
    out=[];home=pd.Series(-1,index=d.index)
    for _,q in g.groupby('g',sort=False):
        rows=[];ix=[];same=False
        for k,t,p,f in zip(q.index,q.t,q.p,q.f):
            if rows and (t-rows[-1][0]).days<=90:
                if p==rows[-1][1]: ix.append(k);continue    # the same sale filed twice
                if p<.2*rows[-1][1]: continue               # a side payment, such as contents or a parking space
                if rows[-1][1]<.2*p: rows[-1]=(t,p,f);ix[-1]=k;continue
                same=True;break                             # several units, or a correction: too unclear to use
            rows.append((t,p,f));ix.append(k)
        if same or not 2<=len(rows)<=8: continue
        home[ix]=len(out);out.append(' '.join(f'{t:%Y%m%d}:{p}:{f}' for t,p,f in rows))
    d['home']=home;return out
# ---------- CSO Residential Property Price Index (table HPM09), for "today's prices"
CSO='https://ws.cso.ie/public/api.restful/PxStat.Data.Cube_API.ReadDataset/HPM09/JSON-stat/2.0/en'
REGION={'Dublin - all residential properties':['Dublin'],'Border - houses':['Cavan','Donegal','Leitrim','Monaghan','Sligo'],'Midland - houses':['Laois','Longford','Offaly','Westmeath'],
 'West - houses':['Galway','Mayo','Roscommon'],'Mid-East - houses':['Kildare','Louth','Meath','Wicklow'],'Mid-West - houses':['Clare','Limerick','Tipperary'],
 'South-East - houses':['Carlow','Kilkenny','Waterford','Wexford'],'South-West - houses':['Cork','Kerry']}
def parse_index(j):
    st,tm,ty=j['id'];n=j['size'];D=j['dimension']
    pos=lambda k:{c:i for i,c in enumerate(D[k]['category']['index'])} if isinstance(D[k]['category']['index'],list) else D[k]['category']['index']
    s=pos(st)[next(c for c,l in D[st]['category']['label'].items() if l=='Residential Property Price Index')]
    T=pos(tm);months=sorted(c for c in T if c>='201001');lab={l:c for c,l in D[ty]['category']['label'].items()};Y=pos(ty)
    ser={r:[j['value'][(s*n[1]+T[m])*n[2]+Y[lab[r]]] for m in months] for r in REGION}
    want=[f'{y}{m:02d}' for y in range(2010,2100) for m in range(1,13)][:len(months)]
    if months!=want or any(v is None or not 10<v<2000 for l in ser.values() for v in l): raise ValueError('unexpected months or values')
    return {'to':months[-1],'series':ser}
def price_index():
    try:
        rq=urllib.request.Request(CSO,headers={'User-Agent':'irish-house-sales-map refresh (weekly)'})
        return parse_index(json.load(urllib.request.urlopen(rq,timeout=60)))
    except Exception as e:
        print('CSO price index not refreshed:',repr(e))
        last=ROOT/'last-refresh.json'                      # use the copy saved by the last refresh, or do without
        return json.loads(last.read_text()).get('price_index') if last.exists() else None
def write(d):
    dt=pd.to_datetime(d.date,format='%d/%m/%Y');mx=dt.max();today=datetime.date.today()
    lost=(d.lev==9).mean()
    if len(d)<820000: raise SystemExit(f'Only {len(d):,} sales in the file, so it looks incomplete.')
    if lost>.05: raise SystemExit(f'{lost:.0%} of sales could not be placed, so something has changed.')
    if set(d.cc)-set(cn): raise SystemExit(f'Unknown county: {set(d.cc)-set(cn)}')
    shutil.rmtree(OUT,ignore_errors=True);shutil.copytree(ROOT/'site',OUT);D=OUT/'data'
    d['p']=d.price.str.replace('[^0-9.]','',regex=True).astype(float).round().astype(int);d['y']=dt.dt.year;d['doy']=dt.dt.dayofyear
    d['f']=d.desc.str.contains('New|Nua').astype(int)+d.nfmp.eq('Yes')*2+d.vat.eq('Yes')*4
    H=homes(d);(D/'homes.csv').write_text('sales\n'+'\n'.join(H)+'\n');X=price_index();names=json.load(open(D/'map.json',encoding='utf-8'))['countyNames']
    if X:
        R=list(REGION);(D/'price-index.json').write_text(json.dumps({'to':X['to'],'series':[X['series'][r] for r in R],'county':[next(i for i,r in enumerate(R) if c in REGION[r]) for c in names]},separators=(',',':')))
    ci={c:i for i,c in enumerate(names)}
    m=d.lev<9;key=d.la.round(5).astype(str)+'|'+d.lo.round(5).astype(str)+'|'+d.lev.astype(str)
    L=d[m].assign(k=key[m]).groupby('k').agg(la=('la','first'),lo=('lo','first'),lev=('lev','first'),nm=('nm','first'),n=('p','size')).sort_values('n',ascending=False,kind='stable').reset_index()
    ix={k:i for i,k in enumerate(L.k)};d['loc']=[ix[k] if q else -1 for k,q in zip(key,m)]
    with open(D/'places.csv','w',encoding='utf-8') as f:
        f.write('lat,lon,level,name\n')
        for r in L.itertuples(): f.write(f"{r.la:.5f},{r.lo:.5f},{r.lev},{'' if r.lev==0 else r.nm if r.lev==4 else r.nm.title()}\n")
    d['a']=d.addr.map(tc).str.replace('"','').str.replace('\n',' ');d['e']=d.ec.where(d.key.notna(),'').fillna('')
    for y,g in d.sort_values(['y','doy'],kind='stable').groupby('y'):
        with open(D/f'sales-{y}.csv','w',encoding='utf-8') as f:
            f.write('place,county,day,price,flags,eircode,home,address\n')
            f.writelines(f'{l},{ci[c]},{q},{p},{fl},{e},{h if h>=0 else ""},{a}\n' for l,c,q,p,fl,e,h,a in zip(g['loc'],g.cc,g.doy,g.p,g.f,g.e,g.home,g.a))
    t=lambda x:f'{x.day} {x:%B %Y}';pc=(d.lev.value_counts(normalize=True)*100).round().astype(int)
    V={'MONTH':f'{mx:%B %Y}','TOTAL':f'{len(d):,}','DATE':t(mx),'GOT':t(today),'REG':f'{t(UPDATED)}, {UPDATED:%H:%M}','LAST':mx.year,'FROM':mx.year if mx.month>3 else mx.year-1,'TESTN':923,'HOMES':f'{len(H):,}','INDEXTO':f"{datetime.date(int(X['to'][:4]),int(X['to'][4:]),1):%B %Y}" if X else 'not available','HASINDEX':'true' if X else 'false',**{f'L{i}':pc.get(i,0) for i in(0,1,2,3,4,9)}}
    for n in('index.html','app.js'):
        s=(OUT/n).read_text(encoding='utf-8')
        for k,v in V.items(): s=s.replace('{{'+k+'}}',str(v))
        if '{{' in s: raise SystemExit('Unfilled placeholder in '+n)
        (OUT/n).write_text(s,encoding='utf-8')
    (ROOT/'last-refresh.json').write_text(json.dumps({'refreshed':str(today),'register_updated':str(UPDATED),'sales':len(d),'latest_sale':str(mx.date()),'not_placed':int((d.lev==9).sum()),'price_index':X})+'\n')
    print(f'{len(d):,} sales to {t(mx)}; {lost:.1%} not placed; {len(H):,} homes sold more than once; price index to {V["INDEXTO"]}. Site written to {OUT}')
if __name__=='__main__':
    d=load(fetch());place(d);write(d)
