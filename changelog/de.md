# Changelog (de)

Translation of CHANGELOG.md: same `## <version>` sections and bullets.

## 0.99.22

- Behoben: Boss-Mechanik-Warnungen lassen sich wie Event-Warnungen beliebig verschieben und bleiben dort (vorher ließen sie sich nicht bewegen, etwa von einem zweiten Bildschirm weg); sie spielen keinen Ton mehr, die Karte auf dem Bildschirm ist die Warnung.

## 0.99.21

- Verbessert: Brawler an echten Kämpfen geprüft: Jede Brawler-Fertigkeit, samt Kombo und [Rampage]-Formen, zählt in der Zeile des Brawlers mit Name und Symbol; die Grundangriffe des Brawlers zeigen wie bei den anderen Klassen das Grundangriffssymbol.

## 0.99.20

- Behoben: Zikels Laserwände im Replay sind eine Reihe einzelner Laser mit den Lücken dazwischen, keine durchgehende Wand mehr.

## 0.99.19

- Verbessert: Die Fertigkeiten des Brawlers auf den Fertigkeitsseiten haben jetzt ihre Beschreibungen.

## 0.99.18

- Neu: Der Brawler ist eine vollwertige Klasse: sein Symbol und seine Farbe im Meter, im Verlauf und in den Klassendurchschnitten, in jedem Klassenfilter und bei der Charaktereinrichtung, und seine 36 Fertigkeiten auf den Fertigkeitsseiten.

## 0.99.17

- Verbessert: Eternal Ludra im Replay: Zikels Laserwände werden gezeichnet, jede wartet am Rand der Arena und fegt dann über sie hinweg (Süden, Westen, Osten, Norden).

## 0.99.16

- Verbessert: Eternal Ludra im Replay: Die Explosion im Flug ist ein 120°-Kegel vor ihr (kein voller Kreis mehr); der Atem landet als Kreis dort, wo jeder Spieler stand, nicht als Linie; der gezielte Hieb, den das Spiel nicht ankündigt, die zwei Kreise nach der Kombo und die persönlichen Kreise werden gezeichnet; die Bahnen der Hurrikane, die Ringe von Stampfer und Welle, Schwanz-, Seiten- und Rückhieb sowie der diagonale Strahl haben gemessene Größen und Zeiten; Urugugus Ring färbt den Boden erst rot, wenn er aktiv ist.
- Behoben: Ein vom Boss abgebrochener Zauber wird nicht mehr als Fläche gezeichnet, die nie trifft (Ludras letzte Zauber am Ende eines Pulls, Rahus unterbrochener Schwung).

## 0.99.15

- Verbessert: Isolation Specialist Rahu im Replay: Der Doppelhieb (sein häufigster Angriff) und die letzten Teile des Kettenangriffs werden gezeichnet, obwohl das Spiel sie nicht ankündigt, in der Richtung, in die sie wirklich treffen; der Bogen von Fixed Gaze zeigt immer zur selben Seite des Raums, mit seiner sicheren Lücke; jeder persönliche Ring sendet seine Welle bis 54 m aus; die Linien von Time of Predation sind 6 m breit; die Predators erscheinen dort, wo die Monster wirklich stehen; Randpfützen und die vier Sektoren werden nach dem Treffer lila, wie jede bleibende Fläche.

## 0.99.14

- Geändert: Im Replay wird eine Fläche, die nach ihrem Treffer am Boden bleibt (Rahus Randpfützen, die Pfützen der Bombe), lila wie jede bleibende Fläche.
- Verbessert: Eternal Ludra (Normal) im Replay: Seitenhieb, Hieb nach hinten, Schwanzhieb und Explosion im Flug werden gezeichnet (Größen aus den Treffern, gestrichelt).

## 0.99.13

- Behoben: Der Replay verwendet für alle Bosse dieselben Farben: Eine Fläche ist orange bis zum Treffer und danach rot, und eine nur geschätzte Größe ist gestrichelt statt grau. Alles zu Rahus Bombe ist lila.
- Verbessert: Isolation Specialist Rahu im Replay: Jede Fläche kommt jetzt mit ihrem Treffer (mehrere erschienen bis zu einer Sekunde zu früh); Soul Strike deckt den ganzen Raum ab; Fixed Gaze reicht 45 m; die Linie des Auges beginnt am Rand der Arena und folgt dem markierten Spieler, bis sie 2 s vor dem Treffer fixiert wird; beide Linien von Time of Predation zielen auf ihren Spieler; der zweite Halbkreis des Kettenangriffs und seine drei Rechtecke hintereinander; die 4 m Reichweite der Bombe um ihren Träger; die Abyss Predators und die Pfütze, die ein überlebender hinterlässt.
- Hinweis: Die Objekte einer Mechanik (Bombe, Pfützen, Predators, Sektoren, Wheel of Torment) erscheinen nur in Kämpfen, die mit 0.99.11 oder neuer aufgezeichnet wurden.

## 0.99.12

- Behoben: Im Kampfverlauf konnten Beschwörungen, deren Erscheinen der Meter verpasst hatte (Geister des Spiritmasters und andere), als eigene Zeilen mit einer Zahl als Namen erscheinen; sie zählen jetzt zum Schaden ihres Besitzers, wie im Live-Meter. Gilt für Kämpfe, die ab dieser Version gespeichert werden.

## 0.99.11

- Behoben: Seit dem Spiel-Update vom 16. Dezember zeigte das Replay die Mechanik-Objekte der Bosse (Kugeln, Felder, Ranken, Pfützen) nicht mehr; sie sind wieder da.
- Neu: Isolation Specialist Rahu im Replay: die Bombe auf ihrem Träger mit ihrem 20-s-Countdown, während sie von Spieler zu Spieler wandert, die violette Pfütze einer verlorenen Bombe (sie wächst mit der Zeit), Kreuze, Ringe und Hiebe um den Boss, die Pfützen am Rand, die Ringe der Spieler, die vier Sektoren und die drehenden Fächer des Wheel of Torment. Noch nicht gemessene Größen sind gestrichelt.
- Neu: Eine Warnung 5 s bevor der Timer der Bombe abläuft.
- Neu: Rahu Normal und Eternal Ludra Normal haben dasselbe Replay und dieselben Warnungen wie Easy.

## 0.99.10

- Neu: Ferocious Horn Nuakum (Ferocious Horn Den) im Replay: Jeder seiner Angriffe zeigt seinen Bereich um den Boss, in Blickrichtung, vom Zauber bis zum Treffer (Kegel, Kreise und der doppelte Ring seines Bebens).

## 0.99.9

- Behoben: Heilungen auf ein Gruppenmitglied, dessen Name noch nicht angekommen war, zählen nicht mehr als PvP.

## 0.99.8

- Behoben: Das Schwarzmarkt-Fenster listet alle angebotenen Pets, die noch nicht auf MAX sind, auch die, die du auf Stufe 1 oder 2 besitzt; nur Pets auf MAX bleiben ausgeblendet. Die Option „nur nicht besessene Pets" wurde entfernt.

## 0.99.7

- Hinzugefügt: Eine Schaltfläche „Namen“ im Replay zeigt den Namen jedes Spielers über seiner Figur (lange Namen gekürzt); die Wahl wird gespeichert.

## 0.99.6

- Hinzugefügt: Vakron (Conquest, Normal) und Ultimate Berk (Krao Cave, Hard) im Replay: Vakrons Dornenranken, Wurzeln und fallende Felsen; Berks Säulenregen, Felsen und Sniping Croka.
- Behoben: Ludras Bingo wie im Spiel: ein 6×6-Raster aus 6-m-Feldern (36 m) in der Mitte der Arena, jedes Feld verdeckt, bis ein Blitz oder Treffer es aufdeckt, dann rot, oder blau mit OK für das sichere.
- Hinzugefügt: Ludras Zikel in zwei Schritten im Replay: zuerst trifft die Linie, dann der Boden zu beiden Seiten, während die Linie der sichere Ort ist; der Tipp der Warnung sagt es.
- Hinzugefügt: Ludras Cross Lightning und der Expanding Ring nach dem Stampfer im Replay; die Kugeln mit R (rote Raute) und B (blau) markiert.
- Geändert: Replay-Farben: orange, solange eine Mechanik unterwegs ist, rot ab ihrem Treffer; geschätzte Größen gestrichelt.
- Behoben: Objekte einer Mechanik fehlen im Replay nicht mehr, wenn das Spiel ihre ID erneut vergibt.

## 0.99.5

- Behoben: Ludras Replay: Urugugus runde Arena hat 25 m Radius um die Mitte und enthält beide Kugeln; Wing Whack zeigt einen Flügel nach dem anderen mit breiterem sicheren Keil, links beim ersten, rechts beim zweiten; das Bingo-Raster zeigt das sichere Feld blau, wo sich die Gruppe sammelt, und bleibt bis zum Stagger am Boden.

## 0.99.4

- Hinzugefügt: Ludras Replay zeigt die Arena: zentriert, mit markiertem quadratischem Rand und abgedunkelter Leere ringsum.
- Hinzugefügt: Ludras Mechaniken im Replay: Frontal Cleave als 85°-Klauenhieb von der rechten Pranke, die Kugeln in ihren Farben (eine rot, vier blau), Urugugus runde Arena mit rotem Außenbereich und ihren Wirbelstürmen, das Auge auf dem markierten Spieler, das 6×6-Bingo-Raster mit Countdown, der 6 m breite Diagonalstrahl, die Sweeping Waves von den Pranken nacheinander, die beiden Seiten des Wing Attack nacheinander, Zikels Linien einzeln, die Color-Orbs-Teams und die letzten Kreise.
- Hinzugefügt: Treffer, die Spieler einstecken, schweben im Replay rot über ihnen; ein Kampf ohne diese Daten sagt es.
- Behoben: Erlittener Schaden wird dem richtigen Kampf zugeordnet: vorher konnte er in einem anderen Kampf landen und sich über die ganze Sitzung summieren.

## 0.99.3

- Hinzugefügt: Replay neu gestaltet: der Boss mit seinem Porträt (Ludra), ein Ring für seine HP und eine Kerbe für seine Blickrichtung; ein Boss-Feld mit HP, aktuellem Ziel und laufendem Zauber; Spuren hinter allen, eine Linie zum Ziel des Bosses und seine großen Treffer schwebend darüber.
- Hinzugefügt: Replay-Steuerung: Geschwindigkeiten von 0,25× bis 4×, Leertaste, Pfeiltasten, Pos1 und Ende sowie Ziehen im Diagramm, um sich durch den Kampf zu bewegen.
- Hinzugefügt: Replay-Felder: Schaden, durchschnittliche DPS und erlittener Schaden der Gruppe zu diesem Zeitpunkt, die letzten Ereignisse (Zauber des Bosses, Tode, Rückkehr, Kill) und vier Ansichten: gestapelte DPS pro Spieler, Gesundheit (HP des Bosses und wer lebte), Build und erlittener Schaden pro Spieler und Fähigkeit.
- Hinzugefügt: Bosskämpfe zeichnen jetzt die HP des Bosses und jeden Treffer auf, den die Spieler einstecken, für das Replay (bleibt auf deinem PC). Bei älteren Kämpfen werden die HP des Bosses aus dem verursachten Schaden geschätzt.
- Behoben: Schaden von Bossen und Monstern wird jetzt gezählt: der Reiter Erlittener Schaden im Bericht und der tödliche Treffer jedes Todes sind ausgefüllt.

## 0.99.2

- Hinzugefügt: Warnungen für Boss-Mechaniken in Sanctuary Ludra (Easy) und Rahu: ein Popup über dem Spiel nennt die kommende Mechanik, sagt, was zu tun ist, und zählt bis zum Treffer herunter; tödliche in Rot mit Signalton. Ludras 10-Minuten-Enrage wird eine Minute vorher angekündigt. An oder aus in den Optionen (Boss-Mechanik-Warnungen).
- Hinzugefügt: Räumliches Replay: die Blickrichtung des Bosses, seine Zauber mit Zauberleiste, seine Gefahrenzonen, Bodenmarkierungen und Mechanik-Objekte, die roten und blauen Teams von Colours und eine Linie von jedem Spieler zum Boss mit der verwendeten Fähigkeit. Ab dieser Version aufgezeichnet; bleibt auf deinem PC.
- Behoben: Bittercold Wind eines Sorcerers erscheint nicht mehr als Dutzende namenlose Zeilen, wenn die Gruppe zwei Sorcerer hat: der Schaden geht an den Sorcerer, der ihn gewirkt hat.

## 0.99.1

- Hinzugefügt: Verlauf: räumliches Replay von Bosskämpfen (Verlauf → Bericht → Replay): die Arena von oben, mit jedem Spieler nach Klasse und dem Boss in Bewegung und den markierten Toden, im Takt der Replay-Zeitleiste. Kämpfe werden ab dieser Version so aufgezeichnet; die Bewegungen bleiben auf deinem PC und werden nie hochgeladen.
- Hinzugefügt: Das räumliche Replay öffnet sich in einem eigenen Fenster, für einen anderen Monitor oder Vollbild (F11).
- Behoben: Sanctuary Ludra (Easy): die Bosse werden als Bosse erkannt, mit ihren Live-HP und Namen in jeder Sprache, und Tode tragen die richtige Zeit.
- Behoben: Ludra: ein Versuch endet, wenn der Boss wieder volle HP hat, damit die Phasen, in denen ihn niemand treffen kann, einen Versuch nicht mehr teilen, und ein Wipe wird nie als Kill gespeichert.
- Behoben: Karte: deine Position springt nicht mehr auf den Boss, wenn du eine Fähigkeit auf ihn wirkst.

## 0.99.0

- Hinzugefügt: Aufgaben: eine Checkliste der täglichen und wöchentlichen Aufgaben aller deiner Charaktere, als Tabelle (Charaktere × Aufgaben) oder als Liste, mit den Widget-Zählern pro Charakter, dem letzten Auslesen jedes Zählers, den Obergrenzen und eigenen Aufgaben, die einen Neustart überdauern.
- Hinzugefügt: Timer-Fenster über dem Spiel (Optionen → Events): das nächste Zeitfenster jedes Events, laufende zuerst mit der verbleibenden Zeit.
- Hinzugefügt: Event-Hinweise: mehrere Vorlaufzeiten pro Event (1, 3, 5 und 10 Minuten), jedes Event auf der Timer-Seite ein- oder ausschaltbar, und ein Popup, das nahe beieinander liegende Events in eine Warteschlange stellt, statt nur das letzte zu zeigen.
- Hinzugefügt: Die Zeiten der Abyss-Bosse folgen der Rückkehr der Server nach der Wartung dieser Woche, sodass eine verspätete Rückkehr die Timer nicht mehr zu früh laufen lässt.
- Hinzugefügt: Feldbosse im Timer: ein Kill, den du gesehen hast, wird von einem vermuteten unterschieden, und eine Vorhersage läuft ein Respawn-Intervall nach der vorhergesagten Zeit ab.
- Hinzugefügt: Meter: DPS der „letzten 5 s“ neben dem Durchschnitt (Einstellungen → DPS-Widget), die Schätzung für den Boss-Kill neben dem Berserk-Timer, „5/8“, wenn das Zeilenlimit Spieler ausblendet, sowie Boss-HP und dein Ping in der Pille (jedes lässt sich ausschalten).
- Hinzugefügt: Meter: Schalter für Gesamt-DPS im kompakten Meter, in DPS, Heilung und Aggro.
- Hinzugefügt: Meter: In einer Streitmacht oder auf einem Schlachtfeld zeigt das Meter deine Seite, mit Anteilen an deren Schaden; es lässt sie los, sobald das Match endet oder du sie verlässt.
- Hinzugefügt: Heilung: Das Spiel sendet pro Heilung nur einen Betrag, daher werden Overheal und Schilde als nicht verfügbar markiert, statt geschätzt zu werden.
- Hinzugefügt: Verlauf: ein chronologisches Replay eines Kampfes (Verlauf → Bericht → Replay).
- Hinzugefügt: Verlauf: Dungeon-Läufe werden gespeichert und bleiben nach einem Neustart unverändert; Nightmare-Läufe werden erkannt.
- Hinzugefügt: Trainer an der Puppe: Ziele (frei, 1, 3 oder 5 Minuten, Schaden), die von selbst enden, dein persönlicher Rekord pro Charakter, Klasse und Ziel sowie die Reihe der Versuche.
- Hinzugefügt: PVP MOD: Kills, Assists, Tode und Abyss-Punkte, „Getötet von“ mit dem Namen des Killers, die Saisonzeile, zwischen Neustarts gespeicherte Sitzungen, Zurücksetzen zum Beenden einer Sitzung und Neue Saison.
- Hinzugefügt: Online-Logs: Kämpfe, die auf den Upload warten, überstehen einen Neustart, und die Sichtbarkeit automatischer und manueller Uploads wird in den Einstellungen festgelegt.
- Hinzugefügt: Black Market: Pets auf MAX anzeigen (immer zuletzt) oder nur die, die du nicht besitzt, sortieren nach Schwierigkeit beim Farmen, Stufe oder Name; „?“, wenn keine Sammlung bekannt ist, statt aller Pets gesperrt.
- Hinzugefügt: Karte und Cube Finder: Dichte Cube- und Monolith-Spots werden bei niedrigem Zoom mit ihrer Anzahl gruppiert (ein Klick zoomt hinein); der Zoom des Cube Finders hält die Spots im Umkreis von 100, 200 oder 400 m im Blick (Optionen).
- Behoben: Gruppe: lange Namen, fehlende Kampfkraft und leere Plätze in der Gruppenliste.
- Behoben: Boss: Nach einem Wipe beginnen Schaden, Heilung und Tode neu, wenn du den Boss erneut ziehst, und der gescheiterte Versuch wird vollständig im Verlauf gespeichert.
- Behoben: Klaw und Hydraulic Press werden nicht mehr als Bosse gezählt.
- Behoben: Pets: Ein Stufenaufstieg eines Pets im Spiel bewegt den Pet-Zähler.
- Behoben: Tägliche und wöchentliche Resets folgen der Uhr deiner Region (Europa 08:00 UTC, Nordamerika 09:00 New Yorker Zeit); der Login mit einem Alt überschreibt die Zähler des vorherigen Charakters nicht mehr.
- Behoben: Ein Tod durch ein Monster wird nicht mehr als PvP-Tod gezählt.
- Behoben: Aus der App geöffnete Links gehen direkt an deinen Browser.

## 0.5.82

- Behoben: Meter, Karte und Cube Finder: War der Meter vor dem Spiel geöffnet, konnte ein großer Download auf dem PC den Meter statt des Spiels erfassen; der Meter blieb leer und die Karte ohne deine Position bis zum Neustart. Der Meter ignoriert jetzt Webverkehr und lässt eine Verbindung, die nicht das Spiel ist, innerhalb von 2 Minuten los.
- Behoben: Widget-Zähler (Daily Dungeon, Shugo-Schlüssel, Nightmare, Odyle...): Sie werden wieder sofort beim Betreten der Welt geladen, statt leer oder veraltet zu bleiben, bis sich jeder einzeln änderte.
- Behoben: Verlauf: Ein Bosskampf mit einer Pause von 10 Sekunden oder mehr (außer Reichweite, ein Wipe) wird vollständig gespeichert, nicht nur der Teil vor der Pause.

## 0.5.81

- Behoben: Karte → Pets und Pet-Popup: Wird der Meter gestartet oder neu gestartet, während du schon im Spiel bist (ohne Login oder Zonenwechsel: in einem Riss), zählen deine Kills wieder für deinen aktiven Charakter: Pets auf MAX verschwinden wie vorgesehen von der Karte und aus der Pet-Liste, statt bei alten Werten zu bleiben.

## 0.5.80

- Hinzugefügt: Minikarte und Cube Finder: eine Karten-Schaltfläche unten rechts, immer sichtbar, um die Karte von Hand zu wählen; sie folgt weiterhin von selbst der Karte des Spiels. Die Zonenwahl ist nicht mehr im Optionsmenü.
- Hinzugefügt: Karte: Weiß der Meter nicht, auf welcher Karte du bist (Neustart dort, wo du dich nicht teleportieren oder ausloggen kannst), bittet dich ein Hinweis, deine Karte zu wählen.

## 0.5.79

- Behoben: Karte und Cube Finder: Ein versteckter Würfel verschwindet 5 Minuten nach seinem Erscheinen von der Karte, wie im Spiel, statt als roter Punkt zu bleiben.

## 0.5.78

- Behoben: Karte: Startest du den Meter dort neu, wo du dich nicht teleportieren oder ausloggen kannst (die Elyos-Seite eines Risses), merkt sich die Karte eine Stunde lang, wo du warst, und deine Position erscheint auf der geöffneten Karte.
- Behoben: Pet-Popup: Nach einem Neustart des Meters im Spiel zeigen die Kills deiner Sammlungs-Pets wieder ihre Karte, ohne zur Charakterauswahl zurückzukehren.

## 0.5.77

- Hinzugefügt: Dungeon → Sanctuary: der Event-Raid Corroded Decontamination Facility (bis 16. Dezember): Stufe 45, Gegenstandsstufe 2.100, 10 Spieler, 7 Durchgänge pro Woche, 10.000 Corroded Coin einmal pro Woche, Reset am Mittwoch, mit seinen Bossen.
- Hinzugefügt: Sechs neue Special-Begleiter aus dem Shop: Babymeow, Prissypaws, Azure Flame Kumiho, Glossy Pink Puppy, Little Ghost und Pumpkin Carriage, in den Begleiterlisten, auf der Karte und im Schwarzmarkt-Panel.
- Behoben: Special-Begleiter zeigen jetzt, woher sie wirklich kommen: aus dem Shop für 16,99 €, Wandering Merchant Lugi für 3.600 Shugo-Token.

## 0.5.76

- Behoben: Karte → Begleiter: Ein ausgewählter Begleiter, der Stufe 3 erreicht, verschwindet jetzt auch aus der Auswahlliste oben im Panel, nicht nur von der Karte – du musst ihn nicht mehr von Hand schließen.

## 0.5.75

- Behoben: Karte → Begleiter und das Schwarzmarkt-Panel: Jedes Monster führt jetzt zu dem Begleiter, dessen Seele es wirklich fallen lässt. Ähnlich aussehende Varianten wurden verwechselt: Aberrant Odyle Spider zeigte Fundorte, kommt aber nur aus Kisten; seine Monster geben Mutated Aberrant Odyle Spider.
- Behoben: Begleiter, die kein Monster fallen lässt, zeigen jetzt "Nur Kisten oder Schwarzmarkt" statt "Quelle unbekannt", und 27 Begleiter nennen auch Chaotic Middle Reshanta, wo ihre Monster leben.

## 0.5.74

- Hinzugefügt: PVP MOD (Optionen → Fenster): deine PvP-Kills, die Abyss-Punkte jedes Kills oder Assists, dein Abyss-Rang, deine Rangpunkte, dein Platz in der Rangliste deiner Klasse und wie viele Rangpunkte dir zum nächsten Rang fehlen (öffne das Rangfenster im Spiel, um Platz und Ziel zu aktualisieren).
- Hinzugefügt: Karte → Begleiter und das Schwarzmarkt-Panel zeigen, woher jeder Begleiter kommt: Instanz, Miniboss oder Elite, Elyos-Seite, Asmodier-Seite oder Abyss. In einer Instanz stehen ihre Begleiter oben, markiert mit "Du bist hier".
- Behoben: Das Schwarzmarkt-Panel öffnet sich auch, wenn PowerMeter bei bereits laufendem Spiel gestartet wurde, und aktualisiert die Begleiter-Stufen, sobald das Spiel sie sendet.

## 0.5.73

- Geändert: In einer Abyss-Streitmacht oder einer Schlachtfeld-Seite zeigt das Meter deine Streitmacht, deine Gruppe und dich, nicht mehr die Fremden am selben Boss. Die Anteile beziehen sich auf den Schaden deiner Streitmacht.
- Behoben: Beschwörungen (Geister des Spiritmasters und andere) wurden in vollen Abyss-Kämpfen als Zahl statt mit dem Namen ihres Besitzers angezeigt.

## 0.5.72

- Behoben: Karte → Pets: „Alle fehlenden Pets zeigen“ filtert auch die Pet-Liste und blendet Pets auf MAX aus; der Schalter bleibt auch mit gewählten Pets sichtbar.

## 0.5.71

- Behoben: PvP auf Schlachtfeldern: Der Schaden deiner Seite am Gegner zählt wieder (er wurde als Heilung gewertet und das Meter zeigte nur dich).

## 0.5.70

- Geändert: Das Meter verschwindet nur noch, wenn du das Spielmenü mit Esc öffnest (und im Schwarzmarkt), nicht mehr jedes Mal, wenn du die Maus freigibst: Mit freier Maus kannst du das Meter anklicken. Im Aktionsmodus kommt es zurück.

## 0.5.69

- Hinzugefügt: Die Event-Hinweiskarte lässt sich überallhin ziehen und behält ihren Platz.
- Behoben: Der Meter verschwindet jetzt wirklich, solange das Spiel den Mauszeiger über ihm zeigt (Esc, Menüs, Tasche, Schwarzmarkt), und kehrt im Aktionsmodus zurück.
- Behoben: Das × des Meters und „DPS-Meter starten“ im Dashboard schlagen nicht mehr mit „overlay window not found“ fehl; Alt+F4 kann den Meter nicht mehr zerstören.
- Behoben: Odyle und die anderen Zähler laden sofort beim Betreten der Welt, auch wenn das Spiel nach PowerMeter gestartet wurde.
- Behoben: Weitere Skill-Icons korrigiert: Theosteine, Kantor-Skills, Comrade in Arms, Ausweichen der Zauberin, Earth Punishment.

## 0.5.68

- Hinzugefügt: Kompakter Meter: Größe von Namen, Zahlen und Spaltentiteln wählen (100-130 %) und jeweils fett darstellen (Optionen → Meter). Der Meter behält seine Größe.
- Hinzugefügt: Deine Kampfkraft (CP) neben dem Namen deines Charakters oben im Meter, auch solo (abschaltbar unter Optionen → Elemente).
- Hinzugefügt: Schwarzmarkt-Pets: eine ×-Schaltfläche schließt das Panel ohne Kauf.
- Hinzugefügt: Der Meter weicht aus, solange das Spiel den Mauszeiger über ihm zeigt (Esc, Menüs, Tasche, Schwarzmarkt), und kehrt im Aktionsmodus zurück. Ein Meter auf einem anderen Bildschirm bleibt. Schalter in den Optionen.
- Geändert: Kompakter Meter: DPS ist der hervorgehobene Wert, vor dem Gesamtschaden; die Spalte heißt „DPS“ statt „/s“.
- Geändert: Der Hintergrund „Soft“ ist jetzt deutlich durchscheinend, anders als „Voll“.
- Behoben: Deine Tode werden wieder gezählt.
- Behoben: Fehlende Skill-Icons (grauer Stab) in der Spieleraufschlüsselung.
- Behoben: Die Spieleraufschlüsselung wächst bei vielen Skills nicht mehr über den Bildschirm: die Liste scrollt.

## 0.5.67

- Hinzugefügt: Meter: Kampfkraft-Abzeichen (CP) neben jedem Spieler (abschaltbar unter Optionen → Elemente).
- Hinzugefügt: Ein Gruppenmitglied als "#Nummer": Zeile anklicken und aus den Gruppennamen wählen, wer es ist. Das Meter erkennt Gruppenmitglieder auch öfter, wenn um dich herum andere kämpfen.
- Hinzugefügt: Kampfverlauf: das Details-Fenster listet die Tode des Kampfes (Minute, Spieler, wodurch).
- Hinzugefügt: Meine Charaktere: jede Karte zeigt Klasse, Stufe, CP, GS, "Jetzt im Spiel" und die Zähler des Charakters (Odyle mit Balken). Ein gespielter Charakter, der fehlt, wird jetzt selbst hinzugefügt.
- Geändert: Trainingspuppe: ein Gruppentest ist jetzt ein einziger Kampf mit allen Spielern, zum Vergleichen.
- Geändert: Event-Hinweise: eine kleine Karte unten rechts, die bis zum Eventstart bleibt.
- Geändert: Das Meter blendet sich aus, solange der Schwarzmarkt offen ist, und kommt beim Verlassen zurück.
- Behoben: Der Charakterwechsel hängt nicht mehr nach zwei Charakteren mit ähnlichen Namen (z. B. Angs und Angx); der richtige wird gewählt.
- Behoben: Fehlende Skill-Symbole im Kampfverlauf und in den Details.
- Behoben: Das Meter folgt jetzt dem gewählten Theme, kompakt und vollständig.
- Behoben: Kompaktes Meter: Zeilen mit Abstand, aufgeräumte Knöpfe am Kampfende, größerer Schließen-Knopf beim Puppentest.

## 0.5.66

- Geändert: Meter: der Einstellungsknopf öffnet jetzt ein schwebendes Optionen-Fenster, das du überall auf den Bildschirm ziehen kannst (es merkt sich die Position). Es enthält alle Meter-Optionen, Zähler, Trainingspuppe, Fenster und Anordnung; das Panel unter dem Meter entfällt. Deine Einstellungen bleiben erhalten.

## 0.5.65

- Hinzugefügt: Event-Hinweise erscheinen jetzt in einer eigenen großen Karte oben in der Bildschirmmitte (wie die Pet-Karte), mit Eventname und Live-Countdown; sie sind nicht mehr im Meter.
- Hinzugefügt: Meter: Klassenfarben auf den Balken und farbige Klassensymbole auch im Kompaktmodus; Skill-Symbole in den Spielerdetails und im Trainingspuppen-Test.
- Geändert: Meter: nur noch ein Einstellungsknopf (unten rechts), der Anpassen öffnet, mit Zählern, Puppe, Fenstersteuerung und Weiteren Einstellungen.
- Geändert: Zähler: standardmäßig nur Odyle; die anderen einzeln in Anpassen einschalten. Sie werden nicht mehr abgeschnitten und überdecken das Meter nicht mehr.
- Behoben: Kompaktes Meter: Statustext nicht mehr abgeschnitten (farbiger Punkt, Details beim Überfahren), besser lesbar auf hellem Hintergrund, aufgeräumte Fehlerkarte, Fensterknöpfe überdecken die Bosszeile nicht mehr, kein farbiger Rahmen bei einem Erfassungsfehler.

## 0.5.64

- Hinzugefügt: Steuerungsfenster über dem Spiel (Knopf im Meter und im Dashboard): DPS-Meter, Verlauf, Karte, Cube Finder, Ping, Event-Hinweise und Zähler ein- oder ausblenden, einen Trainingspuppen-Test starten und mit "Fenster verschieben" Fenster an einem Raster ausrichten (Raster ausblendbar; 8, 16 oder 32 px).
- Hinzugefügt: Kampfverlauf: neuer Tab Tode (wer starb, in welcher Minute und der letzte erlittene Treffer) und eine Leiste "Ansicht für" in jedem Tab, die klar zeigt, wessen Skills, Timeline, Rotation, erlittenen Schaden und Heilung du siehst.
- Hinzugefügt: Kompaktes Meter neu gestaltet, mit Anpassen-Panel: Voreinstellungen, Spalten (gesamt, pro Sekunde, Anteil, Tode), Zeilendichte, sichtbare Spieler, Hintergrund und Balkenfarbe.
- Hinzugefügt: Trainingspuppe: DPS, Crit/Back/Parry/Perfect/Double-Raten und benutzte Skills im selben Fenster, in beiden Meter-Modi; Start über Anpassen oder Steuerung.
- Behoben: Ein Klick auf einen Spieler (oder dich nach einem Puppentest) zeigte leere Details in Alle Mobs und im Puppenmodus: Werte und Skills werden jetzt angezeigt.
- Behoben: Die Trainingspuppe verpasste manchmal Treffer: eine Puppe, die beim Start von PowerMeter schon sichtbar war, zählt jetzt.
- Behoben: Mit einem Charakter eines anderen Steam-Kontos blieben Name und Klasse des vorherigen Charakters im Meter und im Dashboard: sie folgen jetzt dem Charakter, den das Spiel meldet.
- Behoben: Meter: der Timer überdeckt den AGGRO-Tab nicht mehr, der Statustext wird nicht mehr abgeschnitten, kein doppelter Timer und kein leerer Raum unter den Zeilen; der Anteil in % hängt nicht mehr von der Zahl sichtbarer Spieler ab; etwas rundere Ecken.

## 0.5.63

- Behoben: Haustiere: Jede Stufe hat jetzt ihr eigenes Ziel, 5 Seelen zum Freischalten, 25 für Stufe 2 und 75 für Stufe 3 (insgesamt 105). Haustiere auf Stufe 1 zählen jetzt x/25 und steigen beim richtigen Kill auf Stufe 2, statt immer bis 75 zu zählen.

## 0.5.62

- Behoben: Schwarzmarkt-Haustiere: Das Fenster bleibt jetzt offen, solange du im Laden bist, und schließt sich 5 Sekunden nachdem du zurück im Spiel bist (der Mauszeiger ist wieder ausgeblendet). Es schließt sich nicht mehr 15 Sekunden nach dem letzten Reiter.

## 0.5.61

- Hinzugefügt: Paketprotokoll (Einstellungen): wenn aktiv, werden auch die anderen Verbindungen des Spiels protokolliert, nicht nur die Kampfverbindung. Es hilft herauszufinden, was das Spiel beim Schließen des Schwarzmarkts sendet.

## 0.5.60

- Behoben: Weltkarte: Pets werden jetzt auch im Abyss gefunden. Chaotic Lower Reshanta zeigt die Fundorte seiner Pet-Monster, und die neue Karte Chaotic Upper Reshanta kommt mit ihren Pets, deiner Position und dem Folgen-Modus hinzu. Auch in Verteron und Altgard werden einige Pet-Monster mehr angezeigt.

## 0.5.59

- Geändert: Pets im Schwarzmarkt: Wie das Pet-Popup erscheint das Fenster erst, wenn das Spiel deine Sammlung gesendet hat (beim Login, Teleport oder Zonenwechsel), damit Stufen und Zähler immer die des Spiels sind.

## 0.5.58

- Behoben: Pet-Popup: Wurde PowerMeter erst nach dem Betreten des Spiels gestartet, konnte die Zählung falsch sein (alte Sammlung oder die eines anderen Charakters), zu früh MAX zeigen und dann neu zählen. Jetzt wartet es auf die Sammlung des Spiels, die beim Login und bei jedem Teleport oder Zonenwechsel kommt, und zählt immer von dort.

## 0.5.57

- Neu: Pets im Schwarzmarkt: Das Fenster lässt sich am Titel verschieben und bleibt dort, wo du es hinstellst.
- Geändert: Pets im Schwarzmarkt: Die Stufenpunkte haben die Farbe der Pet-Kategorie (Cogni blau, Feral rot, Natur grün, Varian gold, Spezial türkis), und das Fenster schließt sich 15 Sekunden nach dem zuletzt geöffneten Tab oder dem letzten Kauf.

## 0.5.56

- Behoben: Pets im Schwarzmarkt: Als Ausverkauft markierte Pets werden nicht mehr angezeigt, auch wenn du sie vor dem Start von PowerMeter gekauft hast.
- Geändert: Pets im Schwarzmarkt: Das Fenster schließt sich 30 Sekunden nach dem zuletzt geöffneten Tab oder dem letzten Kauf (vorher 60). Das Spiel meldet nicht, wann der Laden geschlossen wird.

## 0.5.55

- Neu: Pets im Schwarzmarkt: Wenn du den Schwarzmarkt öffnest, listet ein Fenster unter dem Pet-Popup die angebotenen Pets, die noch nicht MAX sind, mit Stufe und Fortschritt (z. B. ●●○ 12/75), die, die du noch nicht hast, und die Markierung „Schwer zu farmen“ für Pets, die auf der Karte selten sind oder nur von Bossen, Dungeons und Events kommen. Ein gekauftes Pet verschwindet aus der Liste. Abschalten unter Einstellungen > DPS-Widget > Pets im Schwarzmarkt.

## 0.5.54

- Neu: Pet-Popup: Jeder Kill, der für ein Pet der Sammlung zählt, zeigt oben auf dem Bildschirm eine kleine Karte mit Symbol, Name und Fortschritt (z. B. 45/75 oder MAX). Klicks gehen hindurch und das Spiel verliert nie den Fokus. Abschalten unter Einstellungen > DPS-Widget > Pet-Popup.

## 0.5.53

- Neu: Builder: Der Tab Flügel funktioniert: Wähle Flügel deiner Fraktion und die Verzauberungsstufe (+0 bis Maximum); ihre Werte zählen zum Build.
- Neu: Builder: Der Tab Titel (vorher „Erfolge“) listet alle Titel nach Kategorie mit Suche und Gradfilter: Werte beim Ausrüsten, Bonus für den Besitz und wie man ihn erhält. Die Werte des ausgerüsteten Titels zählen zum Build.

## 0.5.52

- Neu: Startseite: Die News-Karte zeigt die neuesten offiziellen Ankündigungen und Patchnotes von AION 2; ein Klick öffnet sie im Browser.
- Neu: Dungeons: ein Tab Hard mit der Hard-Stufe jedes Expeditions-Dungeons, ein Tab Transzendenz mit Deus Research Base und Shattered Arkanis und ihren vier Stufen und ein Tab Sanctuary mit dem Raid Abyssal Forge: Ludra (Normal und Hard, 10 Spieler, 1 Eintritt pro Woche). Deus Research Base und Shattered Arkanis stehen auch unter Erkundung.
- Behoben: Timer: Die Eventzeiten entsprechen den europäischen Servern: Artifact Siege und die Executors am Donnerstag und Samstag (21:10 und 21:40), Argo, the Spirit King täglich um 10:30 und 22:30, die richtige Dauer für Bosse, Belagerungen, Dimensional Invasion und Arena of Tactics, und die Resets verschieben sich nicht mehr mit der Sommerzeit.

## 0.5.51

- Behoben: Startseite, letzte Kämpfe: Ergebnis (Besiegt / Nicht besiegt) und Gruppen-DPS erscheinen statt eines Strichs; beim Überfahren des Ergebnisses steht, was es bedeutet. Die Spalte Position entfällt.
- Behoben: Startseite: Die News-Karte sagt nicht mehr, dass sie nach dem Start von Aion 2 kommt.
- Behoben: Timer: Eine Event-Regel ohne angegebene Minuten friert die App nicht mehr ein.
- Geändert: Startseite, Charaktere und Builder: Die Kampfkraft ist die aktuelle aus dem Spiel, nicht mehr die höchste je erreichte; sie sinkt also, wenn du ein Teil ablegst.

## 0.5.50

- Neu: Einstellungen > Allgemein: Mit Windows starten funktioniert. PowerMeter startet mit dem PC, läuft also schon beim Betreten des Spiels, und die Zähler des Widgets aktualisieren sich ohne Aus- und Einloggen.

## 0.5.49

- Geändert: Minikarte und Cube Finder blenden sich in Spielmenüs nur aus, wenn sie über dem Spiel liegen; auf einem anderen Monitor bleiben sie sichtbar, statt bei jedem freien Mauszeiger zu blinken.

## 0.5.48

- Neu: DPS-Widget: der Nightmare-Zähler kommt dazu (Nightmare, täglicher Dungeon, Beritra, Shugo, Odyle), und jeder Zähler hat ein neues, schärferes Symbol.

## 0.5.47

- Geändert: DPS-Widget: der Zähler des täglichen Dungeons hat sein eigenes Symbol aus dem Spiel.

## 0.5.46

- Behoben: DPS-Widget, kompakt und Interface: die Zähler für Eintritte und Schlüssel sind immer sichtbar, mit einem Strich, bis das Spiel sie sendet; die zuletzt gelesenen Werte eines Charakters erscheinen sofort, noch vor dem nächsten Login.

## 0.5.45

- Neu: Minikarte: dein Punkt bewegt sich fast in Echtzeit: er fragt die Position 4-mal pro Sekunde ab und gleitet zum neuen Ort, die Karte gleitet beim Folgen mit. Auf dem Reittier hält er jetzt mit; im Flug sendet das Spiel die Position nur beim Start und bei der Landung.
- Neu: Minikarte und Cube Finder, Optionen: der Zoom-Regler legt fest, wie nah die Minikarte dir folgt, du bleibst in der Mitte.
- Neu: DPS-Widget: Beritra-Schlüssel kommen zu den Zählern, und jeder Zähler hat das Symbol aus dem Spiel (Dungeon, Beritra, Shugo, Odyle).
- Behoben: DPS-Widget, Interface-Modus: Zähler und Charakterleiste liegen nicht mehr unter dem Timer; das Fenster wächst auch, wenn die obere Zeile erscheint.

## 0.5.44

- Neu: DPS-Widget: Eintritte des täglichen Dungeons, Shugo-Festival-Schlüssel und Odyle wie im Spiel (Basis (+aufgeladen) / Maximum), neben deinem Charakter und im kompakten Modus in der rechten Spalte. Sie aktualisieren sich beim Einloggen, beim Charakterwechsel und wenn du einen verbrauchst.
- Neu: Minikarte und Cube Finder blenden sich aus, solange ein Spielmenü offen ist (Tasche, Karte, Menüs: wenn Aion 2 den Mauszeiger zeigt), und kommen beim Schließen zurück. Optionen, In Spielmenüs ausblenden: schalte es aus, wenn du mit immer freiem Zeiger spielst (Aion-1-Steuerung).

## 0.5.43

- Geändert: DPS-Widget, kompakter Modus: neues dreispaltiges Layout. Ping, DPS/HEAL/AGGRO, Einstellungen und Minimieren links in einer Spalte; in der Mitte Ziel, Spieler und ihr DPS mit dem Anteil darunter; unten der Gesamt-DPS; rechts eine Spalte für die Zähler von Eintritten und Schlüsseln.

## 0.5.42

- Geändert: Welt, Cube Finder: der Menüeintrag öffnet direkt das Cube-Finder-Widget (die Dashboard-Seite war eine Kopie der Karte).
- Behoben: Cube-Finder-Widget: Vollbild funktioniert (es kam ein Berechtigungsfehler).
- Behoben: Minikarte und Cube Finder öffnen quadratisch wie die Karte, ohne leeren Streifen.
- Behoben: DPS-Widget, kompakter Modus: der Charaktername in der oberen Zeile ist ganz lesbar; der Ereignishinweis bricht daneben um.

## 0.5.41

- Neu: Welt, Cube Finder: die Karte nur mit versteckten Würfeln, Teleportern und Dörfern, mit eigenen Einstellungen und einer Schaltfläche, um sie als Widget über dem Spiel zu öffnen.
- Geändert: Minikarte: neues Aussehen. Der Kompass für versteckte Würfel sitzt oben links auf der Karte (Richtung, Entfernung, Höhe), die Schaltfläche Nächster Würfel in der Symbolspalte.
- Geändert: Minikarte: eine neue Schaltfläche Optionen enthält die Sperre, die Deckkraft von Karte, Symbolen und Kompass und die Kartenwahl; gezoomt wird nur mit dem Mausrad.
- Geändert: Karte: die Schaltfläche des Würfel-Guides ist weg; der Guide ist jetzt der Kompass der Minikarte und von Cube Finder.
- Neu: DPS-Widget: eine Zeile über der Kopfleiste zeigt den aktiven Charakter, und der Ereignishinweis steht jetzt dort, rot und blinkend bis zum Start des Ereignisses.
- Entfernt: DPS-Widget: das Diagramm DPS im Zeitverlauf, für ein kompakteres Widget.

## 0.5.40

- Behoben: Timer und Widget-Hinweise: Die Reshanta-Bosse folgen dem EU-Zeitplan: Watcher Kaira alle 3 Stunden ab 01:00, Guardian Lord Nahma Sonntag und Freitag 21:10, die Executors Tamasa, Argo und Kaira Montag, Donnerstag und Samstag 21:40 (sie lagen 7 Stunden daneben). Artifact Siege um 21:00, neu ist die Arena of Tactics (11:00 und 19:00).
- Behoben: DPS-Widget: Ein Hinweis mit zwei gleichzeitig startenden Events bricht um, statt die Namen abzuschneiden.

## 0.5.39

- Behoben: Timer, Tab Alle: Das Shugo Festival erscheint mit jedem Spacetime Rift, mit dem es beginnt (bisher nur zu seiner nächsten Stunde, sodass die Rifts allein wirkten), und gleichzeitig startende Events stehen zusammen, die Uhrzeit nur einmal.

## 0.5.38

- Neu: Timer: Dimensional Invasion (jede Stunde um halb), die Artifact Siege in einem neuen Tab Belagerungen und Executor Kaira.
- Behoben: Timer und Widget-Hinweise: Die Eventzeiten folgen der Uhr der EU-Server auch bei der Zeitumstellung; seit dem 25. Oktober lagen sie eine Stunde zu früh.

## 0.5.37

- Neu: Minikarte: Ein gerade erschienener versteckter Würfel leuchtet gelb, einer, der schon da war, feuerrot, beide etwas größer als dein Punkt.
- Geändert: Minikarte: Wenn sie dir folgt, zoomt sie von selbst nah an deine Position; Ziehen oder Herauszoomen pausiert das 10 Sekunden, dann nimmt sie dich wieder auf.
- Behoben: Versteckte Würfel: Ein Würfel verschwindet nicht mehr aus Guide und Minikarte, sobald er außer Sicht ist; er bleibt, bis er wirklich weg ist.
- Behoben: Minikarte: Der Wechsel zur Karte, auf der du bist, funktioniert nach einem Zonenwechsel wieder (Elyos, Asmodier, Abyss).
- Behoben: Ein abgeschnittener Effekt-Eintrag verfälscht deine Position nicht mehr.

## 0.5.36

- Neu: Minikarte: Sie folgt dir und hält deine Position beim Bewegen in der Mitte. Ziehe die Karte, um woanders hinzusehen; die Fadenkreuz-Schaltfläche holt sie zu dir zurück.
- Neu: Würfel-Guide: Du kannst das Fenster von Hand skalieren; die Karte wird mit ihm kleiner oder größer.
- Geändert: Würfel-Guide: Die Entfernung zählt schneller und hält im Kampf mit deiner Position Schritt.

## 0.5.35

- Geändert: Würfel-Guide: Der Kompass bleibt wie die Minikarte des Spiels mit Norden oben; der Pfeil zeigt auf den Würfel, ein Kegel zeigt, wohin deine letzte Fertigkeit gezielt hat.
- Neu: Würfel-Guide: Die Entfernung zählt zum neuen Wert, wenn sich deine Position aktualisiert.
- Neu: Minikarte: Ein gerade erschienener versteckter Würfel pulsiert weiter, damit du ihn sofort siehst.
- Geändert: Würfel-Guide: größeres Fenster und größere Schrift, über dem Spiel leichter lesbar.
- Behoben: Würfel-Guide: Das Fenster öffnet sich nicht mehr zu niedrig und schneidet die Liste und die unteren Zeilen nicht mehr ab.
- Behoben: DPS-Widget im Kompaktmodus: Der Name des Modus steht wieder mittig in seiner Zeile, statt die Linie darüber zu berühren.

## 0.5.34

- Neu: Würfel-Guide: Er listet alle Würfel-Fundorte um dich herum (bis 100 m) mit Entfernung und Richtung, und Pfeile zeigen mit dem Höhenunterschied, ob der Würfel über oder unter dir liegt.
- Neu: Würfel-Guide: Der Kompass dreht sich dorthin, wohin du mit deiner letzten Fertigkeit gezielt hast (das Fadenkreuz des Spiels), so zeigt der Pfeil vorne, links oder hinten; nach einer Minute ohne Fertigkeit steht wieder Norden oben.
- Neu: Deine Position wird viel öfter aktualisiert: auch durch Buffs, Heilungen und jeden Effekt, den du wirkst, Sprints am Boden und Server-Korrekturen. Zauberklassen müssen nicht mehr angreifen, um Guide und Minikarte zu aktualisieren.
- Behoben: Ein Sprint versetzt deinen Punkt auf der Minikarte nicht mehr in die Kartenecke.
- Behoben: DPS-Widget: Ein Boss wird nicht mehr zu einem "PvP"-Kampf mit nur einem Teil der Gruppe (der Boss wurde für die Beschwörung eines anderen Spielers gehalten und der Schaden der anderen ging verloren).

## 0.5.33

- Neu: Würfel-Guide: ein kleines Fenster über dem Spiel, das auf den nächsten versteckten Würfel deiner Karte zeigt, Norden oben, mit der Entfernung. Es aktualisiert sich, wenn du dich teleportierst oder eine Fertigkeit einsetzt (beim bloßen Laufen sendet das Spiel deine Position nicht).
- Neu: Versteckte Würfel: Erscheint ein Würfel in deiner Nähe, zeigt der Guide mit Ton und Aufblinken darauf und die Karte markiert ihn; sobald er geöffnet ist, verschwindet er.
- Neu: Karte: 2.811 Fundorte versteckter Würfel, jeder Ort, an dem ein Würfel erscheinen kann, ersetzen die bisherigen 226.
- Behoben: DPS-Widget: Nach dem Betreten einer neuen Instanz erscheinen Spieler deiner vorherigen Gruppe nicht mehr mit ihren alten Namen oder ihrem Schaden.
- Behoben: DPS-Widget im Kompaktmodus: Die Felder für Kampfende, hochgeladenes Log und Fehler passen wieder ins Fenster, ohne Schaltflächen über dem Rand oder über dem Text.

## 0.5.32

- Neu: Minikarte: Sie wechselt von selbst zur Karte, auf der du bist (Elyos, Asmodier oder Abyss), und deine letzte bekannte Position wird auch im Abyss angezeigt.
- Behoben: Kampfverlauf und Details: Die Feuerwand eines Zauberers erscheint nicht mehr als zusätzlicher namenloser Spieler; ihr Schaden geht an den Zauberer, auch in Kämpfen, die vor diesem Update gespeichert wurden.
- Behoben: DPS-Widget: Eine im Dashboard geänderte Sprache gilt sofort auch im Widget.
- Behoben: Einstellungen: Im PowerMeter-Theme sind ein- und ausgeschaltete Schalter besser zu unterscheiden.
- Geändert: Das alte Einstellungsfeld im DPS-Widget wurde entfernt (alle Optionen sind im Dashboard).

## 0.5.31

- Neu: Minikarte: Ein Punkt zeigt deine letzte bekannte Position auf der Karte deiner Fraktion. Er bewegt sich, wenn du dich teleportierst oder eine Fertigkeit einsetzt (beim reinen Laufen sendet das Spiel deine Position nicht), so siehst du nach einem Kill, ob du an der richtigen Stelle bist.
- Neu: Minikarte: Sie öffnet sich auf der Karte deiner Fraktion (Asmodier oder Elyos), wenn die Fraktion beim Charakter eingestellt ist; eine von Hand gewählte Karte bleibt, bis du einen Charakter der anderen Fraktion spielst.

## 0.5.30

- Behoben: Pets: Ein Pet steigt eine Stufe auf, sobald sein Fortschritt 75 erreicht (Stufe 3 zeigt MAX), statt bei 75/75 stehen zu bleiben.
- Behoben: Pets: Startest du die App, während du schon im Spiel bist, zählt der Fortschritt deine Kills ab der zuletzt gelesenen Sammlung, statt bis zum nächsten Login stillzustehen.
- Entfernt: Einstellungen > DPS-Widget: die Optionen „Skalierung“ und „Sichtbare Spalten“, die nichts bewirkten.

## 0.5.29

- Behoben: Der Ping im DPS-Widget funktioniert: Er wird jetzt direkt an der Verbindung gemessen (dein Paket zum Server und zurück), da sich der Ping des Spiels nicht mehr auslesen lässt.

## 0.5.28

- Behoben: DPS-Widget, kompaktes Layout: Der Name des Modus (etwa „PowerMeter“ oder „Boss Targets“) ist nicht mehr zu groß.
- Behoben: Minikarte und Character Builder, Pets: Die Familiennamen beim Überfahren verschwinden nicht mehr unter den Pet-Karten; der erste Filter heißt in allen Sprachen „ALL“.

## 0.5.27

- Behoben: Pets: Der Fortschritt jedes Pets steigt jetzt mit jedem Monster, das du dafür besiegst, statt beim Wert vom Login zu bleiben.
- Behoben: DPS-Widget: Die Feuerwand eines Zauberers erscheint in einer vollen Gruppe nicht mehr als zusätzlicher namenloser Spieler (#id): Ihr Schaden geht an den Zauberer, der sie gewirkt hat.

## 0.5.26

- Behoben: Der Charakter, den du spielst, wird beim Einloggen und beim Wechsel wieder erkannt: Der Name eines anderen Spielers (etwa eines Fremden in deiner Nähe) konnte als deiner übernommen werden, und Dashboard und Widget folgten ihm.

## 0.5.25

- Behoben: Der Ping im DPS-Widget (Signalbalken, Wert und Farbe des Live-Punkts) funktioniert wieder: Das Spiel misst seinen Ping jetzt anders, daher bekam die App keinen Wert mehr; sie misst ihn nun von deiner Anfrage bis zur Antwort des Servers.

## 0.5.24

- Geändert: Die Sperre des DPS-Widgets und der Minikarte hält das Fenster jetzt nur noch an seinem Platz: Alle Schaltflächen bleiben sichtbar und anklickbar, und Klicks gehen nicht mehr ans Spiel durch. Der Schalter in den Einstellungen und Strg+Alt+L tun dasselbe.
- Neu: DPS-Widget: Das Signal oben links zeigt deinen echten Ping im Spiel, grün mit vollen Balken, orange wenn er steigt und rot wenn er hoch ist, mit dem Wert daneben.
- Geändert: Das DPS-Widget und die Minikarte haben eckige Ecken, im Stil der Symbole des Spiels.
- Behoben: Einstellungen: Der Sperrschalter des DPS-Widgets folgt jetzt der Sperre, wenn du sie im Widget oder per Tastenkürzel änderst.

## 0.5.23

- Geändert: Das DPS-Widget bleibt sichtbar, wenn du das Spiel verlässt (Alt+Tab), statt in die Taskleiste zu wandern. Um es außerhalb des Spiels auszublenden, aktiviere „Meter automatisch ausblenden“ unter Einstellungen > DPS-Widget.

## 0.5.22

- Behoben: Die Minikarte lässt sich wieder verschieben: Seit 0.5.20 blieb sie, wo sie war.

## 0.5.21

- Behoben: Alt+Tab aus dem Spiel lässt die Maus nicht mehr hängen: Bei offener Minikarte verlor die Anwendung, zu der du gewechselt hast, alle anderthalb Sekunden den Fokus an sie.

## 0.5.20

- Behoben: Minikarte: Beim Verschieben rastet sie nicht mehr an Bildschirmrändern oder -ecken ein und wird per Doppelklick nicht mehr maximiert, sie bleibt also, wo du sie hinlegst, auch über der Minikarte des Spiels.
- Behoben: Minikarte: Beim Ändern der Größe behält die Karte Zoom und Mitte, statt wieder die ganze Karte zu zeigen.
- Behoben: Die Minikarte zu benutzen blendet das DPS-Widget nicht mehr aus und lässt die Maus nicht mehr hängen.
- Behoben: Minikarten-Pets: Die Pet-Liste ist kompakt, mit einem kleinen Vorschaubild neben Name und Stufe; die Kartenseite behält die großen Karten.

## 0.5.19

- Neu: Minikarte: Das Karten-Widget ist jetzt eine durchsichtige Minikarte über dem Spiel, im Stil der Minikarte des Spiels, mit Schiebereglern für Kartendeckkraft und Pfaddeckkraft, Seitenschaltflächen (verschieben, Filter, Pets, Vollbild, Zoom) und einer Sperre, die Klicks zum Spiel durchlässt.
- Neu: Minikarten-Filter: Ein Menü „Sammeln“ mit jeder Ressource unter ihrem Spielnamen (Asvata, Calendula, Azpha, Odyle...) und eigenem Symbol und ein Menü „Ebenen“ mit den anderen Markern; beide haben Alle auswählen / Alle abwählen. Die große Karte hat sie auch.
- Neu: Minikarten-Pets: Wähle eine Familie und ein Pet, und seine Monster erscheinen als Punkte auf der Minikarte, mit dem Namen beim Überfahren; abgeschlossene Pets erscheinen nie.
- Neu: Themes: Die Farbthemen des Widgets (PowerMeter, AION2, Asmodian, Elyos, Ember, Frost, Obsidian, Cogni, Fera, Natura, Varian) gestalten jetzt die ganze App, eine Wahl für das Widget, das Dashboard und alle Fenster.
- Neu: Die Einstellungen des DPS-Widgets sind jetzt in der App, unter Einstellungen > DPS-Widget; die Zahnrad-Schaltfläche des Widgets öffnet sie dort.
- Neu: Ereignis-Benachrichtigungen können auch ein Popup am Widget mit dem Ereignis und seinem Countdown zeigen, für 3 bis 30 Sekunden (standardmäßig 8); in den Einstellungen ein- oder ausschaltbar.
- Neu: Character Builder: Jeder Gegenstand zeigt seine Zusatzwerte und Manasteine, aus dem Spiel gelesen, und die Zusatzwerte zählen in den Summen (die wenigen, deren Wert noch nicht sicher ist, werden als #id angezeigt und nicht mitgezählt; Manasteine zeigen nur ihre Stufe, da das Spiel keinen Wert sendet).
- Neu: Character Builder: Arcana-Werte zählen in den Summen, und Hauptwerte (Time, Life, Freedom, Justice, Illusion und die Attribute) fügen ihre abgeleiteten Werte laut Umrechnungstabelle des Spiels hinzu.
- Neu: Character Builder, Pets: Jedes Pet zeigt seine Effekte auf Stufe 1, 2 und 3, und Besessene Effekte zeigt die Sammlungssumme nach Familie neben den Insight-Optionen; die Sammlung zählt jetzt in den Werten.
- Neu: Gear Viewer: Stelle die Verstärkung jedes verglichenen Gegenstands ein und wähle seine Zusatzwerte (oder tippe sie ein), damit der Vergleich der echte ist.
- Behoben: Character Builder: Gegenstandsstufen entsprechen dem Spiel (Basis + Verstärkung + Manasteine).
- Behoben: Character Builder: Im Spiel getragene Arcana werden erkannt und wie die übrige Ausrüstung automatisch eingetragen.

## 0.5.18

- Neu: Karten-Widget: Die interaktive Karte öffnet sich in einem eigenen Fenster über dem Spiel (Schaltfläche auf der Karten-Seite), mit einer Vollbild-Schaltfläche am Widget und auf der Seite (Esc beendet).
- Neu: Kartenebenen fürs Sammeln (Od, Edelsteine, Metalle, Kräuter, Schalentiere, Gemüse, Holz, Beeren) neben den versteckten Würfeln und den anderen Markern, jede einzeln ein- oder ausschaltbar und gemerkt.
- Neu: Karte, Pet-Panel: Wähle Pets (zum Beispiel Kuru Overseer und Kuru Worker), und die Karte zeigt genau, wo ihre Monster sind, mit dem Namen beim Überfahren. Abgeschlossene Pets (Stufe 3) erscheinen nie, du siehst also nur, was dir noch fehlt; "Alle fehlenden Pets anzeigen" legt sie alle auf die Karte.
- Neu: Character Builder, Pets: Jedes Pet zeigt, wo es lebt, und "Auf der Karte zeigen" öffnet das Karten-Widget bei ihm. Die Familiensymbole stammen aus dem Spiel, mit dem Familiennamen beim Überfahren.
- Neu: Character Builder, Pets: Besessene Effekte werden beim Login aus dem Spiel gelesen und in den Werten mitgezählt (24 der Spieloptionen; die wenigen, deren Wert noch nicht sicher ist, fehlen).
- Neu: Character Builder: Ein Gegenstand, den die Spieldaten noch nicht kennen (zum Beispiel Spiritforged Guard), kann einmal aus der Liste identifiziert werden; er wird gemerkt und geteilt, ist also für alle bekannt.
- Behoben: Character Builder: Getragene Arcana werden aus dem Spiel gelesen und in den Werten mitgezählt.
- Behoben: Character Builder: Verstärkung über +15 (+16 bis +20) wird mit ihrer echten Stufe angezeigt und ihre Zusatzboni aufgelistet; wo die veröffentlichten Werte bei +15 enden, wird der +15-Bonus verwendet und das Panel weist darauf hin.
- Behoben: DPS-Widget: Kein zusätzlicher 6. Spieler in einer 5-Spieler-Instanz (Heiler oder Buffer in der Nähe oder derselbe Spieler mit neuer ID nach dem Tod).
- Behoben: DPS-Widget: Ein Spieler, der die ID gewechselt hat (Tod, Reconnect), behält Schaden und Namen, statt bei 0 neu zu starten oder als #id zu erscheinen; ein fehlender Name wird aus der Gruppenliste übernommen.
- Behoben: DPS-Widget: Das Meter setzt sich zwischen zwei Bossen sauber zurück, auch wenn du denselben Boss erneut ziehst oder die Zone wechselst.
- Behoben: PowerMeter zu schließen beendet es jetzt endgültig: Das versteckte Widget läuft nicht mehr im Hintergrund weiter und blockiert den nächsten Start.

## 0.5.17

- Neu: Events, Tab Feldbosse: "Respawns aus deinen Kills". Stirbt ein Feldboss bei laufendem PowerMeter, siehst du, wann er zurückkommt (Kill-Zeit + seine Respawnzeit), mit Countdown und "Sollte da sein", sobald der Timer abläuft. Umfasst die 48 Bosse in Verteron und Altgard; die Respawnzeiten sind geschätzt.

## 0.5.16

- Geändert: Events: Der Tab "Alle" zeigt nur das nächste Shugo-Festival, damit Risse und Bosse nicht mehr unter 24 Zeilen am Tag verschwinden; der Tab Events listet weiterhin alle.

## 0.5.15

- Behoben: Die Größe des Widgets zu ändern skaliert jetzt den ganzen Inhalt (Text, Zeilen, Symbole), nicht nur den Rahmen. Wer die Höhe zieht, bekommt weiterhin Platz für mehr Zeilen.
- Behoben: "Fenster-Deckkraft" und "Deckkraft der Balken" im Einstellungsfenster ändern das Widget jetzt sofort.
- Behoben: "Größe des Zielnamens" ändert auch den Titel, der ohne Boss angezeigt wird.

## 0.5.14

- Behoben: Das Ziehen des Schiebereglers "Größe des Zielnamens" lässt das Meter nicht mehr flackern und den Arbeitsspeicher füllen: Einstellungsfenster und Meter schickten sich gegenseitig den alten und den neuen Wert.
- Geändert: Organizer: Die Seite Timer heißt jetzt Events; die Seiten Shugo-Festival und Raum-Zeit-Riss entfallen (beide sind in Events).

## 0.5.13

- Neu: Timer-Seite neu gestaltet: Countdowns für den nächsten Riss, das nächste Event, den nächsten Feldboss und Reset; Tabs Alle / Riss / Events / Feldbosse / Resets; eine Zeitleiste nach Tagen mit Beginn, Ende und Countdown jedes Zeitfensters.
- Neu: Wähle, wann Event-Hinweise kommen: 1, 3, 5 oder 10 Minuten vorher. Der Hinweis im Widget folgt derselben Einstellung.
- Geändert: Der Event-Ton kommt jetzt nur noch vom Widget und klingelt nie doppelt.

## 0.5.12

- Behoben: Deine eigene Zeile zeigt nach dem automatischen Reset zwischen zwei Bossen keine Nummer (#6653) mehr statt deines Namens: PowerMeter folgt deiner neuen ID, auch wenn das Spiel deinen Namen nicht erneut sendet.
- Behoben: Event-Hinweise: Jeder Shugo und jeder Weltboss bekommt seinen eigenen Hinweis 10 Minuten vorher, auch wenn mehrere im Minutenabstand starten (je eine Zeile); das Schließen eines Hinweises blendet die nächsten nicht mehr aus, und ein fehlgeschlagenes Laden wird nach einer Minute statt nach einer Stunde wiederholt.

## 0.5.11

- Geändert: Widget: Obere Leiste, Boss-Zeile und Fußzeile bleiben deckend; die Deckkraft-Einstellung macht jetzt nur die Spielerliste durchsichtig, damit die Buttons auch über hellem Spielbild lesbar bleiben.

## 0.5.10

- Behoben: Das Widget blieb auf "Nicht verbunden" / "keine Pakete", auch nachdem PowerMeter sich mit dem Spiel verbunden hatte: Es verfolgt die Verbindung jetzt alle paar Sekunden.

## 0.5.9

- Neu: Wenn PowerMeter keine Verbindung zum Spiel bekommt, sagt das Widget warum (keine Pakete von den Netzwerkadaptern, keine Spielpakete, Spielfenster nicht erkannt…), und "Diagnose kopieren" kopiert einen Bericht zum Einfügen in Discord.
- Behoben: WLAN: Netzwerkadapter werden nicht mehr im Promiscuous-Modus geöffnet, der bei vielen WLAN-Treibern gar nichts erfasste.
- Behoben: Netzwerkadapter, die ihre Pakete markieren (Killer und andere Gaming-Adapter), werden jetzt gelesen.
- Behoben: Die Warnung "nicht verbunden" erschien nie: Das Widget hielt "noch kein Port" für einen Port.
- Geändert: Widget: Reset sitzt in der Fußzeile unten links.

## 0.5.8

- Neu: Neu gestaltetes Widget: Tabs DPS / HEAL / AGGRO, Bossname mit HP-Leiste, Ranglisten-Zeilen mit DPS-Leisten in Klassenfarbe. Das Layout Kompakt folgt demselben Stil.
- Geändert: Die Widget-Layouts heißen jetzt nur noch "Oberfläche" und "Kompakt". Die klassischen Layouts wurden entfernt: Wer eines nutzte, wechselt zum passenden neuen Layout.
- Behoben: PowerMeter findet das Spiel auch, wenn sein Fenster anders heißt (zum Beispiel "AION 2"): Es erkennt es am Programm.
- Behoben: Npcap ohne "WinPcap API-compatible mode" funktioniert jetzt; startet Npcap nicht, zeigt das Widget es an.
- Behoben: Netzwerkadapter, die nach dem Start eingeschaltet werden (VPN, ExitLag, WLAN nach dem Standby), werden ohne Neustart erfasst, und das Meter bleibt nicht mehr an einer toten Verbindung hängen.
- Behoben: Weltkarte: Markierungen und Zonengrenzen standen auf dem Kopf (Asmodier-Würfel im Meer). Jetzt liegen sie auf jeder Karte an Land.
- Geändert: Supporter: Die drei Patreon-Pläne schalten alles frei; sie unterscheiden sich nur in Abrechnungszeitraum und Rabatt.

## 0.5.7

- Neu: Charakter-Builder: Tab Haustier: deine Haustier-Sammlung wie im Haustier-Fenster des Spiels (Kategorien, Stufe, Fortschritt x/75, MAX), geöffnet mit "Pets anzeigen". PowerMeter liest sie beim Login aus dem Spiel; du kannst Pets auch von Hand markieren. Die Zählung entspricht dem Spiel (ohne Special-Pets).
- Behoben: Charakter-Builder: Ein getragener Gegenstand, der in den Gegenstandsdaten fehlt (wie der Schild des Klerikers), bleibt in seinem Slot, statt zu verschwinden.
- Behoben: Ein Charakterwechsel im Spiel wechselt jetzt den ganzen Charakter-Tab, Charakter-Builder inklusive, nicht nur die Kopfzeile.

## 0.5.6

- Neu: Kampfbericht: Der Schaden jedes Treffers wird jetzt gespeichert, ein gewählter Zeitraum zeigt also den echten Schaden jeder Fertigkeit statt einer Schätzung (ab den nächsten Kämpfen).
- Neu: Trainer auch im Widget, Compact Beta eingeschlossen: das Zielsymbol in der Fußleiste.
- Neu: Trainer: Die Schaltfläche Neu starten führt Countdown und Zurücksetzen erneut aus.
- Behoben: Dein Charakter wird erkannt, auch wenn PowerMeter startet, während du schon im Spiel bist: keine Nummer mehr statt deines Namens.
- Behoben: Trainer: misst wieder (blieb leer), und das Widget stellt ihn nicht mehr auf PVE zurück.
- Behoben: „Nur mein DPS“ im Widget blendet die anderen Spieler jetzt aus.
- Behoben: Compact-Beta-Widget: Die obere Leiste bleibt beim Darüberfahren lesbar (sie zeigte nur „I“).

## 0.5.4

- Neu: DPS Meter: Trainer-Modus: Countdown 3-2-1, danach nur dein DPS an der Trainingspuppe.
- Neu: Schalter „Nur mein DPS“ in der Fußleiste des Widgets und im DPS Meter: blendet alle anderen aus.
- Neu: Kampfverlauf: Tests an der Trainingspuppe werden als eigene Kämpfe gespeichert, wenige Sekunden nach dem Aufhören.
- Neu: Widget Beta kompakt: animierte DPS-Balken, aufgeräumtere Zeilen und ein Reset-Knopf in der Fußleiste.
- Behoben: Reset macht Gruppenmitglieder nicht mehr zu Nummern: Namen und Klassen bleiben.
- Behoben: Beim Wechsel des Widget-Layouts erscheinen Namen und Klassen sofort, nie eine Nummer.
- Behoben: Classic-Layout und Widget-Verlauf: Klassensymbole fehlten.
- Behoben: Kampfbericht: Ein Klick auf einen Namen wählt diesen Spieler, und der Zeitbereich flackert beim Ziehen nicht mehr.

## 0.5.3

- Neu: Adminpanel direkt in der App: Admins öffnen es in den Einstellungen. Das Web-Panel gibt es nicht mehr.
- Behoben: Gegenstände ohne Symbol (z. B. Wrathful Mind) zeigen es jetzt an, aus den offiziellen Spielsymbolen.
- Behoben: Dungeons: Eroberungskarten sind nicht mehr immer rot: Sie werden mit dem Gear Score deines Charakters freigeschaltet.
- Geändert: Dungeons: Ein Dungeon lässt sich erst öffnen, wenn dein Gear Score ihn freischaltet; gesperrte bleiben zu.

## 0.5.2

- Neu: Admins öffnen das neue Web-Adminpanel über die Supporter-Seite.
- Neu: Ein gesperrtes Konto sieht bei der Anmeldung eine klare Meldung.
- Geändert: Die App sendet ihre Version an den PowerMeter-Server, um zu sehen, welche Versionen genutzt werden.

## 0.5.1

- Geändert: Crafting ist einfacher: der gewählte Gegenstand mit seinen Materialien daneben, darunter nur der nächste Schritt mit seinen Materialien, dann die Tabelle der benötigten und vorhandenen Materialien.
- Geändert: Crafting: die Gegenstandsliste ist breiter und besser lesbar.
- Geändert: Crafting: deine vorhandenen Mengen sind ein Inventar pro Charakter, für alle Gegenstände.

## 0.5.0

- Neu: Handwerk neu gestaltet: Tabs Alchemy, Blacksmithing, Cooking, Armorsmithing und Handicrafting, jeweils mit eigenen Unterkategorien.
- Neu: Handwerksbaum: Wähle einen Gegenstand und sieh seine ganze Kette von der Basis bis zum letzten Schritt, mit allen Materialien; beginne bei einem Zwischengegenstand, um den Rest der Kette zu sehen.
- Neu: Handwerksinventar: Gib die Materialien ein, die du schon hast, und markiere die hergestellten Schritte; sie werden von dem abgezogen, was noch fehlt, und pro Charakter gespeichert.
- Neu: Widget: Tabs DPS, HEAL und AGGRO: Schaden, Heilung und erlittener Schaden jedes Spielers.
- Neu: Widget: Der Kopieren-Button kopiert den Kampf als Bild: Füge es mit Ctrl+V in Discord ein.
- Neu: Builder: dein echter Gear Score und Combat Power, aus dem Spiel gelesen.
- Neu: Dungeons: freigeschaltet durch den Gear Score deines Charakters, mit Anzeige, wie viel für die gesperrten fehlt.
- Neu: Builder: Bereiche Pet, Wings, Pantheon, Achievements und Closet (bald verfügbar).
- Geändert: Der Kampfverlauf (Widget und Dashboard) zeigt die letzten 10 Kämpfe, mit einem Button für 10 weitere.
- Geändert: Widget: Die Tabs Build und Lobby wurden entfernt.
- Behoben: Widget: Der Tabwechsel ändert die Größe des Widgets nicht mehr.

## 0.4.9

- Neu: Rollen: Alle starten als Player mit einer vollen 30-Tage-Testphase (Discord-Login und ein mindestens 8 Monate altes Discord-Konto); danach sind Party, Rotationen und Gear Viewer den Plänen vorbehalten. Die Patreon-Pläne kommen bald.
- Neu: Dungeon-Seite neu gestaltet: Karten für Exploration und Conquest mit Voraussetzungen, Belohnungen und Drops.
- Neu: Builder: Die Skillleiste wird wie im Spiel gezeigt, jedes Set mit den verketteten Skills über jedem Slot (inklusive Stigmata).
- Neu: Widget: Kopieren-Button für den DPS des Kampfes, bereit zum Einfügen in Discord.
- Neu: Widget: Lautstärke des Event-Hinweises in den Einstellungen.
- Neu: Nach einem Charakterwechsel empfiehlt ein Hinweis einen Teleport, um den Charakter zu aktualisieren.
- Behoben: Ein Charakterwechsel wechselt das ganze Profil, Builder und Daevanion eingeschlossen.
- Behoben: Widget-Größe: keine transparenten Ränder mehr, die das Spiel blockieren, Größe wird gespeichert, das minimierte Icon lässt sich ziehen.
- Behoben: Ein bereits installiertes Npcap wird erkannt: keine erneute Installation.
- Behoben: Quests: Die Liste beginnt nicht mehr mit namenlosen Quests.
- Geändert: Paket- und Debug-Logs nur für die Rollen Debugger und Admin.
- Geändert: Rechner und Armory entfernt.
- Geändert: Bedingungen und Datenschutz aktualisiert: Du wirst gebeten, sie erneut zu akzeptieren.

## 0.4.8

- Neu: Builder: Jeder Gott im Daevanion-Tab zeigt sein Brett im Kleinen, mit deinen gewählten Knoten; die Lupe vergrößert es.
- Behoben: Die obere Leiste folgt dem Charakter, zu dem du im Spiel wechselst (der Fenstertitel des Spiels holte den vorherigen zurück).
- Behoben: Builder: Deine Skillleiste wird beim Betreten der Welt gelesen, nicht nur bei Änderungen.
- Behoben: Skill-Datenbank und Daevanion: Jeder Skill zeigt sein Icon.

## 0.4.7

- Neu: Bericht: Inspizieren zeigt die Ausrüstung der anderen Spieler im Kampf (Waffe, Rüstung, Halskette, Ohrringe, mit Verstärkung).
- Neu: Builder: dein Daevanion kommt aus dem Spiel, Punkte pro Gott; klicke auf einen Gott, um seine Daevanion-Skills zu sehen.
- Neu: Builder: der Skills-Tab zeigt deine Skillleiste im Spiel, pro Charakter.
- Neu: Builder: Verstärkungsstufen (+N) werden aus dem Spiel gelesen.
- Neu: Der Event-Hinweis im Widget spielt den Timer-Ton, wenn du ihn eingeschaltet hast.
- Behoben: Widget: „Durchschnittlicher DPS pro Klasse“ zeigt den Kampf im Meter statt fester Zahlen.
- Behoben: Runen und Amulett erscheinen jetzt in der Ausrüstung aus dem Spiel.
- Behoben: Bericht und Skill-Datenbank: Icons für viele weitere Skills (Schaden über Zeit, Theosteine, umbenannte Skills); alle Skills des Spiels sind aufgeführt.
- Behoben: Widget: mehr Abstand zwischen Event-Hinweis und Bossleiste.
- Behoben: Icons von Kantor und Templer in den Farben ihrer Klasse.
- Behoben: Der Schutz eines Waldläufers bleibt im Nebenhand-Slot.

## 0.4.6

- Behoben: Builder: Die Ausrüstung wird beim Betreten der Welt wieder gelesen (ein großes Login-Paket wurde verworfen, die aktuelle Ausrüstung blieb leer).
- Behoben: Die Ausrüstung gehört dem gespielten Charakter: Beim Charakterwechsel landet sie nicht mehr beim vorherigen.
- Behoben: Aus dem Spiel gelesene Ausrüstung zeigt jetzt die Gegenstandssymbole.

## 0.4.5

- Neu: Builder: Deine aktuelle Ausrüstung kommt aus dem Spiel (beim Login und bei jedem Wechsel gelesen), mit Werten und Verstärkungsstufen.
- Neu: Das Widget warnt 10 Minuten vor einem Event (Riss, Weltbosse, Shugo-Festival, Resets) mit Countdown.
- Behoben: Bericht: nur echte Spieler, benannt wie in den Logs; keine grauen Zeilen mit Nummern mehr.
- Behoben: Ein Charakter in deiner Liste wird auch erkannt, wenn sein Name leicht anders geschrieben wurde: keine Aufforderung mehr, ihn neu anzulegen.
- Behoben: Gegenstände: Der Schild erscheint für jede Klasse als Nebenhand.

## 0.4.4

- Neu: Der Meter wechselt den Modus selbst: BOSS beim Boss, PVP gegen Spieler, PVE für alles andere.
- Geändert: TRAIN entfällt: Trainingspuppen zählen als PVE, im Widget und im Dashboard.
- Neu: RESET-Taste immer sichtbar im Widget, neben der Modusauswahl.
- Neu: Boss-Kills werden automatisch hochgeladen (angemeldet, in den Einstellungen abschaltbar); Log-Seiten zeigen nur Charakternamen.
- Neu: Ranglisten (stärkster Treffer, schnellster Kill, Gruppen-DPS) und die besten Spieler jeder Klasse in den Klassenstatistiken.
- Neu: Tab Rotation im Bericht; der Bericht öffnet deinen letzten Boss mit Dungeon und Boss 1/2/3.
- Neu: Verlauf nach Dungeon gruppiert, mit echtem Dungeon-Filter.
- Neu: Der Skill-Planer übernimmt die Skillleiste aus dem Spiel; Passive als Punkte, Stufe 1–20.
- Neu: Builder mit aktueller und gewünschter Ausrüstung und dem Wertunterschied.
- Neu: Gegenstandsfilter (Kategorie, Slot, Grad, Stufe, Handel, Fraktion, Quelle, Klasse); der Gear Viewer kann auswählen, vergleichen und anheften.
- Behoben: Das Widget friert beim Moduswechsel nicht mehr ein, und die STAGGER-Leiste aktualisiert sich auch ohne neuen Schaden.
- Behoben: Verlorene Pakete werden erfasst und die Latenz ist geringer: der Meter folgt dem Kampf in Echtzeit.
- Geändert: Marktplatz entfernt.

## 0.4.3

- Neu: Wenn ein Update verfügbar ist, erscheint beim Öffnen der App ein Fenster mit den Schaltflächen Jetzt aktualisieren und Versionshinweise.

## 0.4.2

- Neu: STAGGER-Leiste unter der HP-Leiste des Bosses im Widget, mit dem echten Wert: sie sinkt mit deinen Treffern und zeigt, wann der Boss gebrochen ist.
- Behoben: Das Widget und seine Einstellungen folgen jetzt der gewählten Sprache (in der installierten App blieben sie auf Englisch).
- Behoben: Täglicher und wöchentlicher Reset um 07:00 UTC, in deiner Ortszeit angezeigt.
- Behoben: Deine eigenen HP mischen sich nicht mehr mit denen der Monster.

## 0.4.1

- Geändert: Neues Design des DPS-Meter-Widgets: größere, leichter klickbare Schaltflächen, klarere Boss-Leiste und Spielerzeilen mit Klassensymbolen.
- Neu: Ansicht des durchschnittlichen DPS pro Klasse im Widget, über die Schaltfläche neben dem Schloss.

## 0.4.0

- Neu: Datenbank: Suche, Gegenstände, NPCs und Monster mit ihren Drops und einer Karte-Schaltfläche, die zeigt, wo sie sind, Quests, Dungeons, Crafting und Skills, mit den Spieldaten.
- Neu: Gear Viewer mit den Spieldaten.
- Neu: Timer: 9 wiederkehrende Events in deiner Ortszeit, mit Countdown und optionalem Ton.
- Neu: Daevanion Planner: die Daevanion-Tafeln des Spiels, wähle die Knoten und sieh die Werte und Skillstufen, die sie geben.
- Neu: Character Builder: Grundwerte, Verstärkungsstufen und eine Schätzung von CP und DPS des Builds.
- Geändert: PowerMeter wird überall als inoffizielles Amateurprojekt für die Aion-2-Community beschrieben.
- Behoben: das Spiel wird zuverlässig erkannt, wenn es über Purple gestartet wird.
- Behoben: DPS und Schaden werden bei sehr starken Mehrfachtreffern nicht mehr negativ.
- Behoben: Heilungen eines Heilers, der im Kampf noch keinen Skill benutzt hat, gehen nicht mehr verloren.
- Behoben: in Meine Charaktere öffnet ein Klick auf einen Charakter direkt seinen Build im Character Builder.
- Behoben: der Character Builder zeigt keine erfundenen Likes und Antworten mehr: ein Build startet bei 0.
- Behoben: die Karte eines Monsters ist nicht mehr leer, und die Karte-Schaltfläche öffnet seine Karte in einem Popup.
- Behoben: Gear Viewer zeigt jedes Teil einmal statt zweimal.
- Behoben: Dungeons listet alle Dungeons, jeden einmal.

## 0.3.9

- Geändert: Nutzungsbedingungen aktualisiert: In Recluta und Daeva sind Datenbank, Gear Viewer, Crafting-Helfer und Rechner enthalten, sobald offizielle Spieldaten verfügbar sind. Du wirst gebeten, die Bedingungen erneut zu akzeptieren.

## 0.3.8

- Entfernt: Datenbank, Gear Viewer, Armory, Daevanion-Planer, Crafting, Rechner und Marktplatz zeigen „Offizielle Daten folgen“, bis offizielle Spieldaten verfügbar sind.
- Entfernt: Der Character Builder behält Skills, Beschreibung und Kommentare; Ausrüstung, Werte, Gear Score und Sammlungen kommen mit offiziellen Daten zurück, und die in deinen Builds gespeicherte Ausrüstung wurde gelöscht.
- Entfernt: Build-Community listet nur noch deine eigenen Builds; Community-Builds, Favoriten und Spawnpunkte auf der Karte sind weg.
- Geändert: Raumzeit-Riss und Shugo-Festival zeigen nur noch von NCSOFT bestätigte Details; das Riss-Portal bleibt 15 Minuten offen.

## 0.3.7

- Geändert: Recluta, Daeva und die kostenlose Testphase gelten auf 1 PC pro Konto, Empyrean auf 2; nach einem Wechsel zu einem Plan mit weniger PCs behalten die zuerst registrierten PCs den Zugang.

## 0.3.6

- Behoben: Die Unterstützer-Seite färbt das Fenster nicht mehr schwarz, wenn das Admin-Panel Nutzer auflistet; schlägt eine Seite fehl, zeigt sie den Fehler mit „Erneut versuchen“ statt eines schwarzen Fensters.

## 0.3.5

- Neu: Monster in einem Dungeon zeigen die Weltkarte mit dem Dungeon-Eingang und einen Link zum Dungeon, und Monster der Illusion-Curtain-Ebene von Verteron erscheinen jetzt auf der Karte von Verteron.

## 0.3.4

- Neu: Unterstützer-Pläne auf Patreon (Recluta 3 €, Daeva 7 €, Empyrean 15 € im Monat). Das Meter und die meisten Tabs bleiben kostenlos; Datenbank, Kampfbericht, Online-Logs und Ranglisten erfordern Recluta, Gruppe und Rotationen, Crafting und Rechner erfordern Daeva. Gesperrte Tabs bleiben im Menü, mit Schloss-Symbol und unscharfer Vorschau.
- Neu: 14 Tage kostenlose Testphase für alles, einmal pro Discord-Konto: melde dich mit Discord an, um sie zu starten.
- Neu: Ein Plan gilt auf bis zu 2 PCs pro Konto (ein PC gibt seinen Platz nach 30 Tagen ohne Nutzung frei), und die kostenlose Testphase gibt es einmal pro Person, gebunden an Discord-Konto und PC.
- Neu: Unterstützer-Seite: dein Plan und woher er kommt, Patreon verknüpfen oder trennen, und die Pläne im Vergleich.
- Neu: Community-Builds zeigt die Builds der Community, mit Filtern nach Klasse, Tag, Region und Suche; öffne einen davon im Character Builder und dupliziere ihn, um ihn dir zu eigen zu machen.
- Neu: Karten von NPCs, Monstern und Dungeons zeigen jetzt eine Minikarte ihres Standorts, und Quest-Karten zeigen, wo sich Questgeber, Ziele, der Abgabe-NPC und der Dungeon befinden. Die Karten von Poeta, Ishalgen, Eltnen und Morheim wurden hinzugefügt.
- Geändert: „Deine Builds" listet nur die Builds auf, die du erstellt oder dupliziert hast; „Gefällt mir" heißt jetzt „Favoriten" und bleibt nach einem Neustart erhalten.
- Geändert: Karten laden nur noch den Teil, den du gerade betrachtest.

## 0.3.3

- Neu: NPCs und Monster in der Datenbank zeigen ihre Spawnpunkte auf der Karte (Auf der Karte zeigen), für Verteron, Altgard und Reshanta.
- Geändert: Der Hauptbuild gilt jetzt pro Charakter statt pro Klasse: Zwei Charaktere derselben Klasse haben getrennte Ausrüstung. Bis ein Charakter seinen eigenen bearbeitet, startet er mit dem bisher geteilten Build.
- Geändert: Die Karten in Meine Charaktere zeigen den Gear Score des Hauptbuilds (vorhanden / Ziel, dieselben Zahlen wie im Character Builder) statt des immer leeren CP; auch die obere Leiste zeigt ihn nicht mehr.
- Behoben: Ein über die Charakterkarte geöffneter Build nutzt Arcana und Daevanion dieses Charakters, nicht die des aktiven.

## 0.3.2

- Behoben: In Meine Charaktere öffnet die ganze Charakterkarte seinen Build (vorher nur der Name, ohne sichtbaren Hinweis).
- Behoben: Das Meter folgt dem Charakter, den du tatsächlich spielst, und liest ihn aus dem Spiel; einen Charakter in Meine Charaktere aktiv zu setzen ändert nicht mehr, wen das Meter erfasst.

## 0.3.1

- Neu: Bevor du startest: Die vollständigen Nutzungsbedingungen und die Datenschutzerklärung (Englisch, Italienisch, Deutsch, Französisch, Spanisch, Portugiesisch, Russisch) müssen akzeptiert werden, bevor PowerMeter Kampfdaten liest. Bestehende Nutzer akzeptieren sie einmal beim nächsten Start.
- Geändert: „Widget öffnen“ heißt jetzt „DPSMeter starten“.
- Geändert: Die Meter-Modi erscheinen als BOSS, TRAIN, PVE, PVP in dieser Reihenfolge im Meter, im Kampfverlauf und in den Einstellungen.
- Geändert: Ein Klick auf den Namen eines Charakters in Meine Charaktere öffnet seinen Build, ohne den aktiven Charakter zu wechseln.
- Geändert: Das Update-Fenster gruppiert die Versionshinweise nach Art (neu, geändert, behoben) und ist übersichtlicher.
- Behoben: Der Gear Viewer zeigte die meisten Teile doppelt an (derselbe Gegenstand existiert einmal pro Fraktion); jetzt erscheint jedes Teil nur einmal.
- Behoben: Der Build-Kopf zeigte Platzhalter für Likes und Kommentare statt der echten Likes des Builds.

## 0.3.0

- Neu: Online-Logs: deine hochgeladenen Kämpfe mit Link, änderbarer Sichtbarkeit (öffentlich, nicht gelistet, privat), Aufrufen, Ranglistenplatz und Löschen.
- Neu: Klassenstatistiken: durchschnittlicher DPS pro Klasse an jedem Boss, meistgespielte Klassen und wöchentlicher Verlauf, aus den öffentlichen Logs der Community. Derselbe Kampf, von mehreren Gruppenmitgliedern hochgeladen, zählt nur einmal.
- Neu: Ausrüstungsansicht: alle Ausrüstungsteile mit Filtern, Suche und sortierbaren Werten. Wähle Gegenstände aus, um sie oben anzuheften oder nebeneinander zu vergleichen, mit grünem Pfeil beim besten und rotem beim schlechtesten Wert.
- Neu: Armory: Charaktere nach Region, Fraktion, Server und Klasse suchen, beliebte Profile, Ranglisten und das vollständige Charakterblatt sehen (EU/NA, sobald verfügbar).
- Neu: Shugo-Festival: Live-Countdown bis zur nächsten Runde, ihre Minispiele, kommende Runden und ein Festival-Shop-Planer mit den noch fehlenden Marken.
- Neu: Raumzeit-Riss: Countdowns für Portal und Riss, der 24-Stunden-Plan und die Route für deine Fraktion.
- Neu: Rechner: Werte und Gear Score eines Teils zwischen zwei Verbesserungsstufen mit Seelenprägungs-Qualität, Boni der Primärwerte und Splendent-Chancen eines Rezepts.
- Neu: Marktplatz (ersetzt die Einkaufsliste): Gegenstandssuche und Beobachtungsliste; Preise, Verläufe und Marktstatistiken erscheinen, sobald es eine Marktdatenquelle für EU/NA gibt.
- Neu: Handwerk Schritt für Schritt: jeder Schritt zeigt den genauen verwendeten Gegenstand, die Ergebnisse Normal und Splendent und welches der nächste Schritt braucht; auf der letzten Stufe wählst du zwischen Aufwerten des normalen Teils und Herstellen bis Splendent.
- Geändert: Flow Map wird durch das Shugo-Festival ersetzt; Online-Logs und Klassenstatistiken erklären, wofür sie da sind.
- Behoben: Flügel, Titel und Begleiter in der Datenbank zeigen ihre Boni.

## 0.2.14

- Neu: PvE-Tab im Meter für das Farmen von Mobs. Der Schaden summiert sich über alle getroffenen Mobs, auch nach ihrem Tod, und wird nach 5 Minuten ohne Mob-Treffer, beim Zonenwechsel oder mit Zurücksetzen gelöscht.
- Neu: Boss, PvE, Train und PvP sind getrennt: jeder Treffer zählt nur im Tab seines Zieltyps. Das Widget zeigt immer, was es aufzeichnet (Typ und Zielname), und gespeicherte Kämpfe landen in ihrem Tab, mit einem Modusfilter im Kampfverlauf.
- Neu: Erhaltene Heilung pro Spieler (eigene und von anderen) und Aggro (von Mobs erlittene Treffer; Templer und Gladiator als TANK markiert; eine als solche gekennzeichnete Schätzung, bis Mobs jemanden getroffen haben).
- Neu: Handwerk: alle herstellbaren Gegenstände mit Waffen zuerst, die Aufwertungskette von der ersten bis zur letzten Stufe, der Rezeptbaum und die Materialien für die gewählte Menge mit Vorhanden und Fehlend, gespeichert.
- Geändert: Schaden wird überall vollständig angezeigt (Widget, Detailfenster, Meter und Bericht im Dashboard), keine K/M-Rundung mehr.
- Behoben: Das Meter hört nicht mehr auf zu zählen, wenn sich ein Mob bewegt (er wurde für einen Spieler gehalten), und der Boss-Tab zeigt nur Bosse.
- Behoben: Das Sperren des Widgets leert die Spielerliste nicht mehr; Build und Lobby bleiben im gesperrten Zustand sichtbar.
- Behoben: Das Widget zeigt die Symbole des gespeicherten Builds, auch nach dem Erstellen oder Umbenennen.
- Behoben: Hochladen im Widget lädt den gerade beendeten Kampf hoch, bittet bei Bedarf um Anmeldung mit Discord und meldet, wenn ein Trainingskampf nicht hochgeladen werden kann.

## 0.2.13

- Neu: Charaktere haben eine Fraktion (Elyos oder Asmodier). Wähle sie beim Hinzufügen eines Charakters oder auf der Karte eines bestehenden; sie erscheint auf der Startseite und im Character Builder.
- Neu: Der Kampfbericht zeigt deine gespeicherten Kämpfe: Versuche am selben Boss, Übersicht, Fertigkeiten, DPS-Diagramm, Zeitleiste, erlittener Schaden, Heilung und Vergleichen. Ein Klick auf einen Kampf im Kampfverlauf oder auf der Startseite öffnet ihn im Bericht.
- Neu: Exportieren im Kampfbericht speichert den ganzen Kampf, sodass er über Kampfverlauf → Hochladen → Aus Datei wieder geladen werden kann.
- Neu: Die Gruppenanalyse zeigt Spieler, Fertigkeiten und Eröffnungsrotationen deines letzten Kampfes.
- Geändert: Alle Beispieldaten wurden vor dem Start entfernt. Seiten, die noch nichts anzuzeigen haben (Ranglisten, Community-Builds, Kommentare, News, Aktivitäten, Heilung und Aggro im Meter, Widget-Lobby), zeigen einen leeren Zustand.
- Geändert: Teilen liefert nur noch einen echten Link, sobald der Kampf aus dem Kampfverlauf hochgeladen wurde.
- Geändert: Noch nicht verfügbare Einstellungen werden deaktiviert und mit "Demnächst verfügbar" angezeigt.
- Behoben: Die in früheren Versionen gespeicherte Ausrüstung deines Haupt-Builds bleibt erhalten.

## 0.2.12

- Neu: Hochladen im Kampfverlauf öffnet ein Fenster, um die ausgewählten Kämpfe oder eine mit Exportieren gespeicherte Datei hochzuladen, und lässt dich von dort aus mit Discord anmelden.
- Neu: benenne einen von dir erstellten oder geklonten Build um und speichere ihn; Bearbeiten- und Löschen-Buttons bei deinen Builds, mit einem Bestätigungsfenster.
- Neu: die Flügelwerte zeigen die Boni des ausgerüsteten Flügels zusätzlich zu denen der Sammlung.
- Geändert: Flügel, Titel und Begleiter ohne Werte werden wieder aufgelistet, nach den anderen, markiert mit "Keine Werte".
- Geändert: Deine Builds zeigt nur die Builds, die du erstellt oder geklont hast.
- Behoben: Npcap herunterladen startet den Installer erneut (er fragt jetzt nach Administratorrechten, statt stillschweigend zu scheitern).

## 0.2.11

- Neu: die Werte im Character Builder sind echt und live: Klassen-Basiswerte, Ausrüstung (Magiesteine und jeder andere Slot), Daevanion, Sammlungen und Titel. Die Ziel-Ansicht zeigt die Änderung bei jedem Wert.
- Neu: Sammlungen für Pantheon, Arcana und Genus Insight, mit ihren Werten im Builder.
- Neu: Fertigkeiten und Quests in der Datenbank zeigen die englische Seite und darunter dieselbe Seite in deiner Sprache (Italienisch ist eine inoffizielle Übersetzung).
- Neu: lösche die Builds, die du erstellt oder geklont hast; deine Builds und deine Daevanion-Knoten bleiben nach einem Neustart erhalten.
- Neu: neues Windows-Symbol.
- Geändert: Gear Score wird berechnet aus (Verstärkung, Durchbruch, Magiesteine, Theostein, Arcana, Daevanion-Punkte).
- Geändert: ein Build kann nur auf einen Charakter derselben Klasse geklont werden.
- Geändert: ein einziger Zurück-Button: zum Build von Fehlende Teile aus, überall sonst zum Character Builder.
- Behoben: Hochladen im Kampfverlauf lädt die ausgewählten Kämpfe hoch.
- Behoben: ausgerüstete Flügel und Titel geben ihre Boni; Flügel und Titel ohne Werte werden nicht mehr aufgelistet; die Flugkraft ist nicht mehr aufgebläht.
- Behoben: der Handschuh-Skin und die Brawler-Flügel sind ausgeblendet, bis der Brawler in EU/NA erscheint.

## 0.2.10

- Neu: Sammlungen im Character Builder (Skins, Begleiter, Flügel, Monolith, Titel) mit echten Wertesummen; ein neuer Charakter beginnt bei 0. Genus Insight, Pantheon und Arcana folgen in einem eigenen Update.
- Neu: echte Gegenstandswerte im Character Builder (Basis, Verstärkung, Durchbruch, Seelenprägungs-Zeilen), echte Magiesteine, Theosteine und Steine der Weisen sowie Gear Score aus deinen Teilen.
- Neu: auf einer Gegenstandsseite legt Zum Build hinzufügen ihn in deine aktuelle Ausrüstung und Zum Ziel hinzufügen in deine Zielausrüstung.
- Neu: Vergleichen und Exportieren im Kampfbericht; Exportieren im Kampfverlauf.
- Geändert: der Nebenhand-Slot ist für jede Klasse die Guard; der Potenzial-Regler ist entfernt; Combat Power wird nicht mehr mit erfundenen Zahlen angezeigt.
- Behoben: das Build-Widget zeigt Gegenstandssymbole.
- Behoben: Fehlende Teile zählt jeden Slot (auch Armreifen); Aktuell zeigt einen leeren Build als leer; Zurück zum Build führt zum Build, an dem du gearbeitet hast.
- Behoben: die Balken für Heilung, erlittenen Schaden und Ziele im Kampfbericht skalieren über den ganzen Kampf, und der Versuchszähler wechselt zwischen den Versuchen.
- Behoben: die Porträts in Build community zeigen das Gesicht der Figur.

## 0.2.9

- Neu: die gesamte Spieldatenbank ist in der App (Gegenstände, NPCs, Quests, Dungeons, Fertigkeiten, Rezepte, Titel, Erfolge, Begleiter, Flügel und mehr) mit echten Details, Verknüpfungen und Suche per Strg+K.
- Neu: PvP-Tab im DPS Meter: Schaden von dir und deiner Gruppe an anderen Spielern.
- Neu: Character Builder überarbeitet: jeder Slot bietet nur passende Gegenstände, funktionierende Regler und Werte-Menüs, echte Ist- und Ziel-Ausrüstung, fehlende Teile, Vergleichen, Widget und Teilen (Discord).
- Neu: Build community zeigt 12 Builds pro Seite; Deine Builds und Gefällt mir funktionieren.
- Geändert: die Programmdatei heißt jetzt PowerMeter.exe.
- Geändert: der Charakter-Chip oben ist ein einfacher Button, der Meine Charaktere öffnet.
- Behoben: der Charakter-Export speichert die Datei im Ordner Downloads.
- Behoben: jeder Tab des Kampfberichts (Fertigkeiten- und Buff-Zeitleiste, erlittener Schaden, Heilung, Ziele) folgt dem gewählten Zeitraum.
- Behoben: Standardausrüstung und Build-Listen folgen der Klasse deines Charakters.

## 0.2.8

- Neu: Meine Charaktere funktioniert: Charaktere hinzufügen, importieren, exportieren, duplizieren und löschen sowie den aktiven wählen. Ein Charakterwechsel aktualisiert das ganze Dashboard (Builder, Skill Planner, Daevanion).
- Neu: der Daevanion Planner zeigt die echten Boards der Klasse deines Charakters.
- Neu: echte Gegenstandssymbole in Builder, Gegenstandsseiten, Suche und Startseite.
- Neu: interaktive Weltkarte mit echten Markierungen.
- Neu: Tags beim Erstellen eines neuen Builds wählen.
- Geändert: die Tabs des DPS Meters sind jetzt Boss, Train und PvP.
- Geändert: nur EU und NA werden angezeigt; der Brawler ist ausgeblendet, bis er im Westen erscheint.
- Behoben: beim Wechsel des DPS-Meter-Tabs springt die Ansicht nicht mehr zu Boss zurück.
- Behoben: ein ausgewählter Zeitraum im Kampfbericht aktualisiert die Statistiken darunter.
- Behoben: Tabs und Filter der Ranglisten sowie die Seitenzahlen von Build community funktionieren.

## 0.2.7

- Behoben: Die Versionshinweise im Update-Fenster erscheinen jetzt in der für PowerMeter gewählten Sprache.
