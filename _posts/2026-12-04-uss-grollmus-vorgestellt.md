---
title: "USS Grollmus: Ein Space Shooter als Custom Web Control"
date: 2026-12-04 10:00:00 +0100
excerpt: "Das Webgame aus meinem WinCC-Unified-Kurs ist jetzt auch im Browser spielbar. Dazu ein Blick darauf, wie ein Custom Web Control Daten mit WinCC Unified austauscht."
categories: [Projekte]
tags: [USS Grollmus, Spiel, WinCC Unified, Custom Web Control, JavaScript]
header:
  teaser: /assets/images/uss-grollmus-titel.jpg
toc: true
toc_label: "Inhalt"
---

In meinem Beitrag über [dynamische Objekte für WinCC Unified]({% post_url 2026-11-27-wincc-unified-dynamische-objekte-mit-claude %})
habe ich die **USS Grollmus** schon kurz vorgestellt: einen kleinen Space Shooter, der während
eines WinCC-Unified-Kurses als Custom Web Control entstanden ist. Jetzt kann man ihn auch hier
direkt im Browser spielen:
**[USS Grollmus – Expedition ins Unbekannte]({{ "/apps/uss-grollmus/" | relative_url }})**.

![Titelbildschirm von USS Grollmus]({{ "/assets/images/uss-grollmus-titel.jpg" | relative_url }})

## Worum geht's?

Die USS Grollmus erkundet unbekannte Sektoren. Wer nahe genug an einen Planeten heranfliegt und
dort bleibt, scannt ihn. Sind alle Planeten eines Sektors entdeckt, geht es per Warp weiter.
Unterwegs stören Drohnen, Kanonenboote, Mutterschiffe und Asteroiden, die am Schild nagen.
Gesteuert wird mit Tastatur, Maus oder Touch. Wer sich aufs Fliegen konzentrieren will,
schaltet **Auto-Fire** ein.

![Spielszene mit Statusanzeige, Minikarte und Bedienknöpfen]({{ "/assets/images/uss-grollmus-spiel.jpg" | relative_url }})

## Warum ein Spiel im WinCC-Kurs?

Ein Spiel ist natürlich nichts, was man an eine Anlage bringt. Als Lehrbeispiel ist es aber
ideal: Es erzeugt ständig neue Daten, reagiert auf Eingaben und hat klare Zustände. Genau das,
was man braucht, um zu zeigen, wie ein **Custom Web Control (CWC)** mit WinCC Unified
zusammenarbeitet. Im Kurs lief das Spiel im Runtime-Bild, daneben zeigten ganz normale
WinCC-Objekte den Schildwert, den Spielstatus und die Punkte an.

![Die USS Grollmus als Custom Web Control in WinCC Unified]({{ "/assets/images/uss-grollmus.png" | relative_url }})

## So tauscht das Control Daten aus

Ein CWC ist im Kern eine Webanwendung, die WinCC Unified in einem eingebetteten Frame anzeigt.
Die Verbindung zur Runtime übernimmt die **WebCC-Bibliothek** von Siemens. Beim Start meldet das
Control an, was es kann:

```javascript
WebCC.start(callback, {
  methods: { StartGame, PauseGame, ResumeGame, ResetGame },
  events: ['GameStarted', 'PlanetDiscovered', 'ShipHit',
           'LevelCompleted', 'GameOver', 'NewHighScore'],
  properties: { ShipName: 'USS Grollmus', Difficulty: 2, AutoFire: true,
                Score: 0, Shield: 100, GameState: 'Ready', /* … */ }
}, [], 10000);
```

Daraus ergeben sich drei Wege für den Datenaustausch:

- **Properties** sind die Datenpunkte des Controls. Manche gehen von WinCC ins Spiel, etwa
  `Difficulty` oder `AutoFire`. Das Spiel reagiert darauf über `WebCC.onPropertyChanged`.
  Andere schreibt das Spiel selbst, etwa `Score`, `Shield` oder `GameState`, einfach per
  Zuweisung an `WebCC.Properties`. Im TIA Portal verbindet man sie wie gewohnt mit Variablen.
- **Events** meldet das Spiel aktiv, zum Beispiel `ShipHit` mit dem verbleibenden Schild oder
  `GameOver` mit Punktzahl und Anzahl entdeckter Planeten. In WinCC lässt sich darauf ein Skript
  ausführen.
- **Methods** ruft WinCC im Spiel auf, etwa `StartGame` von einem Button im Bild aus.

Zwei Details haben sich im Kurs als besonders lehrreich erwiesen:

- **Design-Modus beachten.** Im Bildeditor des TIA Portals läuft das Control ebenfalls. Über
  `WebCC.isDesignMode` erkennt es das und zeigt dort nur eine statische Vorschau, statt
  das Spiel zu starten oder Werte zu schreiben.
- **Standalone-Modus einplanen.** Fehlt die WebCC-Bibliothek, läuft das Spiel trotzdem, nur
  eben ohne WinCC. Das macht das Entwickeln und Testen im normalen Browser mit den
  Entwicklertools viel einfacher. Genau diesen Modus sieht man auch hier auf der Webseite.

## Spielen

👉 **[Expedition starten]({{ "/apps/uss-grollmus/" | relative_url }})**

Steuerung und die komplette Schnittstellenbeschreibung gibt es auf der
[Projektseite]({{ "/projects/uss-grollmus/" | relative_url }}).
