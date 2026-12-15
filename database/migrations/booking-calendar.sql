begin;
set local lock_timeout = '3s';
create table public.booking_branch_updates (
  booking_id text primary key references public.bookings(id) on delete cascade,
  agent text not null check (length(trim(agent)) between 2 and 50),
  notified_at timestamptz not null default now()
);
create table public.booking_calendar_config (
  singleton boolean primary key default true check (singleton),
  topic uuid not null default gen_random_uuid()
);
insert into public.booking_calendar_config default values;
create table public.booking_digest_runs (
  day date primary key, sent_at timestamptz not null default now()
);
alter table public.booking_branch_updates enable row level security;
alter table public.booking_calendar_config enable row level security;
alter table public.booking_digest_runs enable row level security;
revoke all on public.booking_branch_updates, public.booking_calendar_config, public.booking_digest_runs from public, anon, authenticated;
grant select on public.booking_calendar_config to service_role;
grant select,insert on public.booking_digest_runs to service_role;
grant select,insert,delete on public.booking_branch_updates to service_role;

-- Serialise acknowledgements with booking edits. A stale screen cannot overwrite a colleague.
create function public.record_branch_update(bid text, version_at timestamptz, agent_name text, previous_time timestamptz)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform 1 from public.bookings where id=bid and status in ('CONFIRMED','ACTIVE')
    and coalesce(source,'') not in ('driver','phone') and updated_at=version_at for update;
  if not found then return false; end if;
  if agent_name is null then
    delete from public.booking_branch_updates where booking_id=bid and notified_at=previous_time;
  else
    insert into public.booking_branch_updates(booking_id,agent) values(bid,trim(agent_name)) on conflict do nothing;
  end if;
  return found;
end $$;
revoke all on function public.record_branch_update(text,timestamptz,text,timestamptz) from public,anon,authenticated;
grant execute on function public.record_branch_update(text,timestamptz,text,timestamptz) to service_role;

-- Send an empty invalidation only. A realtime outage must not block approval.
create function public.signal_booking_calendar() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='bookings' and tg_op='UPDATE' then
    if new.status not in ('CONFIRMED','ACTIVE') or
       (old.pickup_date,old.dropoff_date,old.pickup_time,old.return_time,old.pickup_location,old.dropoff_location,old.vehicle_id)
       is distinct from
       (new.pickup_date,new.dropoff_date,new.pickup_time,new.return_time,new.pickup_location,new.dropoff_location,new.vehicle_id)
    then delete from public.booking_branch_updates where booking_id=new.id;
    end if;
  end if;
  begin
    perform realtime.send('{}'::jsonb,'changed','calendar-'||topic::text,false) from public.booking_calendar_config;
  exception when others then raise warning 'calendar signal unavailable';
  end;
  return null;
end $$;
revoke all on function public.signal_booking_calendar() from public,anon,authenticated;
create trigger calendar_booking_signal after insert or update or delete on public.bookings for each row execute function public.signal_booking_calendar();
create trigger calendar_branch_signal after insert or delete on public.booking_branch_updates for each row execute function public.signal_booking_calendar();
notify pgrst, 'reload schema';
commit;
