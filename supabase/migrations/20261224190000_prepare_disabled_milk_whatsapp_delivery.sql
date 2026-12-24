alter table private.milk_wa_delay add column connected boolean not null default false, add column enabled_since timestamptz;
create table private.wa_optin(
 producer_id uuid primary key references public.producers(id) on delete cascade,
 phone text not null, approved_at timestamptz not null default clock_timestamp(), recorded_by uuid not null);
create table private.wa_delivery(
 producer_id uuid not null, day date not null, shift text not null,
 state text not null check(state in ('sending','accepted','retry','review','failed')),
 attempts int not null default 1, token uuid not null unique default gen_random_uuid(),
 updated timestamptz not null default clock_timestamp(), primary key(producer_id,day,shift));
revoke all on private.wa_optin,private.wa_delivery from public,anon,authenticated;
create function private.wa_mobile(v text) returns text language sql immutable set search_path='' as $$
 select case when n ~ '^5[0-9]{9}$' then '90'||n end from (select regexp_replace(regexp_replace(v,'[[:space:]()+.-]','','g'),'^(0090|90|0)','') n) t
$$;
create function public.wa_controls(pid uuid default null, allowed boolean default null, turn_on boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare mobile text;
begin
 if (private.is_system_admin() and private.has_permission('settings.manage') and private.has_permission('producers.private')) is not true then raise exception 'Yetki gerekli';end if;
 if turn_on is true then
 update private.milk_wa_delay set enabled_since=coalesce(enabled_since,clock_timestamp()) where connected;
 if not found then raise exception 'Meta bağlantısı hazır değil';end if;
 elsif turn_on is false then update private.milk_wa_delay set enabled_since=null; end if;
 if pid is not null and allowed is not null then
 delete from private.wa_optin where producer_id=pid;
 if allowed then
 select private.wa_mobile(d.phone) into mobile from public.producer_private_details d join public.producers p on p.id=d.producer_id where p.is_active and p.id=pid;
 if mobile is null then raise exception 'Telefon gerekli'; end if;
 insert into private.wa_optin(producer_id,phone,recorded_by) values(pid,mobile,auth.uid());
 end if;
 end if;
 return (select jsonb_build_object('ready',connected,'enabled',connected and enabled_since is not null,
 'people',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'code',p.account_code,'last',right(private.wa_mobile(d.phone),4),'ok',coalesce(o.phone=private.wa_mobile(d.phone),false)) order by p.full_name)
 from public.producers p left join public.producer_private_details d on d.producer_id=p.id left join private.wa_optin o on o.producer_id=p.id where p.is_active),'[]'),
 'issues',(select count(*) from private.wa_delivery where state in ('review','failed') or state='sending' and updated<now()-interval '10 minutes'))
 from private.milk_wa_delay);
end $$;
revoke execute on function public.wa_controls(uuid,boolean,boolean) from public,anon;
grant execute on function public.wa_controls(uuid,boolean,boolean) to authenticated;

create function public.wa_claim() returns jsonb language plpgsql security definer set search_path='' as $$
declare r record; k uuid;
begin
 if not exists(select from private.milk_wa_delay where connected and enabled_since is not null) then return null;end if;
 for r in
 select m.producer_id,m.business_date,m.shift,o.phone,m.quantity_liters,
 (select sum(x.quantity_liters) from public.milk_collection_items x where x.status='ACTIVE' and x.producer_id=m.producer_id and x.business_date=m.business_date) total
 from private.milk_wa_preview w join public.milk_collection_items m on m.id=w.item_id
 join public.producers p on p.id=m.producer_id and p.is_active
 join public.producer_private_details d on d.producer_id=p.id
 join private.wa_optin o on o.producer_id=p.id and o.phone=private.wa_mobile(d.phone)
 cross join private.milk_wa_delay s
 left join private.wa_delivery l on (l.producer_id,l.day,l.shift)=(p.id,m.business_date,m.shift)
 where s.connected and m.status='ACTIVE' and m.shift in ('MORNING','EVENING') and m.quantity_liters>0
 and m.created_at>=s.enabled_since and m.collected_at>=s.enabled_since and m.collected_at>=o.approved_at
 and m.collected_at>now()-interval '24 hours' and m.collected_at<=now()
 and w.changed_at+make_interval(mins=>s.minutes)<=now()
 and (m.shift='MORNING' or not exists(select from private.milk_wa_preview z join public.milk_collection_items y on y.id=z.item_id where y.producer_id=p.id and y.business_date=m.business_date and z.changed_at+make_interval(mins=>s.minutes)>now()))
 and (l.state is null or (l.state='retry' and l.attempts<3 and l.updated+interval '5 minutes'*l.attempts<=now()))
 order by w.changed_at limit 1 for update of w skip locked
 loop
 insert into private.wa_delivery as a(producer_id,day,shift,state) values(r.producer_id,r.business_date,r.shift,'sending')
 on conflict(producer_id,day,shift) do update set state='sending',attempts=a.attempts+1,token=gen_random_uuid(),updated=clock_timestamp()
 where a.state='retry' and a.attempts<3 and a.updated+interval '5 minutes'*a.attempts<=now() returning token into k;
 if k is not null then return to_jsonb(r)||jsonb_build_object('token',k);end if;
 end loop;
 return null;
end $$;
create function public.wa_finish(k uuid,result text) returns void language sql security definer set search_path='' as $$
 update private.wa_delivery set state=case when result='retry' and attempts>=3 then 'failed' else result end, updated=clock_timestamp()
 where token=k and state='sending' and result in ('retry','failed','review','accepted')
$$;
revoke execute on function public.wa_claim(), public.wa_finish(uuid,text) from public,anon,authenticated;
grant execute on function public.wa_claim(), public.wa_finish(uuid,text) to service_role;