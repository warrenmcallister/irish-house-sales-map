# Irish house sales map

A map of residential property sales in Ireland since 2010, from the [Residential Property Price Register](https://www.propertypriceregister.ie/), over OpenStreetMap. It rebuilds itself every Thursday morning, after the register's usual Wednesday update.

## Set up

1. Push this folder to the `main` branch of a GitHub repository (public, unless you have a paid plan).
2. In **Settings > Pages**, set **Source** to **GitHub Actions**.
3. In **Actions**, open **Refresh and publish the map** and press **Run workflow**.

The first run, started by the push, may fail if Pages was not switched on yet. Step 3 fixes that.

## Run it on your own computer

    pip install -r build/requirements.txt
    python3 build/refresh.py
    python3 -m http.server 8000 -d _site

Then open http://localhost:8000. Needs Python 3.12 or later. If the download fails, get `PPR-ALL.zip` from the register's website and run `python3 build/refresh.py PPR-ALL.zip`.

## What is where

| Path | What it is |
| --- | --- |
| `site/` | The page. `{{NAMES}}` in braces are filled in by the build |
| `build/refresh.py` | Downloads the register, places each sale, writes `_site/` |
| `build/places.json.xz` | Streets, townlands, estates and addresses used to place sales (OpenStreetMap, 28 December 2026) |
| `.github/workflows/refresh.yml` | The weekly schedule. Change the `cron` line to change the day |
| `last-refresh.json` | Date and size of the last refresh, and the CSO price index it used, kept in case the CSO site is down |

The sales data is not stored in the repository. If a download fails, or the file looks wrong, the run stops and the live site stays as it was.

## Accuracy

The register has no coordinates, so positions are matched from addresses and Eircodes and some are wrong. See "About this data" on the page.

## Sale history and today's prices

Sales are linked as one home when they share an Eircode or an address. Homes whose address was written differently are missed. "Today's prices" scales each sale by the CSO Residential Property Price Index (table HPM09) for its region, so it is an estimate. If the index cannot be loaded and no copy is saved, the map is published without that switch.

## Sources

- Sales: Residential Property Price Register, Property Services Regulatory Authority
- Map, streets, addresses and place names: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. `build/places.json.xz` is derived from OpenStreetMap and is available under the same licence
- Price index: [Central Statistics Office](https://data.cso.ie/table/HPM09)
- Some place names: [GeoNames](https://www.geonames.org/), CC BY 4.0
- County boundaries: Tailte Éireann, CC BY 4.0
