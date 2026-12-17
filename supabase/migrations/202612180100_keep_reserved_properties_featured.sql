begin;
drop index if exists public.dashboard_properties_featured_slot_unique;
create unique index dashboard_properties_featured_slot_unique
 on public.dashboard_properties ((portal_data->>'featuredSlot'))
 where status in ('active', 'reserved', 'closed') and not off_market and portal_data->>'featuredSlot' is not null;
commit;
