-- Fifth expert category: navigation and radio (radar, ECDIS, gyro, AIS, GMDSS).
alter type public.case_category add value if not exists 'Nav & Radio';

update public.settings
   set seller = jsonb_set(seller, '{tagline}', to_jsonb('Remote troubleshooting • Technical • Electrical • IT • Marine • Nav & Radio'::text))
 where seller->>'tagline' = 'Remote troubleshooting • Technical • Electrical • IT • Marine';
