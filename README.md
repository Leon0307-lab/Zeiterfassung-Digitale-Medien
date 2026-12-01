# Avdija Zeiterfassung

## 1. Auf GitHub Pages veröffentlichen (iPad)
1. Dateien-App: ZIP antippen, sie wird entpackt.
2. Safari, github.com: neues **öffentliches** Repository `zeiterfassung`, Haken bei "Add a README" setzen.
3. Add file -> Upload files -> choose your files -> Dateien -> Ordner öffnen -> Auswählen -> Alle auswählen -> Öffnen -> Commit changes.
4. Settings -> Pages -> Deploy from a branch -> `main`, `/ (root)` -> Save.

## 2. Firebase einrichten (für den Sync, kostenloser Spark-Tarif)
1. console.firebase.google.com → Projekt erstellen (Analytics nicht nötig).
2. Authentication → Anmeldemethode **E-Mail/Passwort** aktivieren → Nutzer → dein Konto anlegen.
3. Authentication → Einstellungen → Nutzeraktionen → **Registrierung deaktivieren** (Erstellen durch Nutzer ausschalten).
4. Authentication → Einstellungen → Autorisierte Domains → `DEINNAME.github.io` hinzufügen.
5. Firestore Database erstellen (Standort Europa, Produktionsmodus) → Regeln → Inhalt von `firestore.rules` einfügen → Veröffentlichen.
6. Projekteinstellungen → Web-App hinzufügen → Konfiguration in `config.js` eintragen: `window.FIREBASE_CONFIG = {...};`

Der `apiKey` darf öffentlich sein; der Schutz kommt aus Anmeldung und Regeln.

## 3. Geräte einrichten
- Erstes Gerät: öffnen, **zuerst anmelden**, dann Name, Mitarbeiternummer, Gerätekürzel, PIN festlegen.
- Weitere Geräte: anmelden, warten bis die Daten geladen sind, Gerätekürzel vergeben (**nie doppelt**).
- Wer vorher nur lokal gearbeitet hat: Die zuletzt gespeicherten Einstellungen (inkl. PIN) gewinnen.
- iPad: Safari → Teilen → **Zum Home-Bildschirm**. Immer über dieses Symbol öffnen.
  Der Home-Bildschirm hat einen eigenen Speicher: dort anmelden bzw. einrichten.
- Nach der ersten Einrichtung regelmäßig Backup speichern.

## Bedienung
Starten → (Notiz/Tätigkeitswechsel) → Pause/Weiter → Beenden → Abschnitte einteilen →
Mitarbeiternummer, Unterschrift, PIN → PDF. Monatsprotokoll im Reiter „Monat“.

## Grenzen
- Die Unterschrift ist eine einfache Bestätigung, **keine qualifizierte elektronische Signatur**.
- Lokale Daten kann eine technisch versierte Person verändern. Eine 6-stellige PIN ist mit Zugriff auf die Daten durch Ausprobieren knackbar.
  Die Prüfsumme zeigt versehentliche Änderungen, beweist aber nichts. Die Firestore-Regeln sperren Änderungen an Protokollen in der Cloud.
- Pausen- und Vergessen-Hinweise erscheinen nur bei geöffneter App.
- Soll-Zeit = Wochenstunden / 5 je Mo–Fr; Feiertage und Urlaub werden nicht abgezogen.
- Zeiten werden minutengenau erfasst.
- Gleichzeitige Offline-Änderungen an derselben Schicht: Die neuere Änderung gewinnt.
- Updates: Dateien ersetzen, `config.js` behalten.
