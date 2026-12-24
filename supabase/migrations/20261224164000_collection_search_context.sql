create function public.collection_search_context(p_run uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r public.collection_runs%rowtype;
begin
if (auth.uid() is not null and private.has_permission('collection.create') and private.has_permission('producers.view')) is not true then raise exception 'Yetki gerekli' using errcode='42501';end if;
select * into r from public.collection_runs where id=p_run and driver_id=auth.uid() and status='ACTIVE';
if not found then raise exception 'Aktif araç kaydı bulunamadı' using errcode='42501';end if;
return jsonb_build_object('id',r.id,'assigned',r.route_id,
'routes',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.route_name,'code',a.route_code,'ids',(
 select jsonb_agg(s.producer_id order by s.stop_order,s.id) from public.route_producers s join public.producers p on p.id=s.producer_id where s.route_id=a.id and p.is_active
)) order by a.route_name,a.id) from public.routes a where a.is_active and (r.route_id is null or a.id=r.route_id) and exists(select 1 from public.route_producers b join public.producers p on p.id=b.producer_id where b.route_id=a.id and p.is_active)),'[]'::jsonb),
'done',coalesce((select jsonb_agg(m.producer_id) from public.milk_collection_items m where m.business_date=r.business_date and m.shift=r.shift and m.status='ACTIVE'),'[]'::jsonb));
end $$;
revoke all on function public.collection_search_context(uuid) from public,anon,authenticated;
grant execute on function public.collection_search_context(uuid) to authenticated;