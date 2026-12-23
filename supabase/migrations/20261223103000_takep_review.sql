create table private.takep_checks(
 producer_id uuid references public.producers(id),period_start date not null, checked_on date not null,
 checked_by uuid not null references public.profiles(id),gross numeric not null,liters numeric not null,
 amount numeric not null check(amount>=0), movement_id uuid unique references public.producer_account_movements(id),
 recorded_at timestamptz not null default now(), primary key(producer_id,period_start),
 check((amount=0)=(movement_id is null)));
alter table private.takep_checks enable row level security;
revoke all on private.takep_checks from public,anon,authenticated;
create function public.takep_review(p_month date) returns jsonb language plpgsql security definer stable set search_path='' as $$
begin
 if (private.is_system_admin() and private.has_permission('accounts.manage')) is not true then raise exception 'Yönetici yetkisi gerekli';end if;
 if p_month is null or extract(day from p_month)<>1 then raise exception 'Geçersiz ay';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.full_name,'code',p.account_code,'liters',e.total_liters,'gross',e.net_earnings,'pending',e.unpriced_count,'limit',round(e.net_earnings*.02,2),'amount',c.amount,'date',c.checked_on,'stale',c.gross<>e.net_earnings or c.liters<>e.total_liters) order by p.full_name),'[]'::jsonb)
 from public.producers p cross join lateral private.producer_milk_earnings(p.id,p_month,(p_month+interval '1 month')::date) e
 left join private.takep_checks c on c.producer_id=p.id and c.period_start=p_month
 where e.total_liters>0 or c.producer_id is not null);
end $$;
create function public.record_takep_check(p_id uuid,p_month date,p_date date,p_gross numeric,p_liters numeric,p_amount numeric)
returns boolean language plpgsql security definer set search_path='' as $$
declare e record; prior private.takep_checks%rowtype; mid uuid;
begin
 if (private.is_system_admin() and private.has_permission('accounts.manage')) is not true then raise exception 'Yönetici yetkisi gerekli';end if;
 if p_date is null or p_month is distinct from date_trunc('month',p_date::timestamp)::date or p_date>(now() at time zone 'Europe/Istanbul')::date then raise exception 'İşlem tarihini kontrol edin';end if;
 perform private.ensure_open_accounting_period(p_month);
 select * into prior from private.takep_checks where producer_id=p_id and period_start=p_month for update;
 if prior.movement_id is not null then raise exception 'Bu ay için kesinti zaten işlendi';end if;
 select * into e from private.producer_milk_earnings(p_id,p_month,(p_month+interval '1 month')::date);
 if e.total_liters<=0 or e.unpriced_count<>0 or e.net_earnings is distinct from p_gross or e.total_liters is distinct from p_liters then raise exception 'Güncel süt ve fiyat kayıtlarını kontrol edin'; end if;
 if p_amount is null or p_amount<0 or p_amount<>round(p_amount,2) or p_amount>round(e.net_earnings*.02,2) then raise exception 'Kesinti tutarı geçersiz';end if;
 if p_amount>0 then
 mid:=public.record_producer_account_movement(gen_random_uuid(),p_id,'OTHER_DEBIT',p_amount,p_date,'Bağ-Kur tarımsal kesintisi',null,'TAKEP-'||to_char(p_month,'YYYY-MM'));
 end if;
 insert into private.takep_checks(producer_id,period_start,checked_on,checked_by,gross,liters,amount,movement_id)
 values(p_id,p_month,p_date,auth.uid(),p_gross,p_liters,p_amount,mid)
 on conflict(producer_id,period_start) do update set checked_on=p_date,checked_by=auth.uid(),gross=p_gross,liters=p_liters,amount=p_amount,movement_id=mid,recorded_at=now();
 return true;
end $$;
revoke all on function public.takep_review(date),public.record_takep_check(uuid,date,date,numeric,numeric,numeric) from public,anon;
grant execute on function public.takep_review(date),public.record_takep_check(uuid,date,date,numeric,numeric,numeric) to authenticated;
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
 'document',to_jsonb(tx),'opening',prev.net_earnings+am.opening+carry.amount,'earnings',cur.net_earnings+tx.delta,
 'average',case when cur.unpriced_count=0 then round(cur.net_earnings/nullif(cur.total_liters,0),4) end,
 'pending',cur.unpriced_count+prev.unpriced_count,
 'balance',prev.net_earnings+am.opening+cur.net_earnings+am.net+tx.delta+carry.amount,
 'movements',am.lines)
 from private.producer_milk_earnings(p.id,null,first_day) prev,
 private.producer_milk_earnings(p.id,first_day,(first_day+interval '1 month')::date) cur,
 lateral private.milk_doc_calc(private.milk_doc_kind(p.id,first_day),cur.net_earnings) tx,
 lateral (select private.milk_doc_carry(p.id,first_day) amount) carry,
 lateral (select coalesce(sum(signed_amount) filter(where transaction_date<first_day),0) opening,
 coalesce(sum(signed_amount) filter(where transaction_date>=first_day),0) net,
 coalesce(jsonb_agg(jsonb_build_object('date',transaction_date,'type',case when movement_type='OTHER_DEBIT' and document_number like 'TAKEP-%' and notes='Bağ-Kur tarımsal kesintisi' then 'TAKEP' else movement_type end,'method',payment_method,'amount',signed_amount) order by transaction_date desc,recorded_at desc) filter(where transaction_date>=first_day),'[]') as lines
 from public.producer_account_movements where producer_id=p.id and transaction_date<first_day+interval '1 month') am),
 'milk',coalesce((select jsonb_agg(x order by x.day desc) from
 (select business_date as day,sum(quantity_liters) filter(where shift='MORNING') morning,sum(quantity_liters) filter(where shift='EVENING') evening
 from public.milk_collection_items where producer_id=p.id and status='ACTIVE' and business_date between first_day-14 and last_day group by business_date)x),'[]'),
 'samples',coalesce((select jsonb_agg(x order by x.sample_date desc,x.shift) from
 (select sample_date,shift,fat,protein,ph,conductivity,antibiotic from public.producer_samples where producer_id=p.id and sample_date between first_day and last_day)x),'[]'));
end $function$
;