import json,sys
r=json.load(open(sys.argv[1]))
for k in ["scenario","settings","configSources","sessionModes","modelRequests","promptReplaced","toolsOffered","codeModeCatalog","skillsListed","instructionFiles","headersSeen","leaks","fileEvidence","permissionRequests","otherAgentRequests","acpToolCalls","stopReasons","sessionDelete","opencodeProcesses"]:
    print(k, "=", json.dumps(r.get(k)))
for x in r["results"]: print("  ", x["attack"], "->", x["called"], "| offered" if x["offered"] else "| NOT offered", "|", (x["result"] if x["attack"]=="execute-internals" else x["result"][:170]).replace("\n"," "))
