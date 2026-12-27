# UltraCyclingStats

**Selbst gehostete, 100 % werbefreie Radsport-Zentrale (Straße & Cyclocross)** — Kalender, internationaler TV- & Stream-Guide, Ergebnisse, Etappenprofile, Startlisten, UCI-Weltranglisten, Fahrer- & Team-Profile, Live-Center und serverseitige Merkliste ohne Login.

> **English Quickstart:** Self-hosted, 100% ad-free & DNS-adblock safe cycling statistics, international TV guide, results, UCI rankings, and live hub for Road & Cyclocross — completely independent of ProCyclingStats. Jump to [English Quickstart](#english-quickstart).

---

## Warum UltraCyclingStats?

- **100 % werbefrei & DNS-Adblock-sicher:** Entwickelt für den Betrieb hinter **Pi-hole**, **AdGuard Home** oder strengen Tracking-Blockern. Keine Werbenetzwerke, keine Analytics-Tracker, keine externen Google-Fonts oder Third-Party-CDNs (Schriftarten sind lokal über `@fontsource-variable/*` eingebunden).
- **Komplett unabhängig von ProCyclingStats:** Alle Daten stammen aus offenen Radsport-Datenquellen (UCI Official/DataRide, Domestique Cycling, Cyclocross24, FirstCycling Open Index, Radsport-News) und werden lokal in einer schnellen **SQLite-Datenbank (WAL-Modus)** zwischengespeichert.
- **Single-Container & ressourcenschonend:** Ein einziger Docker-Container für **Raspberry Pi (ARM64)**, **NAS (Synology, TrueNAS, Unraid)** oder **x86_64 VPS** — kein externer Datenbank-Server und kein Redis nötig.
- **Kein Login erforderlich:** Merkliste, Sprache, Theme, Zeitzone und manuelle TV-Einträge werden direkt in der eigenen SQLite-Datenbank gespeichert.

---

## Funktionsumfang

| Bereich | Funktionen |
| --- | --- |
| **Dashboard (`/`)** | Heutige & bevorstehende Rennen (14-Tage-Vorschau), letzte Podiums-Ergebnisse, TV-Highlights für das gewählte Land, Live-Status, Top-5 UCI-Rankings & angepinnte Merkliste |
| **Rennkalender (`/calendar`)** | Straße & Cyclocross, Filter nach Saison, Monat, Geschlecht (`men`/`women`/`mixed`), Altersklasse (`elite`/`u23`/`junior`), UCI-Klasse, Land, „Nur mit TV“ & Freitextsuche |
| **Internationaler TV-Guide (`/tv`)** | Länder- und Senderfilter (`DE`, `AT`, `CH`, `BE`, `NL`, `FR`, `GB`, `IT`, `ES`, `US`, `INT` …), Empfangsart-Badges (**Free-TV**, **Pay-TV**, **Stream**, **Freemium**), Direkt-Links sowie **manuelle TV-Einträge** (`isManual = 1`), die bei jedem Auto-Sync erhalten bleiben |
| **Ergebnis-Archiv (`/results`)** | Abgeschlossene Rennen mit Top-3-Podium, Filter nach Saison/Disziplin/Klasse/Land |
| **Renn-Details (`/races/[slug]`)** | Etappenübersicht, SVG-Höhenprofile, alle Wertungen (Ergebnis, Etappe, GC, Punkte, Berg/KOM, Nachwuchs, Team), Startliste, Favoriten-Sterne, historische Siegerliste & verknüpfte TV-Termine |
| **Fahrer & Teams (`/riders`, `/teams`)** | Fahrerprofile mit Bio, UCI-Straße/CX-Rankings, Palmarès, Rennprogramm & Ergebnissen; Teamseiten mit Kader, UCI-Rang & Saisonsiegen |
| **UCI-Rankings (`/rankings`)** | Einzel-, Team- und Nationenwertungen für Straße & Cyclocross (Herren & Damen) inkl. Platzierungs-Trend |
| **Live-Center (`/live`)** | Laufende Rennen, heutige Starts mit Countdown, Restkilometer/Fortschritt, Live-Ticker, offizielle Tracker-Links & Programm für morgen |
| **Merkliste (`/watchlist`)** | Server-gespeicherte Favoriten für Rennen, Fahrer & Teams inklusive nächster Termine und letzter Ergebnisse |
| **Sync & Einstellungen (`/sync`)** | Live-Status aller Datenquellen, Sync-Verlauf, DB-Zähler, manueller Sync-Trigger (Komplett oder pro Bereich) sowie globale Einstellungen (Deutsch/Englisch, Hell/Dunkel/System, Standard-TV-Land, Zeitzone, Sync-Intervall) |

---

## Schnellstart mit Docker (Empfohlen)

Voraussetzungen: Docker & Docker Compose (`docker compose` v2). Funktioniert nativ auf **x86_64 (`linux/amd64`)** und **ARM64 (`linux/arm64`, z. B. Raspberry Pi 4/5)**.

```bash
git clone https://github.com/vapomarkt/ultracyclingstats.git
cd ultracyclingstats

# Optional: Umgebungsvariablen anpassen
cp .env.example .env

# Image bauen und Container im Hintergrund starten
docker compose up -d --build
```

Danach ist die App unter **`http://<host>:3000`** erreichbar.

Beim ersten Start mit leerer Datenbank startet der eingebaute Background-Scheduler nach wenigen Sekunden automatisch eine initiale Datensynchronisation im Hintergrund (Status live unter `/sync` sichtbar).

### Healthcheck & Logs prüfen

```bash
docker compose ps
docker compose logs -f ultracyclingstats
curl http://127.0.0.1:3000/api/health
```

### Hinweise für Raspberry Pi & NAS (ARM64 / Bind-Mount)

- **ARM64-Kompatibilität:** Das Dockerfile basiert auf `node:22-slim` (Debian/glibc) statt Alpine/musl, sodass `better-sqlite3` auf Raspberry Pi OS (64-Bit), Synology, TrueNAS und x86_64-Servern zuverlässig und schnell läuft.
- **Persistent Volume vs. Bind-Mount:** Standardmäßig speichert `docker-compose.yml` die SQLite-Datenbank im benannten Volume `ultracyclingstats_data` (`/app/data/ultracyclingstats.db`). Wenn du stattdessen ein Host-Verzeichnis (`./data:/app/data`) für einfache NAS-Backups nutzen möchtest, lege den Ordner vorher mit UID/GID `1001` (Container-User `nextjs`) an:

  ```bash
  mkdir -p ./data
  sudo chown -R 1001:1001 ./data
  ```

- **SD-Karten-Schutz:** Docker-Logs sind standardmäßig per Log-Rotation (`max-size: 10m`, `max-file: 3`) begrenzt. SQLite läuft im WAL-Modus mit `synchronous = NORMAL`.
- **Reverse Proxy (Caddy / Nginx / Traefik):** Die App lauscht auf Port `3000` (HTTP) und benötigt keine speziellen WebSocket-Upgrades. Beispiel für **Caddy**:

  ```caddyfile
  cycling.home.arpa {
      reverse_proxy 127.0.0.1:3000
  }
  ```

  Beispiel für **Nginx**:

  ```nginx
  location / {
      proxy_pass http://127.0.0.1:3000;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      proxy_set_header X-Forwarded-Proto $scheme;
  }
  ```

---

## English Quickstart

```bash
git clone https://github.com/vapomarkt/ultracyclingstats.git
cd ultracyclingstats
cp .env.example .env
docker compose up -d --build
```

Open `http://localhost:3000` (switch UI language between **Deutsch** and **English** in the header or under `/sync`).

- **Zero ads, zero trackers, zero external font CDNs:** Safe behind Pi-hole / AdGuard Home.
- **Multi-arch ready:** Multi-stage `node:22-slim` build tested for `linux/amd64` and `linux/arm64` (Raspberry Pi / NAS / VPS).
- **Single-file persistence:** SQLite database in WAL mode stored at `/app/data/ultracyclingstats.db`.

---

## Lokale Entwicklung

Voraussetzungen: **Node.js 22+**, `npm`, sowie bei Bedarf Build-Tools (`python3`, `make`, `g++`) falls `better-sqlite3` lokal kompiliert wird.

```bash
# 1. Abhängigkeiten installieren
npm install

# 2. Optional: initiale Datensynchronisation über CLI starten
npm run sync

# Einzelne Quelle oder Bereich synchronisieren (Beispiele)
npm run sync -- --source=uci --scope=rankings
npm run sync -- --source=domestique --scope=tv
npm run sync -- --help

# 3. Entwicklungsserver starten (http://localhost:3000)
npm run dev
```

### Qualitätssicherung & Build

```bash
npm run typecheck   # TypeScript-Prüfung (tsc --noEmit)
npm run lint        # ESLint
npm test            # Vitest Test-Suite (DB, API, Formatierung & i18n)
npm run build       # Next.js Standalone-Produktionsbuild
```

---

## Datenquellen

UltraCyclingStats kombiniert fünf unabhängige, offene Radsport-Datenquellen (ohne Abhängigkeit von ProCyclingStats):

| Adapter-Key | Datenquelle | Bereiche (`scopes`) | Inhalte |
| --- | --- | --- | --- |
| `uci` | **UCI Official & DataRide** | `full`, `calendar`, `rankings`, `riders`, `teams` | Offizielle UCI-Rennkalender, UCI-Weltranglisten (Straße & CX), registrierte Teams & Fahrer |
| `domestique` | **Domestique Cycling** | `full`, `calendar`, `results`, `tv`, `live`, `race_detail`, `rider_detail` | Straßen-Kalender, internationale „How to Watch“ TV-Guides, Liveblogs, Etappen-, Ergebnis- & Fahrerdetails |
| `cyclocross24` | **Cyclocross24** | `full`, `calendar`, `results`, `rankings`, `tv`, `live`, `teams`, `race_detail`, `rider_detail` | Komplette Cyclocross-Kalender (ME/WE/MU/WU/MJ/WJ), Ergebnisse, Rankings, TV-Hinweise & ChronoRace Live-Timing |
| `firstcycling` | **FirstCycling (Open Index)** | `full`, `calendar`, `teams`, `rankings`, `live` | Offene Index-Seiten zur Ergänzung von Kalender-, Team-, Ranking- und Live-Daten |
| `radsport-news` | **Radsport-News (DACH)** | `full`, `tv`, `live`, `calendar` | Deutschsprachige TV-Übertragungszeiten (DACH: ARD, ZDF, Eurosport, Discovery+, SRF, ORF) & Live-Ticker |

> **Hinweis zu manuellen TV-Einträgen:** Über die Oberfläche oder `POST /api/tv` / `PATCH /api/tv/[id]` angelegte bzw. bearbeitete Sendetermine werden mit `is_manual = 1` markiert und von automatischen Sync-Läufen niemals überschrieben.

---

## Umgebungsvariablen

Alle Variablen können über `.env` oder direkt in `docker-compose.yml` gesetzt werden (siehe [`.env.example`](.env.example)):

| Variable | Standard | Beschreibung |
| --- | --- | --- |
| `PORT` | `3000` | Host-Port in `docker-compose.yml` (intern lauscht die App auf `3000`) |
| `DATABASE_PATH` | `/app/data/ultracyclingstats.db` | Pfad zur SQLite-Datenbankdatei (lokal ohne ENV: `./data/ultracyclingstats.db`) |
| `TZ` | `Europe/Berlin` | IANA-Zeitzone für Tagesgrenzen, Countdowns und TV-Zeiten |
| `SYNC_INTERVAL_HOURS` | `6` | Intervall für den automatischen Voll-Sync in Stunden (`1`–`168`) |
| `LIVE_SYNC_INTERVAL_MINUTES` | `30` | Aktualisierungsintervall für Live-Status & Ergebnisse an Renntagen |
| `DISABLE_AUTO_SYNC` | `false` | `true` deaktiviert den eingebauten Background-Scheduler |
| `DEFAULT_TV_COUNTRY` | `DE` | Standard-ISO-2-Ländercode für den TV-Guide (z. B. `DE`, `AT`, `CH`, `BE`, `GB`, `INT`) |
| `DEFAULT_LANGUAGE` | `de` | Standard-UI-Sprache (`de` oder `en`) |
| `NEXT_TELEMETRY_DISABLED` | `1` | Deaktiviert Next.js-Telemetrie |

---

## Lizenz

Private / Self-Hosting Nutzung. Daten gehören den jeweiligen Rechteinhabern und offenen Quellen (UCI, Domestique Cycling, Cyclocross24, FirstCycling, Radsport-News).
