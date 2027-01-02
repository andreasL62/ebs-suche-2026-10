/* 3D-Modelle: Schaltfläche in EBS-Suche und Regulierung (v267).
   Neues Modell = eine Zeile in MODELLE: [Gruppe, Name, Ebs-Nr., 3D-Seite mit Werten, was weggelassen wird (optional)].
   Neue 3D-Seite (eigene HTML-Datei): Datei nach app/ legen und in sw.js in D3 eintragen, hier in SEITEN mit der Größe in MB.
   3D-Seite geändert: in sw.js bei D3 die Nummer hochzählen, sonst zeigen die Geräte weiter die alte.
   Nur Beispiele mit Regelmaßen, nie Mastnummern, km oder andere Werte einer Baustelle eintragen (die Datei ist öffentlich). */
(() => {
// Regelmaße: FH 5,50, SH 1,80 (Doppelausleger befahren 1,60), b ±40; MVK 3,00; SO 0,63 über MF. Gelenk unten FH − 0,26 = 5,24 über SO (MVK ≤ 3,80), oben + 2,01 = 7,25 über SO.
const U = 5.87, O = 7.88;   // Gelenkhöhen über MF
// Ausleger: b ~ FH ~ SH ~ b(efahren)/hz (hochgezogen, FH vor dem Anhub 0,5) ~ MVK ~ Kettenwerk ~ Bauart ~ Seite am Doppelträger ~ Radspanner ~ TS (m = über Gleismitte) ~ UEH ~ R ~ Mastseite ~ Typ (n 30.04.01, v 30.02.01, a/u = angelenkt/umgelenkt)
// Doppelausleger, unbefahrener weiter vom Mast weg (30.00.21 Bauart b/d): Tragseil befahren 1,60 über FH, Tragseil des hochgezogenen 700 mm höher,
// bei MVK ≤ 3,20 m 900 mm höher (30.00.21 Fußnote 1, 30.05.01 Bl. 1; Nutzer 2026-12-28). SH in der Seite zählt ab dem hochgezogenen Fahrdraht (FH + 0,5).
const SHB = 1.6, SHZ = mvk => +(SHB + (mvk <= 3.2 ? 0.9 : 0.7) - 0.5).toFixed(2);
const BEF = b => `${b}~5.5~1.8~b~3~re100~~0~0~m`, DOP = `-0.4~5.5~${SHB}~b~3~re100~~-1~0,0.05~5.5~${SHZ(3)}~hz~3~re100~~1~0`;
const VER = (b, sh, typ) => `${b}~5.5~${sh}~b~3~re100~~0~0~~~~~${typ}`;
const FM = (p, h, x = '') => `flachmast.html?p=${p}&h=${h}${x}`;
const FA = (p, aus, sd = 'b', o = O, u = U, x = '') => FM(p, 8.5, `${x}&g=Gleis~3&so=0.63&aus=${aus}&b=Ausl. oben~${o}~ab0~${sd},Ausl. unten~${u}~ab1~${sd}`);
const WM = (sp, h, b, aus, x = '') => `klauen.html?sp=${sp}&h=${h}&e=90x9&g=Gleis~3&so=0.63&so0=0.63&b=${b}&aus=${aus}${x}`;
// auf die nächste freie Höhe gesetzt, damit keine Klaue eine Diagonale oder ein Bindeblech trifft
const EIN = 'aus~7.81~ab0,aus~5.81~ab1', ZWEI = 'dop~7.79~ab0,dop~5.8~ab1';

// Gebogener Seitenhalter: Typ ga/gu = angelenkt/umgelenkt; angelenkt mit MVK 3,60, bei 3,00 ist kein Platz für den Abzughalter auf dem Stützrohr. An der Hängesäule: H0 = Mitte (Gelenkbock direkt an der HS, dazu ~3 in mg), H-1/H1 = links/rechts an
// den U120. MVK 3,00 ab Vorderseite HS (Achse 7,50 + 0,07 vor dem Mast), zweites Gleis vorn deshalb 10,57 vor dem Mast (dort oben schmaler, vom Fuß aus 10,475).
// Zwei oder mehr Ausleger: Tragseil über dem Fahrdraht.
const GEB = (b, typ, mvk = '3') => `${b}~5.5~1.8~b~${mvk}~re100~~0~0~m~0~0~~${typ}`, HB = '-0.4~5.5~1.8~b~3~re100~~0~0';
const HS = (aus, n = '') => WM('600x800', 12.5, 'mga18~8.67~mga,aus~7.88~ab0,aus~5.92~ab1', aus, '&mg=8~3.45~140~5.24~7.25' + n).replace('g=Gleis~3', 'g=Gleis~3,Gleis~10.475~v');

const MODELLE = [
  ['Flachmast', 'Rahmenflachmast U120, 8,50 m', '04.01.01', FM('U120', 8.5)],
  ['Flachmast', 'Rahmenflachmast U120, 6,25 m', '04.01.02', FM('U120', 6.25)],
  ['Flachmast', 'Rahmenflachmast U140, 8,50 m', '04.01.03', FM('U140', 8.5)],
  ['Flachmast', 'Rahmenflachmast U160, 8,50 m', '04.01.04', FM('U160', 8.5)],
  ['Flachmast', 'Rahmenflachmast U140, 6,25 m', '04.01.05', FM('U140', 6.25)],
  ['Flachmast', 'Sonder-Rahmenflachmast U140, 8,50 m', '04.01.06', FM('U140', 8.5, '&s=1')],
  ['Flachmast', 'U120 mit Einzelausleger', '04.01.01 · 30.01.01', FA('U120', BEF('-0.4'))],
  ['Flachmast', 'U120 mit Doppelausleger', '04.01.01 · 30.01.01 / 30.05.01', FA('U120', DOP, 'd', 7.9, 5.9)],
  ['Flachmast', 'U140 mit Einzelausleger', '04.01.03 · 30.01.01', FA('U140', BEF('-0.4'))],
  ['Flachmast', 'U140 mit Doppelausleger', '04.01.03 · 30.01.01 / 30.05.01', FA('U140', DOP, 'd', 7.9, 5.9)],
  ['Flachmast', 'U160 mit Einzelausleger', '04.01.04 · 30.01.01', FA('U160', BEF('-0.4'))],
  ['Flachmast', 'U160 mit Doppelausleger', '04.01.04 · 30.01.01 / 30.05.01', FA('U160', DOP, 'd', 7.9, 5.9)],
  ['Winkelmast', 'Aufsetz-Winkelmast 600x800, 8,50 m', '04.10.01', 'klauen.html?sp=600x800&h=8.5&e=90x9', ['bef', 'klaue']],
  ['Winkelmast', 'Aufsetz-Winkelmast 800x1000, 8,50 m', '04.10.01', 'klauen.html?sp=800x1000&h=8.5&e=90x9', ['bef', 'klaue']],
  ['Winkelmast', '600x800 mit Einzelausleger', '04.10.01 · 30.01.01', WM('600x800', 8.5, EIN, BEF('-0.4'))],
  ['Winkelmast', '600x800 mit Doppelausleger', '04.10.01 · 30.01.01 / 30.05.01', WM('600x800', 8.5, ZWEI, DOP)],
  // MGA: L 8,00 und Hängesäule 3,45 = größte Längen, HS-Achse 500 vom Ende, 600 Vogelschutz über dem Ausleger, Seil ca. 25° (04.58.01 Bl. 1, 04.58.04 b1)
  ['MGA', 'MGA L 8,00 m mit Hängesäule 3,45 m', '04.58.01 · 04.58.04', WM('600x800', 12.5, 'mga18~8.67~mga', '', '&mg=8~3.45~140')],
  ['MGA', 'MGA mit Hängesäule und Einzelausleger am Mast', '04.58.01 · 04.54.39 · 30.01.01', WM('600x800', 12.5, `mga18~8.67~mga,aus~7.88~ab0,aus~5.92~ab1`, BEF('-0.4'), '&mg=8~3.45~140~5.24~7.25')],
  ['MGA', 'MGA mit Ausleger am Mast und an der Hängesäule', '04.58.01 · 04.58.04 a2 · 04.54.35 f · 30.01.01', HS(`${HB},${HB}~~0~0~H0`, '~1').replace('10.475', '10.465')],   // HS 120: Vorderseite 1 cm weiter hinten
  ['MGA', 'MGA mit zwei Auslegern an der Hängesäule', '04.58.01 · 04.54.39 · 30.01.01 / 30.05.01', HS(`${HB},-0.4~5.5~${SHB}~b~3~re100~~0~0~~0~0~H-1,0.05~5.5~${SHZ(3)}~hz~3~re100~~0~0~~0~0~H1`)],
  ['Ausleger-Bauarten', 'Befahren, angelenkt (b −40)', '30.01.01', FA('U120', BEF('-0.4'))],
  ['Ausleger-Bauarten', 'Befahren, umgelenkt (b +40)', '30.01.01', FA('U120', BEF('0.4'))],
  ['Ausleger-Bauarten', 'Gebogener Seitenhalter, angelenkt (b −40)', '30.01.02 · 05.96.31', WM('600x800', 8.5, EIN, GEB('-0.4', 'ga', '3.6')).replace('g=Gleis~3', 'g=Gleis~3.6')],
  ['Ausleger-Bauarten', 'Gebogener Seitenhalter, umgelenkt (b +40)', '30.01.02 · 05.96.31', WM('600x800', 8.5, EIN, GEB('0.4', 'gu'))],
  ['Ausleger-Bauarten', 'Hochgezogen (unbefahren)', '30.05.01', FA('U120', '0.05~5.5~1.8~hz~3~re100~~0~0')],
  ['Ausleger-Bauarten', 'Versetzte Isolation, angelenkt', '30.02.01', FA('U120', VER('-0.4', '1.8', 'va'))],
  ['Ausleger-Bauarten', 'Versetzte Isolation, umgelenkt', '30.02.01', FA('U120', VER('0.4', '1.8', 'vu'))],
  ['Ausleger-Bauarten', 'Niedrige Systemhöhe SH 0,70 mit Beiseil', '30.04.01', FA('U120', VER('-0.4', '0.7', 'na'))],
  ['Parallelfeld', 'Dreifeldrig, Mittelfeld r > 4000, Re 200 mit Y-Seil', '30.00.21 · 07.42.39 · 07.42.54', 'parallelfeld.html'],
  ['Parallelfeld', 'OLA-Messfahrzeug: fährt durch das Parallelfeld, zeigt laufend das b-Maß', '30.00.21', 'parallelfeld.html?messfahrt'],
  ['Hänger', 'Alle 20 Bauarten a bis u nebeneinander', '07.42.54', 'haenger.html'],
  ['Hänger', 'Bauart a: Fahrdraht + Seil 25', '07.42.54/a', 'haenger.html?ba=a'],
  ['Hänger', 'Bauart b: Doppel-Fahrdraht + Seil 25', '07.42.54/b', 'haenger.html?ba=b'],
  ['Hänger', 'Bauart c: Fahrdraht + Seil 35', '07.42.54/c', 'haenger.html?ba=c'],
  ['Hänger', 'Bauart d: Fahrdraht + Seil 50', '07.42.54/d', 'haenger.html?ba=d'],
  ['Hänger', 'Bauart e: Fahrdraht + Seil 70', '07.42.54/e', 'haenger.html?ba=e'],
  ['Hänger', 'Bauart f: Doppel-Fahrdraht + Seil 95', '07.42.54/f', 'haenger.html?ba=f'],
  ['Hänger', 'Bauart g: Fahrdraht + Seil 35, stromfest', '07.42.54/g', 'haenger.html?ba=g'],
  ['Hänger', 'Bauart h: Fahrdraht + Seil 50, stromfest', '07.42.54/h', 'haenger.html?ba=h'],
  ['Hänger', 'Bauart i: Fahrdraht + Seil 70, stromfest', '07.42.54/i', 'haenger.html?ba=i'],
  ['Hänger', 'Bauart k: Doppel-Fahrdraht + Seil 95, stromfest', '07.42.54/k', 'haenger.html?ba=k'],
  ['Hänger', 'Bauart l: Fahrdraht + Seil 120, stromfest', '07.42.54/l', 'haenger.html?ba=l'],
  ['Hänger', 'Bauart m, Gs: Doppel-Fahrdraht + Seil 25, stromfest', '07.42.54/m', 'haenger.html?ba=m'],
  ['Hänger', 'Bauart n, Gs: Doppel-Fahrdraht + Seil 70, stromfest', '07.42.54/n', 'haenger.html?ba=n'],
  ['Hänger', 'Bauart o, Gs: Doppel-Fahrdraht + Seil 150, stromfest', '07.42.54/o', 'haenger.html?ba=o'],
  ['Hänger', 'Bauart p: Gleithänger, Fahrdraht + Seil 50–120, Länge ≈ 58', '07.42.54/p', 'haenger.html?ba=p'],
  ['Hänger', 'Bauart q: Gleithänger, Doppel-Fahrdraht + Seil 50–120, Länge ≈ 58', '07.42.54/q', 'haenger.html?ba=q'],
  ['Hänger', 'Bauart r: Gleithänger, Fahrdraht + Seil 50–120, 100 bis 300', '07.42.54/r', 'haenger.html?ba=r'],
  ['Hänger', 'Bauart s: Gleithänger, Doppel-Fahrdraht + Seil 50–120, 100 bis 300', '07.42.54/s', 'haenger.html?ba=s'],
  ['Hänger', 'Bauart t: Gleithänger, Fahrdraht + Seil 50–120, über 300', '07.42.54/t', 'haenger.html?ba=t'],
  ['Hänger', 'Bauart u: Gleithänger, Doppel-Fahrdraht + Seil 50–120, über 300', '07.42.54/u', 'haenger.html?ba=u'],
  ['Überleitstelle', 'Zwei Gleise, zwei Verbindungen, Re 200, mit Streckentrennern und elektrischen Verbindern', '07.41.01 · 07.41.10-3 · 08.12.01 · 55.21.21', 'ueberleitstelle.html'],
  ['Überleitstelle', 'OLA-Messfahrzeug: fährt über alle Gleise und Verbindungen, zeigt laufend das b-Maß', '07.41.01', 'ueberleitstelle.html?messfahrt'],
  ['Streckentrenner', 'Isolator kurz (Regel)', '08.12.01', 'streckentrenner.html?v=01&iso=kurz'],
  ['Streckentrenner', 'Isolator lang (große Schmutzgefahr)', '08.12.01', 'streckentrenner.html?v=01&iso=lang'],
  ['Streckentrenner', 'Isolator 15 kV, Silikon', '08.14.01 · 13.07.05-2', 'streckentrenner.html?v=01&iso=neu'],
  ['Streckentrenner', 'Einbau am Tragseil, Haupt- und Überholungsgleis', '08.12.02 a', 'streckentrenner.html?v=a'],
  ['Streckentrenner', 'Einbau an Geradführung, Haupt- und Überholungsgleis', '08.12.02 b', 'streckentrenner.html?v=b'],
  ['Streckentrenner', 'Einbau am Tragseil, Nebengleis', '08.12.02 c', 'streckentrenner.html?v=c'],
  ['Streckentrenner', 'Einbau an Geradführung, Nebengleis', '08.12.02 d', 'streckentrenner.html?v=d'],
  ['Streckentrenner', 'Einbau am Tragseil, Isolatoren Silikon', '13.07.05-2 · 13.07.12-7', 'streckentrenner.html?v=a&iso=neu&ts=neu'],
  ['Mast-Trennschalter', 'Bauart a, ohne Erdkontakt', '09.08.31 a', 'trennschalter.html?v=a'],
  ['Mast-Trennschalter', 'Bauart b, mit Erdkontakt', '09.08.31 b', 'trennschalter.html?v=b'],
  ['Elektrische Verbinder', 'C-Form, H 0,8 bis 1,0 m, Re 75 bis Re 200 mod', '55.21.21 a', 'verbinder.html?v=a&f=c'],
  ['Elektrische Verbinder', 'S-Form, H über 1,0 m, Re 75 bis Re 200 mod', '55.21.21 a', 'verbinder.html?v=a&f=s'],
  ['Seile und Kabel', 'Alle 23 Seile vom Blatt nebeneinander', '20.01.01 Bl. 1', 'seile.html'],
  ['Seile und Kabel', 'DIN 43138 BzII-10x49, Ø 4,5', '20.01.01 Bl. 1 Nr. 1', 'seile.html?nr=1'],
  ['Seile und Kabel', 'DIN 43138 BzII-16x84, Ø 6,2', '20.01.01 Bl. 1 Nr. 2', 'seile.html?nr=2'],
  ['Seile und Kabel', 'DIN 48201 25/7-BzII, Ø 6,3', '20.01.01 Bl. 1 Nr. 3', 'seile.html?nr=3'],
  ['Seile und Kabel', 'DIN 48201 35/7-BzII, Ø 7,5', '20.01.01 Bl. 1 Nr. 4', 'seile.html?nr=4'],
  ['Seile und Kabel', 'DIN 48201 50/7-BzII, Ø 9,0', '20.01.01 Bl. 1 Nr. 5', 'seile.html?nr=5'],
  ['Seile und Kabel', 'DIN 48201 70/19-BzII, Ø 10,5', '20.01.01 Bl. 1 Nr. 6', 'seile.html?nr=6'],
  ['Seile und Kabel', 'DIN 48201 95/19-BzII, Ø 12,5', '20.01.01 Bl. 1 Nr. 7', 'seile.html?nr=7'],
  ['Seile und Kabel', 'DIN 48201 120/19-BzII, Ø 14,0', '20.01.01 Bl. 1 Nr. 8', 'seile.html?nr=8'],
  ['Seile und Kabel', 'Siemens 8WL7060-2 10x49, Ø 4,65', '20.01.01 Bl. 1 Nr. 9', 'seile.html?nr=9'],
  ['Seile und Kabel', 'DIN 48201 70/19-E-Cu, Ø 10,5', '20.01.01 Bl. 1 Nr. 10', 'seile.html?nr=10'],
  ['Seile und Kabel', 'DIN 48201 95/19-E-Cu, Ø 12,5', '20.01.01 Bl. 1 Nr. 11', 'seile.html?nr=11'],
  ['Seile und Kabel', 'DIN 48201 120/19-E-Cu, Ø 14,0', '20.01.01 Bl. 1 Nr. 12', 'seile.html?nr=12'],
  ['Seile und Kabel', 'DIN 43138 E-Cu-35x133, Ø 9,0', '20.01.01 Bl. 1 Nr. 14', 'seile.html?nr=14'],
  ['Seile und Kabel', 'DIN 43138 E-Cu-50x133, Ø 13,4', '20.01.01 Bl. 1 Nr. 15', 'seile.html?nr=15'],
  ['Seile und Kabel', 'Rundseil 50, in Anlehnung an DIN 46438, DIN 46440, Ø 14,6', '20.01.01 Bl. 1 Nr. 16', 'seile.html?nr=16'],
  ['Seile und Kabel', 'DIN 43138 E-Cu-70x189, Ø 13,0', '20.01.01 Bl. 1 Nr. 17', 'seile.html?nr=17'],
  ['Seile und Kabel', 'DIN 43138 E-Cu-95x259, Ø 14,7', '20.01.01 Bl. 1 Nr. 18', 'seile.html?nr=18'],
  ['Seile und Kabel', 'DIN 43138 E-Cu-120x336, Ø 16,4', '20.01.01 Bl. 1 Nr. 19', 'seile.html?nr=19'],
  ['Seile und Kabel', 'DIN EN 50182 243-AL1, Ø 20,3', '20.01.01 Bl. 1 Nr. 21', 'seile.html?nr=21'],
  ['Seile und Kabel', 'DIN EN 50182 626-AL1, Ø 32,6', '20.01.01 Bl. 1 Nr. 22', 'seile.html?nr=22'],
  ['Seile und Kabel', '(N)A(ST)YY-01x100 RM0,6/1kV, Ø 20,0', '20.01.01 Bl. 1 Nr. 24', 'seile.html?nr=24'],
  ['Seile und Kabel', '(N)A(ST)YY-01x110 RM0,6/1kV, Ø 21,0', '20.01.01 Bl. 1 Nr. 25', 'seile.html?nr=25'],
  ['Seile und Kabel', '(N)AYY-01x110 RM0,6/1kV, Ø 21,0', '20.01.01 Bl. 1 Nr. 26', 'seile.html?nr=26'],
  ['Fahrdrähte', 'Alle 9 Fahrdrähte vom Blatt nebeneinander', '20.01.03', 'fahrdraehte.html'],
  ['Fahrdrähte', 'AC-80, Cu ETP, keine Kennrille', '20.01.03 Nr. 1', 'fahrdraehte.html?nr=1'],
  ['Fahrdrähte', 'AC-100, Cu ETP, keine Kennrille', '20.01.03 Nr. 2', 'fahrdraehte.html?nr=2'],
  ['Fahrdrähte', 'AC-120, Cu ETP, keine Kennrille', '20.01.03 Nr. 3', 'fahrdraehte.html?nr=3'],
  ['Fahrdrähte', 'AC-100, Cu Ag 0,1, zwei Kennrillen', '20.01.03 Nr. 4', 'fahrdraehte.html?nr=4'],
  ['Fahrdrähte', 'AC-120, Cu Ag 0,1, zwei Kennrillen', '20.01.03 Nr. 5', 'fahrdraehte.html?nr=5'],
  ['Fahrdrähte', 'AC-120, Cu Mg 0,5, drei Kennrillen', '20.01.03 Nr. 6', 'fahrdraehte.html?nr=6'],
  ['Fahrdrähte', 'AC-100, Cu Mg 0,02, drei Kennrillen', '20.01.03 Nr. 7', 'fahrdraehte.html?nr=7'],
  ['Fahrdrähte', 'AC-100, Cu Sn 0,1, eine Kennrille', '20.01.03 Nr. 8', 'fahrdraehte.html?nr=8'],
  ['Fahrdrähte', 'AC-120, Cu Sn 0,1, eine Kennrille', '20.01.03 Nr. 9', 'fahrdraehte.html?nr=9'],
];
const SEITEN = { 'klauen.html': 3.6, 'flachmast.html': 3.5, 'parallelfeld.html': 4.3, 'ueberleitstelle.html': 5.1, 'streckentrenner.html': 1.6, 'verbinder.html': 1.8, 'seile.html': 0.3, 'fahrdraehte.html': 0.3, 'haenger.html': 0.8, 'trennschalter.html': 0.3 };   // MB auf dem Gerät (verschlüsselt und gepackt)
// Nach ihren Blättern gebaut (kein Beispiel mit Regelmaßen), auf der Seite umschaltbar: Kopfzeile allgemein
const KOPF = { 'ueberleitstelle.html': ['Überleitstelle', 'Beispiel mit Annahmen'], 'streckentrenner.html': ['Streckentrenner', 'Ebs 08.12.01 / 08.12.02 / 08.14.01'], 'verbinder.html': ['Elektrischer Verbinder', 'Ebs 55.21.21 a'], 'seile.html': ['Seile und Kabel', 'Ebs 20.01.01 Bl. 1'], 'fahrdraehte.html': ['Fahrdrähte', 'Ebs 20.01.03'], 'haenger.html': ['Hänger', 'Ebs 07.42.54'], 'trennschalter.html': ['Mast-Trennschalter', 'Ebs 09.08.31'] };

// 3D-Dateien auf dem Gerät: Datenbank ebs3d, gefüllt von sw.js, bleibt bei App-Updates liegen. Schlüssel dort: „seile.html?v=2“
const LAGER = (() => {
  const tx = (m, fn) => new Promise((ok, no) => { const r = indexedDB.open('ebs3d', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('dateien'); r.onerror = () => no(r.error);
    r.onsuccess = () => { const d = r.result, t = d.transaction('dateien', m), q = fn(t.objectStore('dateien'));
      t.oncomplete = () => { d.close(); ok(q.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); }; }; });
  return { keys: () => tx('readonly', s => s.getAllKeys()), del: k => tx('readwrite', s => s.delete(k)), leer: () => tx('readwrite', s => s.clear()) };
})();
const h = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mb = v => v.toFixed(1).replace('.', ',') + ' MB', seite = u => u.split('?')[0];
const AUGE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
let W = null, zur = null, lauf = 0, gesperrt = [], zeile = -1;
const $ = s => W.querySelector(s);
async function da() { try { return new Set((await LAGER.keys()).map(seite)); } catch { return new Set(); } }
// Seite holen; der Service Worker legt sie dabei ab
// '' = da, sonst der Grund: netz | schl (Schlüssel fehlt/passt nicht) | alt (Browser) | neu (App neu starten)
const grund = r => r.ok ? '' : ({ 401: 'schl', 501: 'alt', 404: 'neu' })[r.status] || 'netz';
async function holen(f, neu) { try { const r = await fetch(f); await r.blob(); const g = grund(r);
  return g === 'schl' && !neu && (await schlRetten() || await schlGut(f)) ? holen(f, 1) : g === 'schl' && neu && !await pruef() ? 'kaputt' : g; } catch { return 'netz'; } }
// Schlüssel stimmt (pruef.html geht auf), nur die abgelegte 3D-Datei nicht: Datei wegwerfen und neu holen statt nach dem Schlüssel zu fragen
// (Nutzer 2026-12-28: Abfrage kam bei Updates mit geänderten 3D-Modellen)
const pruef = async () => { try { return grund(await fetch('pruef.html')); } catch { return 'netz'; } };
async function schlGut(f) { if (await pruef()) return false;
  for (const k of await LAGER.keys()) if (seite(k) === f) await LAGER.del(k); return true; }
const GRUND = { netz: 'Dieses Modell ist noch nicht auf dem Gerät, und es ist kein Netz da. Einmal mit Netz öffnen, danach geht es auch ohne.',
  kaputt: 'Das Modell kam unvollständig an. Bitte gleich nochmal versuchen.',
  alt: 'Dieser Browser ist zu alt für die 3D-Modelle. Auf dem iPhone braucht es iOS 16.4 oder neuer.', neu: 'Das Modell wurde nicht gefunden. App schließen, neu öffnen und nochmal versuchen.' };

/* 3D-Schlüssel (Nutzer 2026-12-28: Dateien verschlüsseln): 25 Zeichen, einmal je Gerät. Er steht nur auf dem PC (%USERPROFILE%\.ebs3d-schluessel.txt),
   auf dem Gerät im Speicher SCHL, den sw.js zum Öffnen liest. „Admin abmelden“ löscht ihn. */
const SCHL = 'ebs3d-schluessel';
// Zweitkopie bei den Einstellungen (localStorage, wie die Admin-Anmeldung): in Chrome am PC war der Cache mit dem Schlüssel nach einer neuen
// Version weg, die Admin-Anmeldung aber noch da (Nutzer 2026-12-28, Auslöser unbekannt). schlRetten gleicht beide ab, true = Schlüssel im Cache wiederhergestellt.
const SCHL2 = 'ebs3d.schluessel', kopie = k => { try { k ? localStorage.setItem(SCHL2, k) : localStorage.removeItem(SCHL2); } catch {} };
async function schlRetten() { try { const c = await caches.open(SCHL), r = await c.match('schluessel'), k = localStorage.getItem(SCHL2);
  if (r) { if (!k) kopie(await r.text()); return false; }
  if (!k) return false; await c.put('schluessel', new Response(k)); return true; } catch { return false; } }
const schlNorm = s => s.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
const schlDa = async () => { try { return !!await (await caches.open(SCHL)).match('schluessel'); } catch { return false; } };
async function schlSetzen(k) { const c = await caches.open(SCHL), alt = await c.match('schluessel'); await c.put('schluessel', new Response(k));
  const g = await pruef();
  if (!g) { kopie(k); return ''; }   // mit einem alten Schlüssel abgelegte Dateien holt schlGut einzeln neu
  if (alt) await c.put('schluessel', alt); else await c.delete('schluessel'); return g; }
function schlFrage(v, weiter) { v.innerHTML = `<form class="d3s1"><label for="d3Sch"><b>3D-Schlüssel</b></label>
    <p>Einmal auf diesem Gerät eingeben. Er steht auf deinem PC in der Datei <b>.ebs3d-schluessel.txt</b> in deinem Benutzerordner.</p>
    <input id="d3Sch" type="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX">
    <p class="d3sf" role="alert"></p><button type="submit" class="d3n">Freischalten</button></form>`;
  const f = v.querySelector('form'), i = f.querySelector('input'), m = f.querySelector('.d3sf'), b = f.querySelector('button'); i.focus();
  f.onsubmit = async e => { e.preventDefault(); const k = schlNorm(i.value);
    if (k.length !== 25) { m.textContent = `Der Schlüssel hat 25 Zeichen, eingegeben sind ${k.length}.`; i.focus(); return; }
    b.disabled = true; m.textContent = 'Wird geprüft …'; const g = await schlSetzen(k); if (!f.isConnected) return; b.disabled = false;
    if (!g) return weiter();
    m.textContent = { schl: 'Der Schlüssel passt nicht.', netz: 'Kein Netz. Zum Freischalten einmal mit Netz versuchen.' }[g] || GRUND[g]; }; }

async function stand() { const d = await da(); if (!W) return;
  W.querySelectorAll('[data-i]').forEach(b => { const ok = d.has(seite(MODELLE[b.dataset.i][3])), s = b.querySelector('.d3o'); s.textContent = ok ? '✓ offline' : 'nur mit Netz'; s.classList.toggle('ok', ok); });
  const f = Object.keys(SEITEN).filter(x => !d.has(x)), k = $('.d3all');
  k.hidden = !f.length; k.textContent = `Alle offline laden (${mb(f.reduce((a, x) => a + SEITEN[x], 0))})`;
  if (!f.length && !$('.d3m').dataset.f) $('.d3m').textContent = 'Alle Modelle sind auf diesem Gerät und gehen ohne Netz.'; }

/* iPhone und Tablet (Nutzer 2027-01-02): Knöpfe und Beschriftungen aus- und einblenden, es bleibt nur das Bild und ein kleiner Knopf „Einblenden“.
   Gilt für alle 3D-Seiten, auch im Drohnenflug und bei der Messfahrt. Eingeschaltete Maße und Nummern gehen mit aus (ihre Linien liegen im 3D-Bild) und danach wieder an. */
let NACKT = null;
function nackt(an) { const f = W?.querySelector('.d3v iframe'); if (!W || an === !!NACKT) return;
  W.classList.toggle('nackt', an); $('.d3ein').hidden = !an;
  try { const w = f.contentWindow, d = f.contentDocument;
    if (an) { let st = d.getElementById('d3nackt'); if (!st) { st = d.createElement('style'); st.id = 'd3nackt';
        st.textContent = '.d3nackt #view>:not(canvas),.d3nackt #view>:not(canvas) *{visibility:hidden!important;pointer-events:none!important}.d3nackt aside{display:none!important}.d3nackt #app{height:100vh!important;height:100dvh!important;grid-template-columns:1fr!important;grid-template-rows:minmax(0,1fr)!important}.d3nackt #view{height:100%!important}'; d.head.appendChild(st); }
      NACKT = ['bM', 'bN', 'e_mass'].map(i => d.getElementById(i)).filter(e => e && !e.disabled && (e.type === 'checkbox' ? e.checked : / aus$/.test(e.textContent.trim()))); NACKT.forEach(e => e.click()); }
    else { const L = NACKT; NACKT = null; L.forEach(e => e.click()); }
    d.documentElement.classList.toggle('d3nackt', an); w.dispatchEvent(new w.Event('resize')); } catch { NACKT = an ? NACKT || [] : null; }
  (an ? $('.d3ein') : $('.d3aus')).focus({ preventScroll: true }); }
const nacktWeg = () => { NACKT = null; W.classList.remove('nackt'); $('.d3ein').hidden = $('.d3aus').hidden = true; };   // anderes Modell oder Liste: alles wieder da

function zu() { if (!W) return; NACKT = null; lauf++; window.Drohne?.stop(); W.remove(); W = null; gesperrt.forEach(x => { x.inert = false; }); gesperrt = []; if (zur?.isConnected) zur.focus({ preventScroll: true }); }
function liste() { nacktWeg(); lauf++; window.Drohne?.stop(); $('.d3v').replaceChildren(); W.classList.remove('bild'); $('.d3l').hidden = false; $('.d3v').hidden = true; $('.d3b').hidden = true;
  $('#d3T').textContent = '3D-Modelle'; $('.d3s').textContent = ''; stand();
  (W.querySelector(`[data-i="${zeile}"]`) || $('.d3x')).focus({ preventScroll: true }); }

async function zeig(i) { const [, name, ebs, url, weg] = MODELLE[i], n = ++lauf, v = $('.d3v'); zeile = i; nacktWeg();
  W.classList.add('bild'); $('.d3l').hidden = true; v.hidden = false; $('.d3b').hidden = false; $('.d3b').focus({ preventScroll: true });
  const kopf = KOPF[seite(url)];
  $('#d3T').textContent = kopf ? kopf[0] : name; $('.d3s').textContent = kopf ? `${kopf[1]} · Es gilt das Blatt` : `Ebs ${ebs} · Beispiel, keine Maße für deinen Mast`;
  v.innerHTML = '<p class="d3w" role="status">3D wird geladen …</p>';
  const g = await holen(seite(url)); if (n !== lauf) return;
  if (g === 'schl') { schlFrage(v, () => zeig(i)); return; }
  if (g) { v.innerHTML = `<div class="d3w" role="alert"><p>${GRUND[g]}</p><button type="button" class="d3n">Nochmal versuchen</button></div>`;
    v.querySelector('.d3n').onclick = () => zeig(i); return; }
  // Farben wie in der App: Tag hell, Nacht mittelgrau (dunkler Mast bleibt erkennbar); vor dem Zeichnen setzen, sonst nimmt die Seite die Geräteeinstellung
  const nacht = document.documentElement.dataset.theme === 'dark', szene = nacht ? '#66747a' : '#eef0f3', farben = d => { if (!d.head || d.getElementById('d3farben')) return;
    const st = d.createElement('style'); st.id = 'd3farben'; st.textContent = `:root:root{${nacht ? '--bg:#0c1517;--panel:#122125;--ink:#e1f1ef;--muted:#86a3a0;--line:#1f3337;--accent:#2dd4bf' : '--bg:#f4f5f7;--panel:#fff;--ink:#1d232b;--muted:#5d6773;--line:#d9dde3;--accent:#c8102e'};--scene:${szene}}`; d.head.appendChild(st); };
  const f = document.createElement('iframe'); f.title = `3D: ${name}`; f.src = url.replace(/ /g, '%20');
  const uhr = setInterval(() => { try { if (n !== lauf) return clearInterval(uhr); if (f.contentWindow.location.pathname.endsWith(seite(url))) farben(f.contentDocument); } catch {} }, 10);
  f.onload = () => { clearInterval(uhr); if (n !== lauf) return; try { const d = f.contentDocument, w = f.contentWindow; if (!d.getElementById('view')) throw 0;
      d.addEventListener('keydown', taste, true); farben(d);
      if (!['parallelfeld.html', 'ueberleitstelle.html'].includes(seite(url))) { const st = d.createElement('style');   // nur ansehen: Bedienfeld der Klauenprüfung weg
        st.textContent = 'aside{display:none!important}#app{grid-template-columns:1fr!important;grid-template-rows:minmax(0,1fr)!important}'; d.head.appendChild(st); const u = d.getElementById('hud'); if (u) u.textContent = 'Ziehen: drehen · 2 Finger: verschieben/zoomen'; w.dispatchEvent(new Event('resize')); }
      setTimeout(() => { try { const A = w.__fm || w.__kl; Object.values(A?.groups || {})[0]?.g.parent?.background?.set(szene); (weg || []).forEach(k => { if (A?.groups?.[k]) A.groups[k].g.visible = false; }); d.getElementById('ganz')?.click(); } catch {} v.querySelector('.d3w')?.remove(); f.classList.add('da'); if (n === lauf) $('.d3aus').hidden = false; if (n === lauf) drohne(w, v, !!kopf || seite(url) === 'parallelfeld.html'); }, 600);
    } catch { v.innerHTML = '<p class="d3w" role="alert">Das 3D lässt sich hier nicht öffnen.</p>'; } };
  v.appendChild(f); }

// Knopf „Drohne“ im Bild (drohne.js): fliegt um das Modell und zeigt die Teile von nahem
function drohne(w, v, re) { if (!window.Drohne?.kann(w)) return; const b = document.createElement('button'); b.type = 'button'; b.className = re ? 'd3dr re' : 'd3dr'; b.textContent = 'Drohne'; b.title = 'Rundflug mit Nahansichten der Teile';
  b.onclick = () => { b.hidden = true; Drohne.start(w, v, () => { b.hidden = false; }); }; v.appendChild(b); }

async function alle() { const k = $('.d3all'), m = $('.d3m'), fehlt = []; k.disabled = true; m.dataset.f = '1';
  await schlRetten(); if (!await schlDa() && await fetch('pruef.html').then(grund, () => '') === 'schl') { if (!W) return; k.disabled = false; delete m.dataset.f; lauf++;
    W.classList.add('bild'); $('.d3l').hidden = true; $('.d3v').hidden = false; $('.d3b').hidden = false; schlFrage($('.d3v'), () => { liste(); alle(); }); return; }
  const d = await da(), L = Object.keys(SEITEN).filter(x => !d.has(x));
  for (const [j, f] of L.entries()) { if (!W) return; m.textContent = `Lade ${j + 1} von ${L.length} …`; if (await holen(f)) fehlt.push(f); if (!W) return; await stand(); }
  const jetzt = await da(); if (!W) return; k.disabled = false; delete m.dataset.f;
  m.textContent = fehlt.length ? 'Nicht alles geladen, kein Netz. Später nochmal antippen.' : L.some(f => !jetzt.has(f)) ? 'Konnte nicht auf dem Gerät abgelegt werden. App einmal neu starten und nochmal antippen.' : '';
  if (fehlt.length) m.dataset.f = '1'; await stand(); }

function taste(e) { if (!W || e.key !== 'Escape') return; e.preventDefault(); e.stopImmediatePropagation(); NACKT ? nackt(false) : W.classList.contains('bild') ? liste() : zu(); }
window.addEventListener('keydown', taste, true);

/* Nur für den Admin (Nutzer 2026-12-28): ohne Admin-Anmeldung auf dem Gerät keine Knöpfe und kein Fenster.
   Online liegen die 3D-Seiten nur verschlüsselt (siehe sw.js und verschluesseln-3d.ps1), ohne den 3D-Schlüssel nützt die Adresse nichts. */
const frei = () => !!window.EBS_ADMIN?.();
let warFrei = null;
function sperre() { const f = frei(); if (f === warFrei) return; warFrei = f;
  document.documentElement.classList.toggle('d3frei', f); if (f) return;
  zu(); }   // Dateien liegen lassen: beim Start ist die Anmeldung manchmal erst nach dem Laden der Baustelle bekannt. Gelöscht wird bei „Admin abmelden“
window.D3 = { sperre, vergessen: () => { kopie(''); LAGER.leer().catch(() => {}); window.caches?.delete(SCHL).catch(() => {}); } };
window.addEventListener('storage', sperre); sperre(); if (frei()) schlRetten();

function auf() { if (W || !frei()) return; zur = document.activeElement; zeile = -1;
  W = document.createElement('div'); W.id = 'd3'; W.setAttribute('role', 'dialog'); W.setAttribute('aria-modal', 'true'); W.setAttribute('aria-labelledby', 'd3T');
  const G = [...new Set(MODELLE.map(m => m[0]))], zahl = n => n === 1 ? '1 Modell' : `${n} Modelle`;   // Gruppen starten eingeklappt
  W.innerHTML = `<div class="d3h"><button type="button" class="d3b" hidden>← Zurück</button><div class="d3t"><b id="d3T"></b><span class="d3s"></span></div><button type="button" class="d3aus" hidden aria-label="Knöpfe und Beschriftungen ausblenden">${AUGE}<span>Ausblenden</span></button><button type="button" class="d3x" aria-label="Schließen">✕</button></div>
    <div class="d3l"><p class="d3p">Beispiele mit Regelmaßen (FH 5,50, SH 1,80, b ±40) nach Ebs. Es sind keine Maße für einen Mast auf der Baustelle. Hänger, Streckentrenner, Mast-Trennschalter, elektrischer Verbinder, Seile und Fahrdrähte sind nach ihren Blättern gebaut.</p>
      <div class="d3o1"><button type="button" class="d3all" hidden></button><span class="d3m" role="status"></span></div>
      ${G.map(g => `<details class="d3k"><summary><h2>${h(g)}</h2><span class="d3z">${zahl(MODELLE.filter(m => m[0] === g).length)}</span></summary><div class="d3g">${MODELLE.map((m, i) => m[0] === g ? `<button type="button" data-i="${i}"><span class="d3n1">${h(m[1])}</span><span class="d3e">Ebs ${h(m[2])}</span><span class="d3o"></span></button>` : '').join('')}</div></details>`).join('')}</div>
    <div class="d3v" hidden></div><button type="button" class="d3ein" hidden aria-label="Knöpfe und Beschriftungen einblenden">${AUGE}Einblenden</button>`;
  gesperrt = [...document.body.children].filter(x => !x.inert && !/^(SCRIPT|STYLE)$/.test(x.tagName)); gesperrt.forEach(x => { x.inert = true; });
  document.body.appendChild(W);
  $('.d3x').onclick = zu; $('.d3b').onclick = liste; $('.d3aus').onclick = () => nackt(true); $('.d3ein').onclick = () => nackt(false); $('.d3all').onclick = alle;
  $('.d3l').onclick = e => { const b = e.target.closest('[data-i]'); if (b) zeig(+b.dataset.i); };
  liste(); }

document.addEventListener('click', e => { const b = e.target.closest?.('[data-d3]'); if (b) { e.preventDefault(); e.stopPropagation(); auf(); } }, true);
})();
