#!/usr/bin/env python3
"""Download Sketchfab models by uid into assets_src/<name>/.

  tools/sketchfab_get.py <uid>:<name> ...

The API token is read from the SKETCHFAB_TOKEN environment variable. It is never printed or stored here.
"""
import json, os, subprocess, sys, zipfile

def token():
    t = os.environ.get("SKETCHFAB_TOKEN")
    if not t:
        sys.exit("Set SKETCHFAB_TOKEN to your Sketchfab API token first.")
    return t

def curl(args):
    return subprocess.run(["curl", "-sL"] + args, capture_output=True).stdout

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets_src")
tok = token()
credits = []
for pair in sys.argv[1:]:
    uid, name = pair.split(":")
    out = os.path.join(root, name)
    info = json.loads(curl(["https://api.sketchfab.com/v3/models/" + uid]))
    credits.append("- %s by %s (%s), https://sketchfab.com/3d-models/%s" % (info["name"], info["user"]["displayName"], (info.get("license") or {}).get("label"), uid))
    if os.path.isdir(out) and os.listdir(out):
        print(name, "already here")
        continue
    os.makedirs(out, exist_ok=True)
    d = json.loads(curl(["-H", "Authorization: Token " + tok, "https://api.sketchfab.com/v3/models/%s/download" % uid]))
    if "glb" in d:
        subprocess.run(["curl", "-sL", "-o", os.path.join(out, name + ".glb"), d["glb"]["url"]], check=True)
        print(name, "glb", d["glb"].get("size"))
    elif "gltf" in d:
        z = os.path.join(out, "src.zip")
        subprocess.run(["curl", "-sL", "-o", z, d["gltf"]["url"]], check=True)
        zipfile.ZipFile(z).extractall(out)
        os.remove(z)
        print(name, "gltf", d["gltf"].get("size"))
    else:
        print(name, "FAILED", str(d)[:200])
print("\n".join(credits))
