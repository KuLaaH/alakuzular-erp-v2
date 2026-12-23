create table private.milk_notice_reads(
 user_id uuid not null references auth.users(id) on delete cascade,
 correction_id uuid not null references public.collection_correction_requests(id) on delete cascade,
 read_at timestamptz not null default now(), primary key(user_id,correction_id)
);
alter table private.milk_notice_reads enable row level security;
revoke all on private.milk_notice_reads from public,anon,authenticated;
create function public.read_milk_notice(p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 insert into private.milk_notice_reads(user_id,correction_id)
 select a.user_id,c.id from private.producer_access a
 join public.producers pr on pr.id=a.producer_id
 join auth.sessions s on s.user_id=a.user_id and s.id=(auth.jwt()->>'session_id')::uuid and s.created_at>=a.changed_at
 join public.milk_collection_items m on m.producer_id=pr.id
 join public.collection_correction_requests c on c.collection_id=m.id
 where a.user_id=auth.uid() and auth.jwt()->'app_metadata'->>'producer_portal'=pr.id::text and a.enabled and pr.is_active
 and c.id=p_id and c.status='APPROVED' and c.correction_type='QUANTITY' and c.original_quantity<>c.requested_quantity
 on conflict do nothing;
 return exists(select from private.milk_notice_reads where user_id=auth.uid() and correction_id=p_id);
end $$;
revoke all on function public.read_milk_notice(uuid) from public,anon;
grant execute on function public.read_milk_notice(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.my_milk_portal(p_month date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 'corrections',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'day',m.business_date,'shift',m.shift,'before',c.original_quantity,'after',c.requested_quantity,'at',coalesce(c.reviewed_at,c.created_at),'unread',r.read_at is null) order by (r.read_at is null) desc,coalesce(c.reviewed_at,c.created_at) desc,c.id)
 from public.collection_correction_requests c join public.milk_collection_items m on m.id=c.collection_id
 left join private.milk_notice_reads r on r.user_id=auth.uid() and r.correction_id=c.id
 where m.producer_id=p.id and c.status='APPROVED' and c.correction_type='QUANTITY' and c.original_quantity<>c.requested_quantity
 and (r.read_at is null or private.resolve_business_date(coalesce(c.reviewed_at,c.created_at)) between first_day and last_day)),'[]'),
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
end $function$
;