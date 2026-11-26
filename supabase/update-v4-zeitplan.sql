-- FamilienApp – Zeitplan für Erinnerungen
-- Erst ausführen, NACHDEM die Edge Function „erinnerungen“ angelegt ist.
-- Ruft den Erinnerungs-Dienst alle 15 Minuten auf.

select cron.unschedule('familienapp-erinnerungen')
where exists (select 1 from cron.job where jobname = 'familienapp-erinnerungen');

select cron.schedule(
  'familienapp-erinnerungen',
  '*/15 * * * *',
  $$
  select net.http_post(
    url     := 'https://pzwnrvpazhukvoddqyyh.supabase.co/functions/v1/erinnerungen',
    headers := '{"Content-Type": "application/json", "x-cron-secret": "agw8i-nN4rrtPtZTNfZnTcGVDyWXScnm"}'::jsonb,
    body    := '{}'::jsonb
  );
  $$
);
