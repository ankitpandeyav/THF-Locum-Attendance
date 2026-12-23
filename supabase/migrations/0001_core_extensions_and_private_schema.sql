-- Migration 0001: Core extensions, private schema, sequence, and utility functions
-- Project: THF-Locum-Attendance

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Sequence for auto-generating unique Locum IDs (THF-LC-0001, THF-LC-0002, ...)
create sequence if not exists private.locum_id_seq start with 1 increment by 1 no cycle;

-- Generic updated_at trigger helper
create or replace function private.handle_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := timezone('utc', now());
  return new;
end;
$$;

-- Haversine distance in metres between two WGS84 coordinate pairs
create or replace function private.haversine_meters(
  lat1 numeric,
  lon1 numeric,
  lat2 numeric,
  lon2 numeric
)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  r constant double precision := 6371000.0;
  dlat double precision;
  dlon double precision;
  a double precision;
  c double precision;
begin
  if lat1 is null or lon1 is null or lat2 is null or lon2 is null then
    return null;
  end if;
  dlat := radians((lat2 - lat1)::double precision);
  dlon := radians((lon2 - lon1)::double precision);
  a := sin(dlat / 2.0) * sin(dlat / 2.0)
     + cos(radians(lat1::double precision)) * cos(radians(lat2::double precision))
     * sin(dlon / 2.0) * sin(dlon / 2.0);
  c := 2.0 * atan2(sqrt(a), sqrt(greatest(0.0, 1.0 - a)));
  return round((r * c)::numeric, 2);
end;
$$;

revoke execute on function private.haversine_meters(numeric, numeric, numeric, numeric) from public, anon;
grant execute on function private.haversine_meters(numeric, numeric, numeric, numeric) to authenticated, service_role;

-- Safe Locum ID generator
create or replace function private.next_locum_id()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  seq_val bigint;
begin
  seq_val := nextval('private.locum_id_seq');
  return 'THF-LC-' || lpad(seq_val::text, greatest(4, length(seq_val::text)), '0');
end;
$$;

revoke execute on function private.next_locum_id() from public, anon, authenticated;
grant execute on function private.next_locum_id() to service_role;
