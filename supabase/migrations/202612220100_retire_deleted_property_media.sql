begin;

create table public.retired_property_media (
  path text primary key
);
alter table public.retired_property_media enable row level security;

-- A retired key must not be added back while its object is being removed.
create function public.reject_retired_property_media()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1
    from jsonb_array_elements(new.photos) as f(photo)
    join public.retired_property_media r
      on r.path in (f.photo->>'path', f.photo->>'thumbnailPath')
  ) then
    raise exception 'Uma das fotos foi excluída. Recarregue o imóvel.';
  end if;
  return new;
end;
$$;

create trigger reject_retired_property_media
before insert or update of photos on public.dashboard_properties
for each row execute function public.reject_retired_property_media();

create table public.property_media_removals (
  property_id text not null,
  path text not null,
  primary key (property_id, path)
);
alter table public.property_media_removals enable row level security;
grant select, delete on public.property_media_removals to service_role;

create function public.queue_removed_property_media()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  remaining_photos jsonb := '[]'::jsonb;
begin
  if tg_op = 'UPDATE' then remaining_photos := new.photos; end if;
  insert into public.property_media_removals(property_id, path)
  select old.id, k.path
  from jsonb_array_elements(old.photos) as f(photo)
  cross join lateral (values (f.photo->>'path'), (f.photo->>'thumbnailPath')) as k(path)
  where k.path ~ '^r2/[a-f0-9-]{36}[.](jpg|png|webp)$'
    and not (
      remaining_photos @> jsonb_build_array(jsonb_build_object('path', k.path))
      or remaining_photos @> jsonb_build_array(jsonb_build_object('thumbnailPath', k.path))
    )
  on conflict do nothing;
  return null;
end;
$$;

create trigger queue_removed_property_media
after delete or update of photos on public.dashboard_properties
for each row execute function public.queue_removed_property_media();

create function public.retire_property_media(target_id text, delete_property boolean)
returns text[] language plpgsql security invoker set search_path = '' as $$
declare
  retired_paths text[];
begin
  -- Serialize the reference check with changes to any property.
  lock table public.dashboard_properties in share row exclusive mode;
  if delete_property then
    delete from public.dashboard_properties where id = target_id;
  end if;

  insert into public.retired_property_media(path)
  select r.path from public.property_media_removals r
  where r.property_id = target_id
    and not exists (
      select 1 from public.dashboard_properties p
      where p.photos @> jsonb_build_array(jsonb_build_object('path', r.path))
         or p.photos @> jsonb_build_array(jsonb_build_object('thumbnailPath', r.path))
    )
  on conflict do nothing;

  select coalesce(array_agg(r.path), array[]::text[]) into retired_paths
  from public.property_media_removals r
  join public.retired_property_media t on t.path = r.path
  where r.property_id = target_id;
  return retired_paths;
end;
$$;

revoke all on function public.retire_property_media(text, boolean) from public, anon, authenticated;
grant execute on function public.retire_property_media(text, boolean) to service_role;
grant select, insert on public.retired_property_media to service_role;

commit;
