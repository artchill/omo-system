"""Request Argo CD sync and wait for this chart revision to become healthy."""
import json
import os
import time
from urllib.request import Request, urlopen

url = "https://argocd.ranking.works/api/v1/applications/omo-system"
version = os.environ["CI_COMMIT_TAG"][1:]
headers = {
    "Authorization": "Bearer " + os.environ["ARGOCD_SYNC_TOKEN"],
    "Content-Type": "application/json",
    "User-Agent": "omo-release/1.0",
}


def request(path="", body=None):
    payload = None if body is None else json.dumps(body).encode()
    with urlopen(Request(url + path, data=payload, headers=headers), timeout=90) as response:
        return json.load(response)


for _ in range(24):
    current = request("?refresh=hard")["status"]["sync"].get("revision", "")
    if current == version:
        break
    if current and current.replace(".", "").isdigit() and tuple(map(int, current.split("."))) > tuple(map(int, version.split("."))):
        raise SystemExit(f"Newer chart {current} already published")
    time.sleep(5)
else:
    raise SystemExit(f"Argo did not resolve chart {version}")

request("/sync", {"revision": version})
for _ in range(90):
    status = request()["status"]
    op = status.get("operationState", {})
    if op.get("syncResult", {}).get("revision") == version:
        if op.get("phase") in ("Failed", "Error"):
            raise SystemExit(op.get("message", "Sync failed"))
        if (op.get("phase") == "Succeeded" and status["sync"].get("status") == "Synced"
                and status["sync"].get("revision") == version and status["health"]["status"] == "Healthy"):
            print(f"OMO {version} is Synced and Healthy")
            break
    time.sleep(5)
else:
    raise SystemExit("Timed out waiting for this deployment")
