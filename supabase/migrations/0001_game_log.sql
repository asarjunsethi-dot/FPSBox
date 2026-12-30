-- The game log: one row for each finished round. Nobody can touch the table itself.
-- The game may only call the two functions below, and they check everything they are given.
create table public.rounds (
  id bigint generated always as identity primary key,
  played_at timestamptz not null default now(),
  room text not null,          -- never handed out: it is the invitation to that room
  round smallint not null,
  results jsonb not null       -- [{ "name", "downs", "deaths" }]
);
create index rounds_played_at on public.rounds (played_at desc);
alter table public.rounds enable row level security;
revoke all on public.rounds from public, anon, authenticated;

create function public.log_round(p_room text, p_round int, p_results jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare cleaned jsonb;
begin
  if p_room is null or p_room !~ '^[a-z0-9]{4,12}$' or p_round is null or p_round not between 0 and 255
     or p_results is null or jsonb_typeof(p_results) <> 'array' or jsonb_array_length(p_results) not between 1 and 6 then
    raise exception 'invalid round';
  end if;
  -- keep only the three known fields, at sensible sizes
  select jsonb_agg(jsonb_build_object(
    'name', left(regexp_replace(coalesce(p ->> 'name', 'Player'), '[[:cntrl:]]', '', 'g'), 16),
    'downs', case when p ->> 'downs' ~ '^\d{1,2}$' then (p ->> 'downs')::int else 0 end,
    'deaths', case when p ->> 'deaths' ~ '^\d{1,3}$' then (p ->> 'deaths')::int else 0 end))
  into cleaned from jsonb_array_elements(p_results) p;
  perform pg_advisory_xact_lock(724001); -- one at a time, so the limits below hold
  if exists (select 1 from public.rounds where room = p_room and played_at > now() - interval '10 seconds') then return; end if;
  if (select count(*) from public.rounds where played_at > now() - interval '1 day') >= 2000 then return; end if;
  insert into public.rounds (room, round, results) values (p_room, p_round, cleaned);
end $$;

-- For the copy kept on GitHub. Leaves the room out.
create function public.rounds_after(p_id bigint default 0) returns table (id bigint, played_at timestamptz, round smallint, results jsonb)
language sql stable security definer set search_path = '' as $$
  select r.id, r.played_at, r.round, r.results from public.rounds r where r.id > coalesce(p_id, 0) order by r.id limit 1000
$$;

revoke all on function public.log_round(text, int, jsonb), public.rounds_after(bigint) from public;
grant execute on function public.log_round(text, int, jsonb), public.rounds_after(bigint) to anon;
