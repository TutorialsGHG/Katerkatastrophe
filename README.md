# Katerkatastrophe

Offline-fähige Progressive Web App (Kurzname unterm Icon: **Katertrophe**) zur lokalen Schätzung des Blutalkoholspiegels unterwegs. Entwickelt für iPhone (Safari, „Zum Home-Bildschirm“) und Android (Chrome).

> **Wichtiger Hinweis:** Diese App liefert ausschließlich eine rechnerische **Schätzung**, kein Messgerät. Sie zeigt niemals an, ob du fahren darfst, und ersetzt keinen Atem- oder Bluttest. Bei hohen Werten und Nicht-Ansprechbarkeit: sofort **112** rufen und in die stabile Seitenlage bringen.

## Funktionen

- **Profil:** Gewicht, Größe, Alter, Geschlecht (Watson-Körperwasser & Widmark-Verteilungsfaktor).
- **Schnellauswahl:** Bier, Wein, Sekt, Mischen sowie „Hubis“ (St. Hubertus Tropfen) und weitere Kurze mit Herstellerangaben & Quellenhinweis. Alle Einträge editierbar, Favoriten und „Nochmal das Gleiche“.
- **Foto-Messung:** Glasvorlagen (inkl. konischer Formkorrektur / Kegelstumpf) oder eigenes Glas anlegen. Foto 1 (nur Spirituose, ohne Eis) und Foto 2 (mit Mischgetränk) mit Umriss-Schablone. Automatische Canvas-Kantenerkennung & Differenzvergleich, klare Warnung bei unsicherer Erkennung, Linie frei per Finger verschiebbar. Fotos werden **nicht gespeichert**.
- **Pegel-Schätzung:** Alkohol in g = ml × Vol.-%/100 × 0,8, verzögerte Aufnahme (ohne/mit Essen), Abbau 0,1–0,2 ‰/h als Spanne (jetzt, Höchstwert mit Uhrzeit, Zeitpunkt 0,0 ‰).
- **„Noch einer?“:** Vorschau der Auswirkung vor dem Erfassen.
- **Rückgängig:** Letzter Eintrag mit einem Tipp entfernbar.
- **Zwischenwasser:** Erfassung und ehrliche Einschätzung (senkt den Pegel nicht direkt; Effekt gegen Kater wissenschaftlich schwach belegt).
- **Kater-Prognose:** Aufstehzeit und Plan für morgen → Risiko, Restalkohol und Begründung. Folgetag-Bewertung 0–10.
- **Dashboard & Rückblick:** Eigenes SVG-Diagramm (bisher durchgezogen, Prognose gestrichelt, Spanne als Fläche, Drinks und Wasser als Punkte).
- **Export / Import:** Vollständiger JSON-Export und -Import aller lokalen Daten (IndexedDB / Dexie).

## Quellen für Standard-Vol.-% („Hubis“ & Kurze)

- **St. Hubertus Tropfen („Hubis“):** Kräuterlikör 30,0 % Vol., Pfefferminz 18,0 % Vol., Johannisbeer 15,3 % Vol., Waldmeister 15,0 % Vol., Saurer Pfirsich 15,0 % Vol. (Quelle: `hubertus-tropfen.de`), Lakritz 16,0 % Vol. (Handelsangabe).
- **Kleiner Feigling Original:** 20,0 % Vol. (Waldemar Behn GmbH).
- **Berentzen:** Apfelkorn 18,0 % Vol., Saurer Apfel 16,0 % Vol. (Berentzen-Gruppe AG).
- **Jägermeister:** 35,0 % Vol. (Mast-Jägermeister SE).

Alle Werte sind direkt in der App editierbar.

## Lokale Entwicklung

Voraussetzung: Node.js ≥ 20.

```bash
npm install
npm run dev
```

Tests und Produktions-Build:

```bash
npm test
npm run build
npm run preview
```

## Deployment (GitHub Pages)

Die App ist für GitHub Pages unter dem Unterpfad `/Katerkatastrophe/` konfiguriert (`vite.config.ts` → `base`, Manifest `start_url` & `scope`, Service-Worker-`navigateFallback`).

Das Repository enthält den Workflow `.github/workflows/deploy.yml`:
1. In GitHub unter **Settings → Pages → Build and deployment** als Quelle **GitHub Actions** auswählen.
2. Bei jedem Push auf `main` laufen automatisch `npm ci`, `npm test`, `npm run build` und das Deployment auf GitHub Pages.
