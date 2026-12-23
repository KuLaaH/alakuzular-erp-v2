alter table public.vehicle_tanks add column is_archived boolean not null default false,
 add constraint archived_vehicle_tank_inactive check (not is_archived or not is_active);

create function private.guard_fleet_retirement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare target_id uuid;
begin
 if tg_table_name='collection_runs' then
   if new.status in ('PLANNED','ACTIVE') then
     perform 1 from public.vehicles where id=new.vehicle_id and is_active for share;
     if not found then raise exception 'Pasif araçla sefer başlatılamaz.'; end if;
     perform 1 from public.vehicle_tanks where vehicle_id=new.vehicle_id and is_active for share;
     if not found then raise exception 'Araçta aktif tank yok.'; end if;
   end if;
   return new;
 end if;
 if old.is_active and not new.is_active then
   if tg_table_name='vehicles' then target_id:=old.id; else target_id:=old.vehicle_id; end if;
   if exists(select 1 from public.collection_runs where vehicle_id=target_id and status in ('PLANNED','ACTIVE','COMPLETED')) then
     raise exception 'Araçta planlı veya açık sefer var. Önce seferi ve teslimi tamamlayın ya da seferi iptal edin.';
   end if;
 end if;
 return new;
end $$;
revoke all on function private.guard_fleet_retirement() from public,anon,authenticated;
create trigger guard_vehicle_retirement before update of is_active on public.vehicles for each row execute function private.guard_fleet_retirement();
create trigger guard_tank_retirement before update of is_active on public.vehicle_tanks for each row execute function private.guard_fleet_retirement();
create trigger guard_run_fleet before insert or update of vehicle_id,status on public.collection_runs for each row execute function private.guard_fleet_retirement();