# FamilienApp – Einrichtung (Version 1)

Dauer: ca. 30 Minuten, am besten am PC.

## Teil A: Supabase (die gemeinsame Datenbank)

1. **Konto anlegen:** auf https://supabase.com „Start your project“ klicken. Die Anmeldung geht auch mit deinem GitHub-Konto.
2. **Projekt anlegen:** „New project“ wählen.
   - Name: `familienapp`
   - Region: **Central EU (Frankfurt)**
   - Datenbank-Passwort: ein beliebiges sicheres Passwort, das du dir notierst. In der App wird es nicht gebraucht.
   - Ein bis zwei Minuten warten, bis das Projekt bereit ist.
3. **Datenbank einrichten:** Links auf **SQL Editor** gehen, dann „New query“. Den kompletten Inhalt der Datei `supabase/schema.sql` einfügen und **Run** klicken. Unten sollte „Success“ erscheinen.
4. **Fremde Anmeldungen sperren:** Links auf **Authentication** gehen, dann **Sign In / Providers**. Dort „Allow new users to sign up“ **ausschalten** und speichern. So kann sich niemand außer euch ein Konto anlegen.
5. **Konten für die Familie anlegen:** Unter **Authentication**, dann **Users**, auf „Add user“ und „Create new user“ klicken.
   - E-Mail und ein Start-Passwort eingeben, **Auto Confirm User** anhaken.
   - Das für alle vier wiederholen: Mama, Papa, Amelie, Ella.
   - Den Namen, die Farbe und den Avatar stellt danach jeder selbst in der App ein. Auch das Passwort lässt sich dort ändern.
6. **Schlüssel kopieren:** Unter **Project Settings**, dann **API Keys** (bzw. **Data API**) findest du:
   - die **Project URL**, z. B. `https://abcdefgh.supabase.co`
   - den **Publishable key**, oder bei älteren Projekten den **anon public** Key
   
   Beide trägst du in die Datei `config.js` ein:
   ```js
   export const SUPABASE_URL = 'https://abcdefgh.supabase.co';
   export const SUPABASE_KEY = 'sb_publishable_…';
   ```
   Diesen Schlüssel darf man öffentlich sehen. Geschützt wird alles durch den Login und die Regeln aus Schritt 3.

## Teil B: GitHub (wo die App liegt)

7. **Neues Repository** auf github.com anlegen: Name `familienapp`, **Public**.
8. **Dateien hochladen:** Im Repository auf „Add file“ und dann „Upload files“ klicken. Den **Inhalt** des entpackten Ordners hineinziehen, also `index.html`, `app.js` und die übrigen Dateien sowie den Ordner `icons`. Dann „Commit changes“ klicken.
9. **Seite einschalten:** Unter **Settings**, dann **Pages**, bei Source „Deploy from a branch“ wählen, dann Branch `main` und `/ (root)` und **Save** klicken.
   Nach ca. 1 Minute ist die App erreichbar unter:
   `https://DEIN-GITHUB-NAME.github.io/familienapp/`

## Teil C: Auf die Handys

10. Die Adresse auf jedem Handy öffnen und sich mit der eigenen E-Mail und dem Passwort anmelden.
11. Die App auf den Home-Bildschirm legen:
    - **Android (Chrome):** Menü ⋮, dann „App installieren“ bzw. „Zum Startbildschirm hinzufügen“
    - **iPhone (Safari, nicht Chrome!):** Teilen-Symbol, dann „Zum Home-Bildschirm“
12. Im Profil (unten rechts) den Namen, die Farbe und den Avatar einstellen. Das Start-Passwort ändern.

## Gut zu wissen

- **Updates:** Wenn ich neue Versionen schreibe, lädst du die geänderten Dateien einfach erneut zu GitHub hoch. Die Handys holen sich die neue Version beim nächsten Öffnen automatisch. Die Datei `config.js` musst du dabei **nicht** überschreiben.
- **Pause bei Nichtnutzung:** Kostenlose Supabase-Projekte werden nach ca. einer Woche **ohne jede Nutzung** pausiert. Wenn ihr die App regelmäßig nutzt, passiert das nicht. Falls doch, kannst du das Projekt im Supabase-Dashboard mit einem Klick auf „Restore“ wieder starten.
- **Erledigte Aufgaben** werden nach 30 Tagen automatisch gelöscht. Wiederkehrende Aufgaben springen beim Abhaken auf den nächsten Termin.
