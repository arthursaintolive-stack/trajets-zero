import csv, gzip, io, json, urllib.request, zipfile, collections, time, traceback
B = "https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets"
def get(u, h={}):
    r = urllib.request.Request(u, headers={"User-Agent": "trajets-zero (+https://github.com/arthursaintolive-stack/trajets-zero)", **h})
    with urllib.request.urlopen(r, timeout=300) as x:
        return x.read(), dict(x.headers)
out = []
def p(*a): out.append(" ".join(str(x) for x in a))
def step(f):
    p("\n#####", f.__name__)
    try: f()
    except Exception: p(traceback.format_exc()[-600:])
def catalogue():
    ids = []
    for o in (0, 100, 200):
        d = json.loads(get(f"{B}?limit=100&offset={o}")[0])
        for x in d["results"]:
            m = x["metas"]["default"]; ids.append((x["dataset_id"], m.get("title"), str(m.get("modified"))[:10], m.get("records_count")))
    for i in ids:
        if any(k in (i[0] + str(i[1])).lower() for k in ("tarif", "prix", "max", "gtfs", "horaire", "gares", "correspond", "ouigo", "ter")): p(i)
def tarifs():
    for ds in ("tarifs-tgv-inoui-ouigo", "tarifs-ter-par-od", "tarifs-ter", "tarifs-intercites-prix-de-reference-2nde-et-1ere-classe"):
        try:
            d = json.loads(get(f"{B}/{ds}")[0]); m = d["metas"]["default"]
            p(ds, m.get("modified"), m.get("records_count"), [f["name"] + ":" + f["type"] for f in d["fields"]], m.get("license"))
            for r in json.loads(get(f"{B}/{ds}/records?limit=4")[0])["results"]: p("   ", json.dumps(r, ensure_ascii=False))
        except Exception as e: p(ds, repr(e))
def tgvmax():
    b, h = get(f"{B}/tgvmax/exports/csv?delimiter=%3B&limit=3"); p(b.decode("utf-8-sig"))
def gtfs():
    b, h = get("https://eu.ftp.opendatasoft.com/sncf/plandata/Export_OpenData_SNCF_GTFS_NewTripId.zip"); p(len(b), h.get("Last-Modified"))
    z = zipfile.ZipFile(io.BytesIO(b)); p([(i.filename, i.file_size) for i in z.infolist()])
    R = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), encoding="utf-8-sig", newline=""))
    for n in ("routes.txt", "trips.txt", "stops.txt", "stop_times.txt", "calendar_dates.txt", "agency.txt"):
        for i, r in enumerate(R(n)):
            if i < 3: p(n, r)
            else: break
    p(collections.Counter(r["stop_id"].split(":")[-1].split("-")[0] for r in R("stops.txt") if "StopPoint" in r["stop_id"]).most_common(30))
    d = sorted(r["date"] for r in R("calendar_dates.txt")); p("dates", d[0], d[-1], len(d))
    noms = [r["stop_name"] for r in R("stops.txt") if any(k in r["stop_name"] for k in ("Paris", "Lyon", "Lille", "Albertville", "Auray"))]; p(sorted(set(noms)))
    st = {r["stop_id"]: r["stop_name"] for r in R("stops.txt")}
    t = {r["trip_id"]: r for r in R("trips.txt")}
    ids = {k for k, v in t.items() if v.get("trip_headsign", "").strip() in ("7891", "8702", "883115", "18507")}
    c = 0
    for r in R("stop_times.txt"):
        if r["trip_id"] in ids and c < 60: c += 1; p(t[r["trip_id"]].get("trip_headsign"), r["trip_id"][:60], r["departure_time"], st[r["stop_id"]], r["stop_id"])
def nomade():
    b, h = get("https://api.trainnomade.fr/donnees/v1/tgvmax/index.json"); d = json.loads(b); p(json.dumps(d)[:1500])
    t = time.time(); b, h = get("https://api.trainnomade.fr/donnees/v1/tgvmax/2026-12-20.csv", {"Accept-Encoding": "gzip"}); p(len(b), {k: v for k, v in h.items() if k.lower() in ("content-encoding", "cache-control", "content-type", "x-ratelimit-limit")}, time.time() - t)
    s = gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b; p(s[:900].decode("utf-8-sig"))
for f in (catalogue, tarifs, tgvmax, gtfs, nomade): step(f)
open("resultat.txt", "w").write("\n".join(out))
