---
title: "Dynamische Objekte für WinCC Unified mit Claude bauen"
date: 2026-11-27 13:00:00 +0100
excerpt: "Ein Koala als dynamisches SVG-Widget, ein Webgame als Custom Web Control und eine Shoutbox für Bediener: drei Objekte aus meinem letzten WinCC-Kurs, drei Wege, sie mit Claude zu erzeugen, und was ich beim nächsten Mal besser machen würde."
categories: [Automatisierung]
tags: [WinCC Unified, TIA Portal, KI, Claude, SVG, Custom Web Control, JavaScript]
header:
  teaser: /assets/images/uss-grollmus.png
toc: true
toc_label: "Inhalt"
---

Eigene dynamische Objekte für WinCC Unified zu bauen, war bisher eher etwas für Leute, die
sich tief in SVG, Webentwicklung oder die Skript-Schnittstellen von WinCC Unified eingearbeitet
haben. In meinem letzten WinCC-Kurs habe ich ausprobiert, wie weit man mit **Claude** als
Unterstützung kommt. Das Ergebnis hat mich überrascht: Drei ganz unterschiedliche Objekte
waren mit relativ wenig Aufwand fertig und im Projekt eingebaut.

Spannend fand ich vor allem, dass jedes Objekt eine **andere Herangehensweise** gebraucht hat.
Je nach Aufgabe reichte ein einfacher Prompt, oder Claude brauchte eine Vorlage oder die
passende Dokumentation. Am Ende werfe ich einen kritischen Blick auf mein eigenes Vorgehen,
denn nicht alles davon würde ich wieder genauso machen.

## 1. Koala als dynamisches Widget

![Dynamisches Widget: ein Koala mit gelbem Baustellenhelm, der winkt]({{ "/assets/images/koala-widget.png" | relative_url }}){: .align-right width="160"}

Das erste Objekt ist ein Koalabär mit Baustellenhelm. Über seine **Schnittstelle** lassen sich
die Arme bewegen und der Helm anheben, genau wie bei anderen dynamischen Widgets, die man in
WinCC Unified mit Variablen verbindet.

**Herangehensweise: Vorlage statt Beschreibung.** Als Vorlage diente ein dynamisches Widget aus
der **Industry Graphic Library**. Daran konnte Claude ablesen, wie ein dynamisches SVG für WinCC
Unified aufgebaut sein muss und wie die Schnittstelle definiert wird. Den Prompt habe ich in
**Claude Code unter Linux** eingegeben. Heraus kam eine **fertige, direkt verwendbare SVG-Grafik**,
die nur noch importiert und verschaltet werden musste.

Der Vorteil dieses Ansatzes: Ich musste das Format nicht selbst erklären. Ein funktionierendes
Beispiel sagt mehr als jede Beschreibung, und Claude überträgt die Struktur auf ein
neues Motiv.

<div style="clear: both;"></div>

## 2. „USS Grollmus“ als Custom Web Control

![Das Webgame USS Grollmus als Custom Web Control in WinCC Unified, daneben ein Balkendiagramm für den Schildwert sowie Felder für GameState, Score und Auto Fire]({{ "/assets/images/uss-grollmus.png" | relative_url }})

Das zweite Objekt ist deutlich größer: ein komplettes Webgame namens **„USS Grollmus“**, das als
**Custom Web Control** im WinCC Unified Bild läuft. Das Besondere ist die **Schnittstelle zu WinCC
Unified**: Daten, die im Spiel entstehen, etwa der Spielstatus, die Punkte oder der
Schildwert, stehen als **Datenpunkte in WinCC Unified** zur Verfügung. Im Screenshot sieht man
rechts daneben ganz normale WinCC-Objekte: Ein Schieberegler zeigt den Schildwert, Felder zeigen
GameState und Score, und über eine Checkbox lässt sich „Auto Fire“ schalten.
Inzwischen kann man das Spiel auch [hier im Browser spielen]({% post_url 2026-12-04-uss-grollmus-vorgestellt %}).

**Herangehensweise: Dokumentation mitgeben.** Für ein Custom Web Control reicht Allgemeinwissen
nicht aus. Es muss ein bestimmtes Paketformat einhalten und über die Schnittstelle von Siemens
mit der Runtime kommunizieren. Deshalb habe ich der **Claude Desktop-App unter Windows** die
**Anleitungen von Siemens** zur Verfügung gestellt, die beschreiben, wie ein Custom Web Control
aufgebaut wird.

Heraus kam eine **komplett gebaute Webanwendung**. Gebaut und verpackt wird sie mit
**PowerShell-Skripten**, die Claude gleich mitgeliefert hat. Am Ende steht ein fertiges Paket,
das sich in WinCC Unified einbinden lässt.

## 3. Shoutbox für Bediener

![Shoutbox in WinCC Unified: ein Chatfenster mit Zeitstempel, Absender und Nachricht, darunter Eingabefeld sowie Send- und Clear-Button]({{ "/assets/images/shoutbox.png" | relative_url }})

Das dritte Objekt ist eine **Shoutbox**, also ein kleines Chatfenster, über das sich die
Bediener eines WinCC Unified Systems Nachrichten hinterlassen können. Jede Nachricht erscheint
mit Zeitstempel und Absender. Gespeichert werden die Nachrichten in **internen
Array-Variablen**, es braucht also weder eine Datenbank noch ein zusätzliches System.

**Herangehensweise: einfach fragen.** Hier genügte ein **simpler Prompt** ohne weitere
Unterlagen. Interne Variablen, Arrays und Skripte in JavaScript sind Grundbausteine von WinCC
Unified, und dafür reichte Claudes Vorwissen aus. Dass ein einfacher Prompt funktioniert, heißt
aber noch nicht, dass an alles gedacht wurde. Dazu gleich mehr.

## Was ich daraus mitnehme

| Objekt | Werkzeug | Was Claude bekommen hat | Ergebnis |
| --- | --- | --- | --- |
| Koala-Widget | Claude Code (Linux) | Vorlage aus der Industry Graphic Library | Fertige dynamische SVG-Grafik |
| USS Grollmus | Claude Desktop (Windows) | Anleitungen von Siemens zu Custom Web Controls | Webanwendung samt PowerShell-Build-Skripten |
| Shoutbox | Claude Code (Linux) | Nur einen kurzen Prompt | Chatfenster auf Basis interner Array-Variablen |

Die wichtigste Erkenntnis: **Wie viel Kontext Claude braucht, hängt davon ab, wie speziell
die Aufgabe ist.**

- Für Dinge, die mit den **Standardmitteln** von WinCC Unified auskommen, reicht ein kurzer Prompt.
- Bei einem **speziellen Format** wie den dynamischen SVGs ist ein funktionierendes Beispiel der schnellste Weg.
- Bei einer **eigenen Schnittstelle** wie den Custom Web Controls lohnt es sich, die offizielle
  Dokumentation mitzugeben. Dann gelingt auch ein größeres Projekt.

## Kritischer Blick: Was ich beim nächsten Mal besser machen würde

Alle drei Objekte funktionieren, und für einen Kurs war das Ziel damit erreicht. Mit etwas
Abstand sehe ich bei jedem Vorgehen aber Stellen, an denen ich Claude besser hätte nutzen
können. Die meisten haben mit derselben Frage zu tun: **Wie merkt Claude selbst, ob das
Ergebnis stimmt?**

### Koala: Schnittstelle vorgeben und Claude selbst prüfen lassen

- **Die Schnittstelle explizit festlegen.** Die Vorlage zeigt Claude das *Format*, aber nicht,
  welche Eigenschaften ich brauche. Besser ist es, die Schnittstelle vorher festzulegen:
  Namen, Datentypen, Wertebereiche und Standardwerte, etwa „`ArmLinks`: Winkel 0–90°,
  `HelmOffen`: Bool“. Dann muss Claude nichts raten, und die Variablen-Verschaltung in TIA
  passt beim ersten Mal.
- **Claude einen Prüfweg geben.** Unter Linux steht kein TIA Portal zur Verfügung, also kann
  Claude nicht sehen, wie das Widget in WinCC Unified aussieht. Was Claude Code aber kann:
  das SVG mit einem Headless-Browser in verschiedenen Zuständen als Bild rendern und sich das
  Ergebnis selbst ansehen. Ein Satz im Prompt wie „Rendere jeden Zustand als PNG und prüfe, ob
  Arme und Helm sich korrekt bewegen“ spart einige Runden Hin und Her.
- **Früh in TIA importieren.** WinCC Unified unterstützt nicht jede SVG-Funktion, die ein
  Browser darstellt. Ein kurzer Import-Test nach dem ersten Entwurf ist besser als ein
  perfektes Widget, das sich am Ende nicht importieren lässt.
- **Lizenz der Vorlage beachten.** Das Widget ist von einem Objekt der Industry Graphic Library
  abgeleitet. Bevor man es weitergibt oder veröffentlicht, sollte man die Nutzungsbedingungen
  der Bibliothek prüfen.

### USS Grollmus: Claude Code statt Copy & Paste

- **Das Werkzeug passt nicht ganz zur Aufgabe.** Für eine Webanwendung mit mehreren Dateien
  und Build-Skripten ist **Claude Code** besser geeignet als die Desktop-App, und das gibt es
  auch unter Windows. Claude kann dann die PowerShell-Skripte selbst ausführen, Fehlermeldungen
  lesen und den Fehler direkt beheben. In der Desktop-App muss ich jede Fehlermeldung zurück in
  den Chat kopieren.
- **Erst planen, dann bauen.** Bei einem Projekt dieser Größe lohnt es sich, Claude zuerst nur
  einen Plan erstellen zu lassen: Dateistruktur, Schnittstelle zu WinCC Unified (welche
  Eigenschaften, Ereignisse und Methoden mit welchen Datentypen) und Build-Ablauf. Fehler im Plan
  sind billiger zu korrigieren als Fehler im fertigen Code.
- **Testen ohne WinCC.** Eine kleine Testseite, die die WinCC-Schnittstelle im Browser
  nachbildet, hätte das Debuggen erleichtert. So kann man das Control im Browser mit
  Entwicklertools testen, bevor es in die Runtime kommt.
- **Skripte lesen, bevor sie laufen.** Generierte PowerShell-Skripte laufen mit meinen
  Rechten auf meinem Rechner. Ein kurzer Blick, was sie tun, gehört dazu, gerade wenn sie
  Dateien kopieren oder löschen.
- **Anforderungen der Runtime mitgeben.** Ein Control in einer Bedienoberfläche sollte keine
  Inhalte aus dem Internet nachladen (CDNs, Webfonts) und das Bediengerät nicht unnötig
  auslasten. Ein Spiel mit Animationen läuft auf einem Engineering-PC flüssig, auf einem Panel
  aber vielleicht nicht. Solche Rahmenbedingungen gehören in den Prompt, denn von allein
  berücksichtigt Claude sie nicht zuverlässig.

### Shoutbox: Der einfache Prompt verschweigt die schwierigen Fragen

- **Mehrere Bediener gleichzeitig.** Was passiert, wenn zwei Clients im selben Moment eine
  Nachricht senden und beide in dasselbe Array schreiben? Ohne entsprechende Anforderung geht
  dabei unter Umständen eine Nachricht verloren. Ein einfacher Prompt fragt danach nicht, und
  Claude löst nur, was gefragt ist.
- **Was bleibt nach einem Neustart?** Interne Variablen sind nicht automatisch remanent.
  Ob die Nachrichten einen Neustart der Runtime überstehen sollen, muss man festlegen.
- **Wer schreibt?** Soll der Absender frei eingegeben werden oder der angemeldete Benutzer
  sein? Und wie viele Nachrichten soll das Array maximal halten?
- **Vorwissen kann veraltet sein.** Claude kennt WinCC Unified aus Trainingsdaten. Die
  Skript-Schnittstelle ändert sich aber von Version zu Version. Wer die TIA-Version im Prompt
  nennt und Funktionsnamen im Zweifel in der Hilfe nachschlägt, erlebt weniger Überraschungen.
- **Regulierte Umgebungen.** In GMP-Umgebungen stellt sich zusätzlich die Frage, ob Bediener
  an der Anlage Freitext austauschen dürfen, der nicht im Audit Trail landet. Das ist keine
  technische Frage, sollte aber vor dem Einsatz geklärt sein.

Ein besserer Prompt wäre nicht unbedingt länger, er müsste aber genau diese Anforderungen
nennen. Alternativ lässt man Claude zuerst fragen: *„Welche Anforderungen sollte ich klären,
bevor du die Shoutbox baust?“*

### Allgemein: Was für alle drei Objekte gilt

- **Claude die Ergebnisse selbst prüfen lassen.** Das ist der größte Hebel. Wenn Claude
  rendern, bauen oder testen kann, findet es viele Fehler selbst, bevor ich sie suche.
- **Wissen wiederverwendbar machen.** Die Siemens-Anleitung zu Custom Web Controls und meine
  Erkenntnisse daraus muss ich nicht jedes Mal neu in den Chat legen. In Claude Code gehört so
  etwas in eine `CLAUDE.md` oder einen **Skill**. Dann weiß Claude beim nächsten Control
  bereits, wie das Paket aufgebaut ist.
- **Versionskontrolle von Anfang an.** Mit Git kann man jeden Schritt von Claude nachvollziehen
  und zurückdrehen, wenn ein Umbau in die falsche Richtung geht.
- **Prompts aufheben.** Für diesen Beitrag hätte ich gerne die genauen Prompts gezeigt. Wer sie
  mit dem Projekt ablegt, kann Ergebnisse später nachvollziehen und Prompts wiederverwenden.
- **Keine vertraulichen Daten.** Herstellerdokumentation mitzugeben ist unproblematisch.
  Kundenprojekte, Anlagendaten oder Zugangsdaten gehören dagegen nicht in den Prompt, ohne
  vorher die Regeln des eigenen Unternehmens zur KI-Nutzung zu prüfen.

## Fazit

Die Einstiegshürde für eigene dynamische Objekte in WinCC Unified ist mit Claude deutlich
gesunken. Ein Widget, ein Webgame und ein Chatfenster sind in einem Kurs entstanden, ohne dass
jemand Webentwickler sein musste. Wirklich gut wird das Ergebnis aber erst, wenn man Claude nicht
nur sagt, *was* es bauen soll, sondern auch, *woran es merkt, dass es fertig ist*.

Testen und verstehen muss man das Ergebnis trotzdem selbst. Wie man JavaScript in WinCC Unified
debuggt, habe ich in einem [früheren Beitrag]({% post_url 2026-11-19-wincc-unified-alarm-subscription-traceviewer %})
beschrieben.
