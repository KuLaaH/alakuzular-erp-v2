create table private.producer_access(
 producer_id uuid primary key references public.producers(id), user_id uuid unique not null references auth.users(id) on delete cascade,
 enabled boolean not null, changed_at timestamptz not null default now(), changed_by uuid not null references public.profiles(id));
revoke all on private.producer_access from public,anon,authenticated;
alter table private.producer_access enable row level security;

create function public.manage_producer_portal(p_id uuid,p_action text default 'info',p_user uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.producers%rowtype; a private.producer_access%rowtype; begin
 if private.can_manage_users() is not true or private.has_permission('producers.manage') is not true then raise exception 'Yönetici yetkisi gerekli'; end if;
 select * into strict p from public.producers where id=p_id for update;
 select * into a from private.producer_access where producer_id=p_id;
 if p_action='disable' then
  update private.producer_access set enabled=false,changed_at=now(),changed_by=auth.uid() where producer_id=p_id returning * into a;
 elsif p_action='enable' then
  if not p.is_active or not exists(select 1 from auth.users u where u.id=p_user and u.raw_app_meta_data->>'producer_portal'=p.id::text
   and u.email='m-'||lower(p.account_code)||'@portal.alakuzu.invalid' and u.deleted_at is null)
   or exists(select from public.profiles where id=p_user) then raise exception 'Müstahsil hesabı eşleştirilemedi'; end if;
  insert into private.producer_access values(p_id,p_user,true,clock_timestamp(),auth.uid())
   on conflict(producer_id) do update set enabled=true,changed_at=clock_timestamp(),changed_by=auth.uid()
   where private.producer_access.user_id=p_user returning * into strict a;
 elsif p_action is distinct from 'info' then raise exception 'Geçersiz işlem';end if;
 return jsonb_build_object('code',p.account_code,'user_id',a.user_id,'enabled',coalesce(a.enabled,false),'active',p.is_active);
end $$;

create table public.producer_samples(
 id uuid primary key, producer_id uuid not null references public.producers(id), sample_date date not null,
 shift text not null check(shift in ('MORNING','EVENING')),
 fat numeric check(fat between 0 and 100), protein numeric check(protein between 0 and 100),
 ph numeric check(ph between 0 and 14),conductivity numeric check(conductivity between 0 and 1000),
 antibiotic text check(antibiotic in ('Negatif','Pozitif')),
 recorded_at timestamptz not null default now(),recorded_by uuid not null default auth.uid() references public.profiles(id),
 check(num_nonnulls(fat,protein,ph,conductivity,antibiotic)>0),
 unique(producer_id,sample_date,shift));
alter table public.producer_samples enable row level security;
revoke all on public.producer_samples from public,anon,authenticated;
grant select,insert(id,producer_id,sample_date,shift,fat,protein,ph,conductivity,antibiotic) on public.producer_samples to authenticated;
create policy samples_read on public.producer_samples for select to authenticated using(private.has_permission('quality.view') or private.has_permission('quality.manage'));
create policy samples_insert on public.producer_samples for insert to authenticated with check(private.has_permission('quality.manage') and recorded_by=auth.uid()
 and sample_date<=(now() at time zone 'Europe/Istanbul'-interval '5 hours')::date and exists(select from public.producers p where p.id=producer_id and p.is_active));
create function public.my_milk_portal(p_month date default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.producers%rowtype; d date:=private.resolve_business_date(now()); first_day date; last_day date; begin
 select pr.* into p from private.producer_access a join public.producers pr on pr.id=a.producer_id
 join auth.sessions s on s.user_id=a.user_id and s.id=(auth.jwt()->>'session_id')::uuid and s.created_at>=a.changed_at
 where a.user_id=auth.uid() and auth.jwt()->'app_metadata'->>'producer_portal'=pr.id::text and a.enabled and pr.is_active;
 if not found then raise exception 'Müstahsil erişimi kapalı veya oturum süresi doldu';end if;
 first_day:=date_trunc('month',coalesce(p_month,d))::date;
 last_day:=least(d,(first_day+interval '1 month - 1 day')::date);
 if first_day>d or first_day<date '2000-01-01' then raise exception 'Geçersiz ay';end if;
 return jsonb_build_object('name',p.full_name,'code',p.account_code,'today',d,'month',first_day,
 'qr',p.qr_token,
 'prices',coalesce((select jsonb_agg(jsonb_build_object('day',m.business_date,'shift',m.shift,'price',coalesce((select adj.new_price_per_liter from public.milk_price_adjustments adj where adj.collection_id=m.id order by adj.adjusted_at desc,adj.adjustment_number desc limit 1),cp.price_per_liter)) order by m.business_date desc,m.collected_at desc)
 from public.milk_collection_items m left join public.milk_collection_pricing cp on cp.collection_id=m.id
 where m.producer_id=p.id and m.status='ACTIVE' and m.business_date between first_day and last_day),'[]'),
 'account',(select jsonb_build_object(
 'opening',prev.net_earnings+am.opening,'earnings',cur.net_earnings,
 'average',case when cur.unpriced_count=0 then round(cur.net_earnings/nullif(cur.total_liters,0),4) end,
 'pending',cur.unpriced_count+prev.unpriced_count,
 'balance',prev.net_earnings+am.opening+cur.net_earnings+am.net,
 'movements',am.lines)
 from private.producer_milk_earnings(p.id,null,first_day) prev,
 private.producer_milk_earnings(p.id,first_day,(first_day+interval '1 month')::date) cur,
 lateral (select coalesce(sum(signed_amount) filter(where transaction_date<first_day),0) opening,
 coalesce(sum(signed_amount) filter(where transaction_date>=first_day),0) net,
 coalesce(jsonb_agg(jsonb_build_object('date',transaction_date,'type',movement_type,'method',payment_method,'amount',signed_amount) order by transaction_date desc,recorded_at desc) filter(where transaction_date>=first_day),'[]') as lines
 from public.producer_account_movements where producer_id=p.id and transaction_date<first_day+interval '1 month') am),
 'milk',coalesce((select jsonb_agg(x order by x.day desc) from
 (select business_date as day,sum(quantity_liters) filter(where shift='MORNING') morning,sum(quantity_liters) filter(where shift='EVENING') evening
 from public.milk_collection_items where producer_id=p.id and status='ACTIVE' and business_date between first_day-14 and last_day group by business_date)x),'[]'),
 'samples',coalesce((select jsonb_agg(x order by x.sample_date desc,x.shift) from
 (select sample_date,shift,fat,protein,ph,conductivity,antibiotic from public.producer_samples where producer_id=p.id and sample_date between first_day and last_day)x),'[]'));
end $$;
revoke all on function public.manage_producer_portal(uuid,text,uuid),public.my_milk_portal(date) from public,anon;
grant execute on function public.manage_producer_portal(uuid,text,uuid),public.my_milk_portal(date) to authenticated;
create function private.pause_changed_producer_access() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update private.producer_access set enabled=false,changed_at=clock_timestamp() where producer_id=old.id and enabled;
 return new;
end $$;
revoke all on function private.pause_changed_producer_access() from public,anon,authenticated;
create trigger pause_changed_producer_access after update of is_active,account_code on public.producers for each row
 when (old.account_code is distinct from new.account_code or new.is_active=false)
 execute function private.pause_changed_producer_access();