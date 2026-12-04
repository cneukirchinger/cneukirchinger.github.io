---
title: "USS Grollmus – Expedition ins Unbekannte"
excerpt: "Space Shooter aus einem WinCC-Unified-Kurs: als Custom Web Control tauscht er Punkte, Schild und Spielstatus mit der Runtime aus, im Browser läuft er einfach so."
header:
  teaser: /assets/images/uss-grollmus-titel.jpg
  overlay_image: /assets/images/uss-grollmus-titel.jpg
  overlay_filter: 0.6
  actions:
    - label: "USS Grollmus spielen"
      url: "/apps/uss-grollmus/"
tags: [Spiel, WinCC Unified, Custom Web Control, JavaScript]
---

Die USS Grollmus erkundet unbekannte Sektoren. Fliege nahe an Planeten heran, um sie zu scannen,
und wehre dich gegen Drohnen, Kanonenboote, Mutterschiffe und Asteroiden.

**[▶ USS Grollmus spielen]({{ "/apps/uss-grollmus/" | relative_url }})**

![Spielszene: das Schiff im Sektor 1, oben links Schild, Punkte und entdeckte Planeten, unten links die Minikarte]({{ "/assets/images/uss-grollmus-spiel.jpg" | relative_url }})

## Spielprinzip

- **Planeten scannen:** In jedem Sektor gibt es mehrere unbekannte Planeten. Wer lange genug in
  ihrer Nähe bleibt, entdeckt sie. Sind alle gescannt, geht es per Warp in den nächsten Sektor.
- **Gegner:** Drohnen, Kanonenboote, Mutterschiffe und Asteroiden kosten Schild. Bei 0 % ist das
  Spiel vorbei.
- **Boni:** Schild- und Waffen-Boni (Dreifachschuss, Schnellfeuer) aufsammeln.
- **Auto-Fire:** Auf Wunsch zielt und schießt das Schiff selbst, man muss nur noch fliegen.
- **Rekord:** Der Highscore wird lokal im Browser gespeichert.

## Steuerung

| Eingabe | Aktion |
| --- | --- |
| Pfeiltasten / WASD | Drehen, Schub, Bremsen |
| Leertaste / Strg | Feuern |
| Enter | Spiel starten |
| P / Esc | Pause |
| M | Ton an/aus |
| Maus / Touch | Gedrückt halten = in diese Richtung fliegen, Buttons für FEUER, AUTO, Ton und Pause |

## Schnittstelle zu WinCC Unified

Ursprünglich ist das Spiel als **Custom Web Control (CWC)** für WinCC Unified entstanden. Im
Bild der Runtime meldet es seine Daten über die WebCC-Schnittstelle von Siemens an das System:

| Typ | Name | Richtung |
| --- | --- | --- |
| Properties | `ShipName`, `Difficulty` (1–3), `SoundEnabled`, `AutoFire`, `Paused`, `HighScore` | WinCC → Spiel |
| Properties | `Score`, `Level`, `Shield`, `PlanetsDiscovered`, `GameState` | Spiel → WinCC |
| Events | `GameStarted`, `PlanetDiscovered`, `ShipHit`, `LevelCompleted`, `GameOver`, `NewHighScore` | Spiel → WinCC |
| Methods | `StartGame`, `PauseGame`, `ResumeGame`, `ResetGame` | WinCC → Spiel |

Fehlt die WebCC-Bibliothek, wie hier auf der Webseite, startet das Spiel im **Standalone-Modus**.
Das zeigt auch die Statuszeile oben links im Titelbild.

## Technik

Reines HTML, CSS und JavaScript ohne Abhängigkeiten. Gezeichnet wird auf einem Canvas, alle
Grafiken entstehen prozedural, die Töne erzeugt die WebAudio-API.

Mehr dazu im Blogpost: [USS Grollmus: Ein Space Shooter als Custom Web Control]({% post_url 2026-12-04-uss-grollmus-vorgestellt %}).
