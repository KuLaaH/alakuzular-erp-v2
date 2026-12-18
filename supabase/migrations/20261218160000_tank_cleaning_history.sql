create or replace function public.record_tank_cleaning(p_tank_id uuid,p_notes text,p_empty boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare liters numeric;
begin
 if private.has_permission('quality.approve') is not true then raise exception 'Temizlik kaydı yetkiniz yok'; end if;
 if nullif(trim(p_notes),'') is null or length(p_notes)>1000 then raise exception 'Açıklama girin (en fazla 1000 karakter).'; end if;
 perform 1 from public.storage_tanks where id=p_tank_id and is_active for update;
 if not found then raise exception 'Aktif tank bulunamadı'; end if;
 perform pg_catalog.pg_advisory_xact_lock(821202616);
 liters:=private.tank_balance(p_tank_id);
 if liters is null or liters<0 or (liters=0) is distinct from p_empty then raise exception 'Tank durumu değişti. Ekranı yenileyin.'; end if;
 if liters=0 then return public.confirm_tank_cleaning(p_tank_id,trim(p_notes)); end if;
 insert into public.audit_logs(user_id,action,table_name,record_id,new_data) values(auth.uid(),'RECORD_TANK_CLEANING','storage_tanks',p_tank_id,jsonb_build_object('notes',trim(p_notes),'stock_liters',liters,'quality_reset',false,'confirmed_at',clock_timestamp()));
 return p_tank_id;
end $$;
create or replace function public.tank_cleaning_history() returns table(tank_id uuid,logged_at timestamptz,notes text,stock_liters numeric) language sql stable security definer set search_path='' as $$
select t.id,h.created_at,h.new_data->>'notes',case when h.action='CONFIRM_TANK_CLEANING' then 0 else (h.new_data->>'stock_liters')::numeric end
from public.storage_tanks t cross join lateral (
select a.created_at,a.action,a.new_data from public.audit_logs a where a.table_name='storage_tanks' and a.record_id=t.id and a.action in ('CONFIRM_TANK_CLEANING','RECORD_TANK_CLEANING') order by a.created_at desc limit 10
) h where t.is_active and (private.has_permission('warehouse.view') or private.has_permission('quality.view')) order by h.created_at desc
$$;
revoke all on function public.record_tank_cleaning(uuid,text,boolean),public.tank_cleaning_history() from public,anon;
grant execute on function public.record_tank_cleaning(uuid,text,boolean),public.tank_cleaning_history() to authenticated;