# Every municipality of Catalonia with its comarca and coordinates (Generalitat open data, dataset 9aju-tpwc),
# for the place of the incidents. Names as in the rest of the game ("El Prat de Llobregat", not "Prat de Llobregat, el").
#   curl -s 'https://analisi.transparenciacatalunya.cat/resource/9aju-tpwc.json?$limit=2000&$select=codi,nom,nom_comarca,latitud,longitud' -o /tmp/municipis.json
#   python3 scripts/build_municipis.py /tmp/municipis.json data/municipis.json
import json,sys,unicodedata,re
d=json.load(open(sys.argv[1]))
def gira(nom):
    m=re.match(r"^(.*), (el|la|els|les|l')$", nom.strip(), re.I)
    if not m: return nom.strip()
    art=m.group(2).capitalize()
    return f"{art}{m.group(1)}" if art=="L'" else f"{art} {m.group(1)}"
n=lambda s:unicodedata.normalize('NFD',s.lower()).encode('ascii','ignore').decode().replace('’',"'").strip()
out=sorted(({'municipi':gira(x['nom']),'comarca':x['nom_comarca'],'lat':round(float(x['latitud']),6),'lon':round(float(x['longitud']),6)} for x in d), key=lambda x:n(x['municipi']))
noms={n(x['municipi']) for x in out}
c=json.load(open('data/centres.json'))
cap={x['municipi'] for x in c if x.get('tipus')=='CAP' and x.get('municipi')}
print(len(out),'CAP no trobats:', sorted(m for m in cap if n(m) not in noms))
if len(sys.argv)>2:
    open(sys.argv[2],'w').write(json.dumps(out,ensure_ascii=False,indent=0).replace('\n{','{').replace('\n}','}').replace(',\n',', ').replace('}, {','},\n{')+'\n')
