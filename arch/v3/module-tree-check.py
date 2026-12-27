"""Read-only check of module-tree.json (R90, R91). Usage: python3 module-tree-check.py [path]. Exit 1 on any violation."""
import json,sys,os,re
path=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'module-tree.json')
t=json.load(open(path)); M={m["name"]:m for m in t["modules"]}; err=[]
def bad(*a): err.append(' '.join(map(str,a)))
def said(v): return isinstance(v,str) and any(c.isalpha() for c in v)
def acyclic(g,label):
    depth={}
    def d(n,st=()):
        if n in st: bad("cycle",label,*st,n); return 0
        if n not in depth: depth[n]=1+max([d(x,st+(n,)) for x in g.get(n,[])],default=0)
        return depth[n]
    return max([d(n) for n in g],default=0)
for k,what in(("name","module"),("dir","directory")):
    for v in dict.fromkeys(m[k] for m in t["modules"]):
        if sum(m[k]==v for m in t["modules"])>1: bad(what,"with more than one row",v)
PLACE={"contract":r"packages/contract","runtime":r"packages(/[a-z0-9-]+)+","compiler":r"compiler(/[a-z0-9-]+)+","conformance":r"conformance(/[a-z0-9-]+)*"}
for n,m in M.items():
    if not re.fullmatch(r"[a-z0-9]([a-z0-9-]*[a-z0-9])?",n): bad("form of module name",n)
    for u in m["units"]:
        if not re.fullmatch(r"[a-z0-9]([a-z0-9-]*[a-z0-9])?",u): bad("form of unit name",n,u)
    if not re.fullmatch(PLACE.get(m["division"],r"(?!)"),m["dir"]): bad("division of another directory",n,m["division"],m["dir"])
for n,m in M.items():
    for x in m["imports"]:
        if x not in M: bad("unknown import",n,x); continue
        dv,dx=m["division"],M[x]["division"]
        if dv=="contract": bad("contract imports a module",n,x)
        if dv=="runtime" and dx not in("runtime","contract"): bad("shipped imports compiler",n,x)
        if dv=="compiler" and dx not in("compiler","contract"): bad("compiler imports shipped",n,x)
        if x=="conformance": bad("conformance imported by",n)
        if x=="reference" and n!="conformance": bad("reference imported by",n)
        if x=="evidence" and n in("lower","emit","plan","spec"): bad("evidence imported by",n)
        if x=="spec" and n in("emit","targets","plan"): bad("spec imported by",n)
    if m["tier"]=="feature" and not said(m.get("why_independent")): bad("feature without why_independent",n)
    if m["tier"]=="shared" and not said(m.get("pattern")): bad("shared part without pattern",n)
    if m["visibility"] not in("public","library","internal"): bad("visibility",n)
    for pre,grp,side,root in(("adapter-","adapter","driven","packages/adapters/"),("host-","host","driving","packages/hosts/")):
        if n.startswith(pre) or m.get("group")==grp or (m["dir"]+"/").startswith(root):
            if not(n.startswith(pre) and m.get("group")==grp and m.get("side")==side and m["dir"]==root+n[len(pre):] and said(m.get("pattern"))): bad("group row",n)
            if grp=="adapter" and any(M.get(x,{}).get("group") for x in m["imports"]): bad("adapter imports host or adapter",n)
            if grp=="host" and any(M.get(x,{}).get("group")=="host" for x in m["imports"]): bad("host imports host",n)
    if n!="conformance" and any(M.get(x,{}).get("group")=="host" for x in m["imports"]): bad("host imported by",n)
for n,m in M.items():
    if "root" in m and m["root"] is not False: bad("root is not false",n)
    es=m.get("entries",[])
    if not isinstance(es,list) or not all(isinstance(e,str) and re.fullmatch(r"[a-z0-9]([a-z0-9-]*[a-z0-9])?(/[a-z0-9]([a-z0-9-]*[a-z0-9])?)*",e) for e in es): bad("form of entry names",n); continue
    if len(set(es))!=len(es): bad("duplicate entry",n)
    if set(es)&set(m["units"]): bad("entry with the name of a unit",n)
if M["reference"]["imports"]!=["spec","expr","contract"]: bad("reference imports")
chain=acyclic({n:m["imports"] for n,m in M.items()},"modules")
for mod,g in t["unitImports"].items():
    if set(g)!=set(M[mod]["units"]): bad("unit rows differ from units of",mod)
    for u,xs in g.items():
        for x in xs:
            if x not in g: bad("unknown sibling",mod,u,x)
    acyclic(g,"units of "+mod)
for u,bans in t["unitBans"].items():
    mod,unit=u.split('/')
    if unit not in M[mod]["units"]: bad("ban on unknown unit",u)
    for b in bans:
        if b not in M[mod]["imports"]: bad("ban names a module the parent cannot import",u,b)
for u in t["libraryUnits"]:
    mod,unit=u.split('/'); allowed=t["libraryUnitImports"].get(u)
    if allowed is None: bad("library unit without import list",u); continue
    for x in allowed:
        if x not in M[mod]["imports"]: bad("library unit import outside parent",u,x)
    if t["unitImports"][mod][unit]: bad("library unit imports a sibling",u)
KINDS="product_roots directory_guide role_spec entity_spec state_spec access_spec invariant_spec action_spec query_spec usecase_spec data_table notification_spec job_spec auth_spec config_spec external_spec surface_spec guarantee_spec screen_spec chrome_spec ux_principles_spec design_token_spec".split()
seen=[k for l in t["layers"] for k in l["kinds"]]
if sorted(seen)!=sorted(KINDS): bad("layers do not hold each of the 22 kinds exactly once")
LN=[l["name"] for l in t["layers"]]
for u,l in t["unitLayer"].items():
    mod,unit=u.split('/')
    if unit not in M[mod]["units"]: bad("layer on unknown unit",u)
    if l not in LN: bad("unknown layer",u,l)
for u,ls in t["joinUnits"].items():
    mod,unit=u.split('/')
    if unit not in M[mod]["units"] or u in t["unitLayer"] or len(ls)<2 or any(l not in LN for l in ls): bad("join unit row",u)
for mod in("spec","rules","lower"):
    for unit in M[mod]["units"]:
        u=mod+'/'+unit
        if u not in t["unitLayer"] and u not in t["joinUnits"] and u not in("spec/syntax","spec/model","rules/docs"): bad("unit without a layer or a join row",u)
for mod in("spec","rules"):
    for l in LN:
        if l=="product" and mod=="rules": continue
        if l not in M[mod]["units"]: bad("layer has no unit in",mod,l)
withUnits=sorted(n for n,m in M.items() if m["units"])
if withUnits!=sorted(t["unitImports"]): bad("unitImports keys differ from the modules that have units")
for u,l in t["unitLayer"].items():
    mod,unit=u.split('/')
    if mod in("spec","rules") and unit!=l: bad("unit named for one layer is filed under another",u,l)
edges=sum(len(m["imports"]) for m in M.values()); units=sum(len(m["units"]) or 1 for m in M.values())
print(len(M),"modules",edges,"edges","chain",chain,"units",units)
for e in err: print("VIOLATION",e)
sys.exit(1 if err else 0)
