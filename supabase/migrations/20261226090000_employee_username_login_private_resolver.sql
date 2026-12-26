create unique index if not exists profiles_username_normalized_unique on public.profiles (lower(btrim(username)));
create table private.staff_login_attempts(
 code_hash text primary key, window_start timestamptz not null, attempts integer not null
);
revoke all on private.staff_login_attempts from public,anon,authenticated;
create function public.staff_login_target(p_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare normalized text:=lower(btrim(p_code)); n int; target record;
begin
 if normalized is null or length(normalized)<1 or length(normalized)>128 then return null;end if;
 delete from private.staff_login_attempts where window_start<now()-interval '10 minutes';
 insert into private.staff_login_attempts as a(code_hash,window_start,attempts)
 values(md5(normalized),clock_timestamp(),1)
 on conflict(code_hash) do update set attempts=case when a.window_start<=now()-interval '5 minutes' then 1 else least(a.attempts+1,11) end,
 window_start=case when a.window_start<=now()-interval '5 minutes' then clock_timestamp() else a.window_start end
 returning attempts into n;
 if n>10 then return null;end if;
 select p.id,u.email into target from public.profiles p join auth.users u on u.id=p.id
 where lower(btrim(p.username))=normalized and p.is_active and not exists(select 1 from private.producer_access a where a.user_id=p.id);
 if not found or target.email is null then return jsonb_build_object('id',null,'email',null);end if;
 return jsonb_build_object('id',target.id,'email',target.email);
end $$;
revoke all on function public.staff_login_target(text) from public,anon,authenticated;
grant execute on function public.staff_login_target(text) to service_role;