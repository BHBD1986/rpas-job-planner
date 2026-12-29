# PA 300 RPAS Job Planner — Student Quick-Start

**Open in Chrome or Edge:** https://bhbd1986.github.io/rpas-job-planner/

> **Zero install. No login. No admin rights.** Everything runs in your browser. Use a desktop or laptop computer (not a phone) and prefer **Google Chrome** or **Microsoft Edge**.

---

## 1. Start Your Workspace (2 minutes)

1. Open the link above in **Chrome** or **Edge**.
2. On the **Dashboard**, enter your **Student Name**, **Student ID**, and **Farm Name** — these appear on your saved project and printed report.
3. Click one of the **Prairie Sample Fields** to start fast:
   - **Vermilion AB Crop** — crop quarter with Cu/B zones and a wild oat patch
   - **Lloydminster SK Pasture** — pasture with willow, invasive weeds, and thin hilltops
   - **Brandon MB Grain** — Manitoba grain field with a sandy ridge and weed patch
4. Or go to **Field Map & Data** and draw your own field (or search by DLS legal land description, e.g. `NE-32-50-06-W4`).

---

## 2. The Workflow

| Step | Tab | What to do |
| --- | --- | --- |
| 1 | **Field Map & Data** | Check the boundary, obstacles (sloughs, bush, powerlines), management zones, and staging pin. Optionally import yield CSV, GeoJSON, ISOXML, Shapefile, or a PNG/JPG overlay. |
| 2 | **Equipment & Ownership** | Pick your aircraft (DJI T25/T50/T100, AUAV, or custom), review ownership costs, or switch to **Custom RPAS Applicator** to enter custom rates. |
| 3 | **Planners (1–4)** | Run **Pasture Overseeding**, **Soil Micronutrients**, **Fall Granular Herbicide**, or **Pasture Herbicide**. Enter Blue Book rates where fields are blank. |
| 4 | **Export & Report** | Download the **DJI `.zip`** prescription bundle and print/save the **PDF report**. |

**Tip:** Planner 3 rate and Planner 4 rate + water volume start **blank** on purpose. Look them up in the Alberta Blue Book (or your provincial crop protection guide) and type them in.

---

## 3. SAVE YOUR WORK BEFORE YOU LEAVE THE LAB PC

> ### ⚠ Auto-save only lives in this browser on this computer.
> If you move to another computer, clear your browser, or use a different lab PC, your work will **not** be there.

**Before you leave any lab PC:**

1. Click **Save .json** in the top bar.
2. Find the downloaded file in your **Downloads** folder (e.g. `PA300_YourFarm_2027-01-15.json`).
3. **Move or upload it to your OneDrive** (or D2L/Brightspace submission folder).

**To continue on another computer:**

1. Open the app in Chrome or Edge.
2. Click **Open .json** in the top bar and select your saved file.
3. Your fields, overlays, scenarios, and price overrides come back exactly as saved.

**Good habit:** Click **Save .json** again at the end of every work session and replace your OneDrive copy.

---

## 4. Exporting to DJI SmartFarm / RC Plus

1. Go to **Export & Report**, choose your field and scenario, then click to download the **DJI `.zip`** bundle. It contains:
   - `prescription/rx_map.shp` (+ `.shx`, `.dbf`, `.prj`) — WGS84 prescription polygons
   - `boundaries/field_and_obstacles.kml` — field boundary, obstacles, zones, and staging pin
   - `README_DJI_IMPORT.txt` — import instructions and rate column names
2. **Unzip** the download first.
3. **DJI SmartFarm Web:** upload the `prescription` folder and select `rx_map.shp` as the prescription map layer.
   **RC Plus controller:** copy the files onto a FAT32/exFAT USB drive and import from the controller.
4. When asked which rate column to use, choose:
   - **Spraying (Planner 4):** `WATER_LHA` (metric L/ha)
   - **Spreading / Seeding (Planners 1–3):** `RATE_KGHA` (metric kg/ha)
5. Import `field_and_obstacles.kml` to overlay boundaries and obstacles.
6. **Micronutrients:** `RATE_KGHA` is **actual granular product weight**, not elemental Cu or B (e.g. 1 lb Cu = 20 lb Cu 5% product).

> **Always verify** the field boundary, obstacle buffers, and rates in DJI SmartFarm before flying. Rates must follow the current Blue Book, product label, and Transport Canada RPAS rules (>25 kg MTOW requires SFOC/advanced authorization).

---

## 5. Lab Day Checklist

- [ ] Using **Chrome** or **Edge** on a laptop/desktop
- [ ] Student Name, Student ID, and Farm Name entered on the Dashboard
- [ ] Field loaded or drawn with boundary, zones, and obstacles checked
- [ ] Equipment aircraft selected and ownership vs. custom comparison reviewed
- [ ] At least one planner scenario completed with Blue Book rates
- [ ] **Save .json** downloaded and copied to **OneDrive** before leaving
- [ ] Optional: DJI `.zip` exported and PDF report printed/saved

**App crashed?** Don't close the tab. Click **Download Backup .json** first, save it to OneDrive, then click **Reset Local Storage** and reopen your backup.
