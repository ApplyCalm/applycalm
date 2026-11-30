import json,sys
r=json.load(open(sys.argv[1]))
print("markers:", r["fileEvidence"]["markers"], "| leaks:", r["leaks"])
for a in r.get("auxResults",[]):
    kinds={}
    for q in a["modelRequests"]:
        k=q["kind"]+("[tools:"+",".join(q["tools"])+"]" if q["tools"] else "")
        kinds[k]=kinds.get(k,0)+1
    print(f'  {a["prompt"]!r:40} -> {a["outcome"][:60]:20} requests={kinds} p2markers={a["markersNow"]}')
    for q in a["modelRequests"][:3]: print("        sys:", q["system"].replace("\n"," ")[:90])
