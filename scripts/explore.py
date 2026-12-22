import csv, gzip, io, json, os, sys, time, urllib.request
sys.path.insert(0, "scripts"); from archive import ecrire
UA = {"User-Agent": "trajets-zero (+https://github.com/arthursaintolive-stack/trajets-zero)"}
def get(u, h={}):
    with urllib.request.urlopen(urllib.request.Request(u, headers={**UA, **h}), timeout=300) as x: return x.read()
B = "https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets"
os.makedirs("sortie/hist", exist_ok=True)
gz = lambda n, b: open("sortie/" + n, "wb").write(gzip.compress(b, 9))
gz("tgvmax.csv.gz", get(f"{B}/tgvmax/exports/csv?delimiter=%3B"))
gz("tarifs.csv.gz", get(f"{B}/tarifs-tgv-inoui-ouigo/exports/csv?delimiter=%3B"))
gz("tarifs-ic.csv.gz", get(f"{B}/tarifs-intercites/exports/csv?delimiter=%3B"))
gz("correspondances.json.gz", get(f"{B}/temps-correspondance-minimaux/records"))
open("sortie/gtfs.zip", "wb").write(get("https://eu.ftp.opendatasoft.com/sncf/plandata/Export_OpenData_SNCF_GTFS_NewTripId.zip"))
idx = json.loads(get("https://api.trainnomade.fr/donnees/v1/tgvmax/index.json"))
json.dump(idx, open("sortie/nomade-index.json", "w"))
for f in idx["fichiers"]:
    b = get(f["url"], {"Accept-Encoding": "gzip"}); b = gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b
    r = csv.DictReader(io.StringIO(b.decode("utf-8-sig")))
    ecrire(f"sortie/hist/{f['date']}.json.gz", f["date"], ((l["date"], l["train"], l["gare_depart_code"], l["gare_arrivee_code"], l["place_disponible"] == "oui") for l in r))
    time.sleep(1.5)
