insert into public.roles(code,name,description) values ('FLEET_WATCH','Canlı süt takibi','Araç ve süt alımlarını yalnızca görüntüler');
insert into public.permissions(code,name,module) values ('fleet_watch.view','Canlı süt takibini görüntüle','collection');
insert into public.role_permissions(role_id,permission_id) select r.id,p.id from public.roles r cross join public.permissions p where r.code in ('ADMIN','FLEET_WATCH') and p.code='fleet_watch.view';
create or replace function public.fleet_milk_snapshot() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date := (now() at time zone 'Europe/Istanbul' - interval '5 hours')::date;
begin
if (auth.uid() is not null and private.has_permission('fleet_watch.view')) is not true then raise exception 'Yetki gerekli' using errcode='42501';end if;
return jsonb_build_object('day',today,'at',now(),'cars',coalesce((
 select jsonb_agg(jsonb_build_object('plate',v.plate_number,
 'assigned',coalesce((select string_agg(p.full_name,', ' order by p.full_name) from public.employee_vehicle_assignments a join public.profiles p on p.id=a.user_id where p.is_active and a.vehicle_id=v.id),''),
 'capacity',(select sum(t.capacity_liters) from public.vehicle_tanks t where t.vehicle_id=v.id and t.is_active and not coalesce(t.is_archived,false)),
 'runs',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'day',r.business_date,'shift',r.shift,'driver',u.full_name,'state',r.status,
 'route',rt.route_name,
 'remaining',(select coalesce(jsonb_agg(p.full_name order by rp.stop_order),'[]') from public.route_producers rp join public.producers p on p.id=rp.producer_id where rp.route_id=r.route_id and p.is_active and not exists(select from public.milk_collection_items i where i.status='ACTIVE' and i.business_date=r.business_date and i.shift=r.shift and i.producer_id=p.id)),
 'items',(select coalesce(jsonb_agg(jsonb_build_object('name',p.full_name,'by',c.full_name,'pid',m.producer_id,'at',m.collected_at,'litres',m.quantity_liters,'lat',p.location_latitude,'lng',p.location_longitude) order by m.collected_at desc,m.id),'[]') from public.milk_collection_items m left join public.producers p on p.id=m.producer_id left join public.profiles c on c.id=m.collected_by where m.run_id=r.id and m.status='ACTIVE')
 ) order by (r.status in ('ACTIVE','COMPLETED')) desc,r.created_at desc) from public.collection_runs r left join public.profiles u on u.id=r.driver_id left join public.routes rt on rt.id=r.route_id where r.vehicle_id=v.id and (r.status in ('ACTIVE','COMPLETED') or (r.status='DELIVERED' and r.business_date=today))),'[]')
 ) order by v.plate_number) from public.vehicles v where v.is_active or exists(select from public.collection_runs a where a.vehicle_id=v.id and (a.status in ('ACTIVE','COMPLETED') or (a.status='DELIVERED' and a.business_date=today)))
),'[]'));
end $$;
revoke all on function public.fleet_milk_snapshot() from public,anon;
grant execute on function public.fleet_milk_snapshot() to authenticated;