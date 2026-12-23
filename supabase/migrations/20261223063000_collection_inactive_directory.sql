create or replace function public.collection_inactive_directory()
returns table(id uuid,full_name text,account_code text)
language sql stable security definer set search_path=''
as $$
 select p.id,p.full_name,p.account_code from public.producers p
 where p.is_active=false and auth.uid() is not null
 and private.has_permission('collection.create')
 and (private.has_permission('producers.manage') or
 (private.has_permission('producers.view') and exists(
 select 1 from public.employee_vehicle_assignments a join public.collection_runs r
 on r.driver_id=a.user_id and r.vehicle_id=a.vehicle_id
 where a.user_id=auth.uid() and r.status='ACTIVE'
 and r.business_date=private.resolve_business_date(now()) and r.shift=private.resolve_shift(now()))))
$$;
revoke all on function public.collection_inactive_directory() from public,anon,authenticated;
grant execute on function public.collection_inactive_directory() to authenticated;