begin;

create or replace view public.public_properties with (security_barrier=true) as
select id, created_at, title, reference, operation, destination, type, price_value, currency,
 surface, rooms, bathrooms, status, off_market,
 case when off_market then '' else observations end as observations,
 case when off_market then '[]'::jsonb else photos end as photos,
 case when off_market then '{}'::jsonb else jsonb_build_object(
 'featuredSlot', portal_data->'featuredSlot',
 'translations', coalesce(portal_data->'translations','{}'::jsonb),
 'extras', coalesce(portal_data->'extras','[]'::jsonb),
 'province',portal_data->'province','municipality',portal_data->'municipality',
 'neighborhood',portal_data->'neighborhood','condition',portal_data->'condition',
 'usefulSurface',portal_data->'usefulSurface','builtSurface',portal_data->'builtSurface',
 'numberOfFloors',portal_data->'numberOfFloors',
 'nearCityCenter',portal_data->'nearCityCenter','nearShops',portal_data->'nearShops',
 'nearSchools',portal_data->'nearSchools','nearPharmacy',portal_data->'nearPharmacy',
 'nearParks',portal_data->'nearParks','nearPolice',portal_data->'nearPolice',
 'nearPublicTransport',portal_data->'nearPublicTransport',
 'orientation',portal_data->'orientation','buildingYear',portal_data->'buildingYear',
 'energyConsumptionRating',portal_data->'energyConsumptionRating','energyEmissionsRating',portal_data->'energyEmissionsRating'
 ) end as portal_data, country
from public.dashboard_properties where status in ('active', 'reserved', 'closed');
revoke all on public.public_properties from public;
grant select on public.public_properties to anon, authenticated;

create or replace function public.is_published_property_photo(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.dashboard_properties p
 where p.status in ('active', 'reserved', 'closed') and not p.off_market
 and (p.photos @> jsonb_build_array(jsonb_build_object('path',object_name))
 or p.photos @> jsonb_build_array(jsonb_build_object('thumbnailPath',object_name))))
$$;
revoke all on function public.is_published_property_photo(text) from public;
grant execute on function public.is_published_property_photo(text) to anon, authenticated;

commit;
