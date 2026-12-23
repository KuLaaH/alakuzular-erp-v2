create table private.milk_wa_delay(singleton boolean primary key default true check(singleton), minutes integer not null check(minutes between 1 and 180));
insert into private.milk_wa_delay(minutes) values (5);
create table private.milk_wa_preview(item_id uuid primary key references public.milk_collection_items(id) on delete cascade, changed_at timestamptz not null);
create index milk_wa_preview_time on private.milk_wa_preview(changed_at);
alter table private.milk_wa_delay enable row level security;
alter table private.milk_wa_preview enable row level security;
revoke all on private.milk_wa_delay,private.milk_wa_preview from public,anon,authenticated;
create function private.refresh_milk_wa_preview() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.quantity_liters,old.status,old.shift,old.business_date,old.producer_id) is not distinct from (new.quantity_liters,new.status,new.shift,new.business_date,new.producer_id) then return new; end if;
 delete from private.milk_wa_preview where changed_at<now()-interval '24 hours';
 if new.status='ACTIVE' then
 insert into private.milk_wa_preview values(new.id,clock_timestamp()) on conflict(item_id) do update set changed_at=excluded.changed_at;
 else delete from private.milk_wa_preview where item_id=new.id; end if;
 return new;
exception when others then raise warning 'milk preview unavailable %',sqlstate;return new;
end $$;
revoke all on function private.refresh_milk_wa_preview() from public,anon,authenticated;
create trigger milk_wa_preview_change after insert or update of quantity_liters,status,shift,business_date,producer_id on public.milk_collection_items for each row execute function private.refresh_milk_wa_preview();
create function public.milk_wa_settings(p_minutes integer default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare delay_minutes integer;
begin
 if (private.is_system_admin() and private.has_permission('settings.manage')) is not true then raise exception 'Yetki gerekli';end if;
 if p_minutes is not null then update private.milk_wa_delay set minutes=p_minutes; end if;
 select minutes into delay_minutes from private.milk_wa_delay;
 return jsonb_build_object('minutes',delay_minutes,'items',coalesce((select jsonb_agg(t order by t.due desc) from (
 select p.account_code as code,m.shift,m.business_date as day,m.quantity_liters as liters,w.changed_at+make_interval(mins=>delay_minutes) as due
 from private.milk_wa_preview w join public.milk_collection_items m on m.id=w.item_id join public.producers p on p.id=m.producer_id
 where m.status='ACTIVE' and p.is_active and w.changed_at>now()-interval '24 hours' order by w.changed_at desc limit 20) t),'[]'::jsonb));
end $$;
revoke all on function public.milk_wa_settings(integer) from public,anon,authenticated;
grant execute on function public.milk_wa_settings(integer) to authenticated;