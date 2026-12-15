begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;
alter table public.booking_calendar_config add column dispatch_id uuid;
create function public.dispatch_booking_digest() returns void language plpgsql set search_path = '' as $$
declare
  local_now timestamp := now() at time zone 'Asia/Jerusalem';
  ticket uuid;
begin
  if local_now::time < time '08:30' or local_now::time >= time '09:00'
     or exists(select 1 from public.booking_digest_runs where day=local_now::date)
  then return; end if;
  update public.booking_calendar_config set dispatch_id=gen_random_uuid() where singleton returning dispatch_id into ticket;
  perform net.http_post(url:='https://www.smartcar.co.il/api/cron/booking-digest',
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||ticket::text),
    body:='{}'::jsonb,timeout_milliseconds:=25000);
end $$;
revoke all on function public.dispatch_booking_digest() from public,anon,authenticated;
select cron.schedule('smartcar-booking-digest','30,35,40,45,50,55 5,6 * * *','select public.dispatch_booking_digest()');
commit;
