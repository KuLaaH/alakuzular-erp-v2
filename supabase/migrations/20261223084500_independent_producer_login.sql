CREATE OR REPLACE FUNCTION public.manage_producer_portal(p_id uuid, p_action text DEFAULT 'info'::text, p_user uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.producers%rowtype; a private.producer_access%rowtype; begin
 if private.can_manage_users() is not true or private.has_permission('producers.manage') is not true then raise exception 'Yönetici yetkisi gerekli'; end if;
 select * into strict p from public.producers where id=p_id for update;
 select * into a from private.producer_access where producer_id=p_id;
 if p_action='disable' then
  update private.producer_access set enabled=false,changed_at=now(),changed_by=auth.uid() where producer_id=p_id returning * into a;
 elsif p_action='enable' then
  if not p.is_active or not exists(select 1 from auth.users u where u.id=p_user and u.raw_app_meta_data->>'producer_portal'=p.id::text
   and u.email ~ '^m-[a-z0-9][a-z0-9_-]{2,31}@portal[.]alakuzu[.]invalid$' and u.deleted_at is null)
   or exists(select from public.profiles where id=p_user) then raise exception 'Müstahsil hesabı eşleştirilemedi'; end if;
  insert into private.producer_access values(p_id,p_user,true,clock_timestamp(),auth.uid())
   on conflict(producer_id) do update set enabled=true,changed_at=clock_timestamp(),changed_by=auth.uid()
   where private.producer_access.user_id=p_user returning * into strict a;
 elsif p_action is distinct from 'info' then raise exception 'Geçersiz işlem';end if;
 return jsonb_build_object('code',p.account_code,'login_code',(select substring(split_part(u.email,'@',1) from 3) from auth.users u where u.id=a.user_id and u.raw_app_meta_data->>'producer_portal'=p.id::text and u.email like 'm-%@portal.alakuzu.invalid'),'user_id',a.user_id,'enabled',coalesce(a.enabled,false),'active',p.is_active);
end $function$
;
drop trigger pause_changed_producer_access on public.producers;
create trigger pause_changed_producer_access after update of is_active on public.producers for each row when (new.is_active=false) execute function private.pause_changed_producer_access();
