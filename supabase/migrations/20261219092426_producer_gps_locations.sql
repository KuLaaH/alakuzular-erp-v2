alter table public.producers add column location_latitude double precision, add column location_longitude double precision, add column location_accuracy double precision, add column location_saved_at timestamptz,
add constraint producers_location_valid check (
(location_latitude is null and location_longitude is null and location_accuracy is null and location_saved_at is null) or
(location_latitude is not null and location_longitude is not null and location_accuracy is not null and location_saved_at is not null and location_latitude between -90 and 90 and location_longitude between -180 and 180 and location_accuracy >= 0 and location_accuracy < 'Infinity'::double precision));
CREATE OR REPLACE FUNCTION public.save_producer_location(p_producer_id uuid, p_latitude double precision, p_longitude double precision, p_accuracy double precision, p_replace boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare old_row public.producers%rowtype; new_row public.producers%rowtype; can_manage boolean; changed boolean:=false;
begin
 can_manage:=private.has_permission('producers.manage');
 if auth.uid() is null or (can_manage is not true and (private.has_permission('collection.create') is not true or private.has_permission('producers.view') is not true)) then raise exception 'Konum kaydetme yetkiniz yok' using errcode='42501'; end if;
 if p_replace is null or (p_replace and can_manage is not true) then raise exception 'Mevcut konumu yalnızca müstahsil yönetim yetkisi olanlar güncelleyebilir' using errcode='42501'; end if;
 if p_latitude is null or not (p_latitude between -90 and 90) or p_longitude is null or not (p_longitude between -180 and 180) or p_accuracy is null or not (p_accuracy>=0 and p_accuracy<'Infinity'::double precision) then raise exception 'Geçersiz konum bilgisi' using errcode='22023'; end if;
 select * into old_row from public.producers where id=p_producer_id and is_active for update;
 if not found then raise exception 'Aktif müstahsil bulunamadı' using errcode='P0001'; end if;
 new_row:=old_row;
 if old_row.location_latitude is null or p_replace then
 update public.producers set location_latitude=p_latitude,location_longitude=p_longitude,location_accuracy=p_accuracy,location_saved_at=clock_timestamp() where id=p_producer_id returning * into new_row;
 changed:=true;
 insert into public.audit_logs(user_id,action,table_name,record_id,old_data,new_data) values(auth.uid(),'SAVE_PRODUCER_LOCATION','producers',p_producer_id,jsonb_build_object('latitude',old_row.location_latitude,'longitude',old_row.location_longitude,'accuracy',old_row.location_accuracy,'saved_at',old_row.location_saved_at),jsonb_build_object('latitude',new_row.location_latitude,'longitude',new_row.location_longitude,'accuracy',new_row.location_accuracy,'saved_at',new_row.location_saved_at));
 end if;
 return jsonb_build_object('location_latitude',new_row.location_latitude,'location_longitude',new_row.location_longitude,'location_accuracy',new_row.location_accuracy,'location_saved_at',new_row.location_saved_at,'changed',changed);
end $function$
;
revoke all on function public.save_producer_location(uuid,double precision,double precision,double precision,boolean) from public,anon;
grant execute on function public.save_producer_location(uuid,double precision,double precision,double precision,boolean) to authenticated;