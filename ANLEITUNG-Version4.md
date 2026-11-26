# FamilienApp – Update auf Version 4

Neu: **Startseite „Heute“**, **Pinnwand** und **Erinnerungen** aufs Handy.
Dauer: ca. 20 Minuten am PC. Teil A und B reichen für Startseite und Pinnwand.
Teil C richtet die Erinnerungen ein.

## A. Datenbank erweitern
1. Supabase → **SQL Editor** → „New query“
2. Inhalt von **`supabase/update-v4.sql`** einfügen → **Run** (Warnung → „Run query“)

## B. App-Dateien hochladen
3. Inhalt der ZIP wie gewohnt zu GitHub hochladen (alte Dateien ersetzen).
   Neu sind: `board.js`, `push.js`, `push-key.js`. Deine `config.js` ist nicht in der ZIP und bleibt.
4. Ein paar Minuten warten, App schließen und neu öffnen. Sie startet jetzt mit „Heute“.
   Dein Profil erreichst du über dein Bild oben rechts.

## C. Erinnerungen einrichten

### C1. Geheime Schlüssel hinterlegen
5. Supabase → links **Edge Functions** → oben **Secrets**
6. Die drei Einträge aus der Datei **`GEHEIM-Schluessel-fuer-Supabase.txt`** anlegen
   (jeweils Name und Wert genau so übernehmen):
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET` → **Save**

### C2. Den Erinnerungs-Dienst anlegen
7. **Edge Functions** → „**Deploy a new function**“ → „**Via Editor**“
8. Als Namen **`erinnerungen`** eintragen (genau so, klein geschrieben)
9. Den vorhandenen Beispiel-Code komplett löschen und den Inhalt von
   **`supabase/functions/erinnerungen/index.ts`** einfügen → **Deploy function**
10. Wenn sie fertig ist: in der Funktion auf **Details** bzw. **Settings** gehen und
    „**Verify JWT**“ / „**Enforce JWT verification**“ **ausschalten** → Speichern.
    (Der Zeitplan meldet sich mit dem `CRON_SECRET` an, nicht mit einem Login.)

### C3. Zeitplan starten
11. **SQL Editor** → „New query“ → Inhalt von **`supabase/update-v4-zeitplan.sql`** → **Run**
    Ab jetzt läuft der Dienst alle 15 Minuten.

### C4. Am Handy einschalten
12. App öffnen → oben rechts aufs eigene Bild → **🔔 Erinnerungen** → **Einschalten** → erlauben
13. Mit **Test** prüfen, ob eine Benachrichtigung erscheint.
    Das macht jedes Familienmitglied auf seinem eigenen Handy.
    **iPhone:** Das geht nur, wenn die App über Safari → Teilen → „Zum Home-Bildschirm“ installiert wurde.

## Was wird wann geschickt?
| Was | Wann | An wen |
|---|---|---|
| Fällige und überfällige Aufgaben | morgens ab 7 Uhr, einmal am Tag | die zugewiesene Person (bei „Alle“: an alle) |
| Termine | am Vorabend ab 18 Uhr und ca. 1 Stunde vorher | die Teilnehmer |
| Geburtstage | 3 Tage vorher (abends) und am Tag selbst (morgens) | alle |
| Neue Pinnwand-Nachricht | innerhalb von 15 Minuten | alle außer dem Absender |

Zwischen 22 und 7 Uhr kommen nur die Termin-Erinnerungen eine Stunde vorher, sonst nichts.

## Falls keine Erinnerungen ankommen
- Supabase → Edge Functions → `erinnerungen` → **Logs**: Steht dort ein Fehler, schick mir einen Screenshot.
- Steht dort etwas wie „Invalid API key“: Unter **Secrets** einen vierten Eintrag
  `SB_SECRET_KEY` anlegen. Als Wert nimmst du deinen **Secret key** (`sb_secret_…`, Project Settings → API Keys).
- Am Handy prüfen: Sind Benachrichtigungen für die App bzw. den Browser in den Handy-Einstellungen erlaubt?
