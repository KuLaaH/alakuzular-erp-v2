alter table public.employee_vehicle_assignments drop constraint employee_vehicle_assignments_pkey,drop constraint employee_vehicle_assignments_vehicle_id_key,add primary key(user_id,vehicle_id);
create index employee_vehicle_assignments_vehicle_idx on public.employee_vehicle_assignments(vehicle_id);

create function public.set_employee_vehicles(p_user_id uuid,p_vehicle_ids uuid[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or private.can_manage_users() is not true then raise exception 'Personel yönetim yetkiniz yok';end if;
 if p_user_id=auth.uid() or exists(select 1 from public.user_roles ur join public.roles r on r.id=ur.role_id where ur.user_id=p_user_id and r.code='ADMIN') then raise exception 'Korumalı hesap';end if;
 perform 1 from public.profiles where id=p_user_id for update;
 if not found then raise exception 'Personel bulunamadı';end if;
 if p_vehicle_ids is null or exists(select from unnest(p_vehicle_ids) x(id) where id is null) then raise exception 'Araç listesi geçersiz';end if;
 if exists(select from unnest(p_vehicle_ids) x(id) where not exists(select from public.vehicles v where v.id=x.id and v.is_active)) then raise exception 'Aktif araç bulunamadı';end if;
 if exists(select from public.collection_runs r where r.driver_id=p_user_id and r.status in ('ACTIVE','COMPLETED') and not(r.vehicle_id=any(p_vehicle_ids))) then raise exception 'Açık toplama veya kantar teslimi olan araç ataması kaldırılamaz';end if;
 delete from public.employee_vehicle_assignments where user_id=p_user_id and not(vehicle_id=any(p_vehicle_ids));
 insert into public.employee_vehicle_assignments(user_id,vehicle_id) select p_user_id,id from unnest(p_vehicle_ids) x(id) on conflict do nothing;
end $$;
create or replace function public.assign_employee_vehicle(p_user_id uuid,p_vehicle_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin perform public.set_employee_vehicles(p_user_id,case when p_vehicle_id is null then array[]::uuid[] else array[p_vehicle_id] end);end $$;
create function public.get_my_collection_vehicles() returns table(vehicle_id uuid,plate_number text,total_capacity_liters numeric,occupied boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or private.has_permission('collection.create') is not true then raise exception 'Süt toplama yetkiniz yok';end if;
 return query select v.id,v.plate_number,coalesce((select sum(t.capacity_liters) from public.vehicle_tanks t where t.vehicle_id=v.id and t.is_active),0),
 exists(select from public.collection_runs r where r.vehicle_id=v.id and r.status in ('ACTIVE','COMPLETED') and (r.driver_id<>auth.uid() or r.status='COMPLETED'))
 from public.employee_vehicle_assignments a join public.vehicles v on v.id=a.vehicle_id where a.user_id=auth.uid() and v.is_active order by v.plate_number;
end $$;
create function public.prepare_selected_collection(p_vehicle_id uuid default null,p_switch boolean default false) returns uuid
language plpgsql security definer set search_path='' as $$
declare v uuid; own public.collection_runs%rowtype; r public.collection_runs%rowtype; d date; s text; n timestamptz:=clock_timestamp(); count_v int; out_id uuid;
begin
 if auth.uid() is null or private.has_permission('collection.create') is not true then raise exception 'Süt toplama yetkiniz yok';end if;
 perform 1 from public.profiles where id=auth.uid() and is_active for update;
 if not found then raise exception 'Personel aktif değil';end if;
 d:=private.resolve_business_date(n);s:=private.resolve_shift(n);
 select * into own from public.collection_runs where driver_id=auth.uid() and status='ACTIVE' for update;
 if p_vehicle_id is not null then v:=p_vehicle_id;
 elsif own.id is not null then v:=own.vehicle_id;
 else
 select count(*),min(a.vehicle_id::text)::uuid into count_v,v from public.employee_vehicle_assignments a join public.vehicles x on x.id=a.vehicle_id and x.is_active where a.user_id=auth.uid();
 if count_v>1 then raise exception 'Kullanacağınız aracı seçin';end if;
 end if;
 if v is null or not exists(select from public.employee_vehicle_assignments a where a.user_id=auth.uid() and a.vehicle_id=v) then raise exception 'Personelinize bu araç plakası tanımlanmamış';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v::text,202612));
 if not exists(select from public.vehicles where id=v and is_active) or not exists(select from public.vehicle_tanks where vehicle_id=v and is_active) then raise exception 'Aktif araç veya tank tanımlanmamış';end if;
 if own.id is not null and own.vehicle_id<>v then
 if ((p_switch is true) or own.business_date<d or (own.business_date=d and own.shift='MORNING' and s='EVENING')) and not exists(select from public.milk_collection_items where run_id=own.id) and not exists(select from public.milk_deliveries where run_id=own.id) and not exists(select from public.collection_run_stops where run_id=own.id) then
 update public.collection_runs set status='CANCELLED',notes=concat_ws(E'\n',notes,'Boş araç toplaması araç değişimiyle kapatıldı.') where id=own.id;
 else raise exception 'Önce açık araçtaki süt toplamasını ve kantar teslimini tamamlayın';end if;
 end if;
 select * into r from public.collection_runs where vehicle_id=v and status in ('ACTIVE','COMPLETED') for update;
 if found then
 if r.driver_id=auth.uid() and r.status='ACTIVE' and r.business_date=d and r.shift=s then return r.id;end if;
 if (r.business_date<d or (r.business_date=d and r.shift='MORNING' and s='EVENING'))
 and (r.driver_id=auth.uid() or r.started_at<n-interval '24 hours')
 and not exists(select from public.milk_collection_items where run_id=r.id)
 and not exists(select from public.milk_deliveries where run_id=r.id)
 and not exists(select from public.collection_run_stops where run_id=r.id) then
 update public.collection_runs set status='CANCELLED',notes=concat_ws(E'\n',notes,'Boş vardiya otomatik kapatıldı.') where id=r.id;
 else raise exception 'Araç başka bir toplamada açık veya kantar teslimi bekliyor';end if;
 end if;
 insert into public.collection_runs(vehicle_id,driver_id,business_date,shift,status,started_at,created_by) values(v,auth.uid(),d,s,'ACTIVE',n,auth.uid()) returning id into out_id;
 return out_id;
end $$;
create or replace function public.prepare_assigned_collection() returns uuid language sql security definer set search_path='' as $$select public.prepare_selected_collection(null,false)$$;
revoke all on function public.set_employee_vehicles(uuid,uuid[]),public.get_my_collection_vehicles(),public.prepare_selected_collection(uuid,boolean) from public,anon;
grant execute on function public.set_employee_vehicles(uuid,uuid[]),public.get_my_collection_vehicles(),public.prepare_selected_collection(uuid,boolean) to authenticated;