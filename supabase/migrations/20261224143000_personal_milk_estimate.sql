create table private.producer_estimates(producer_id uuid not null references public.producers(id) on delete cascade, period date not null, price numeric(12,4) not null check(price>0), primary key(producer_id,period));
alter table private.producer_estimates enable row level security;
revoke all on private.producer_estimates from public,anon,authenticated;
create function public.set_my_milk_estimate(p_month date,p_price numeric) returns boolean language plpgsql security definer set search_path='' as $function$
declare p public.producers%rowtype; d date:=private.resolve_business_date(now()); begin
 select pr.* into p from private.producer_access a join public.producers pr on pr.id=a.producer_id
 join auth.sessions s on s.user_id=a.user_id and s.id=(auth.jwt()->>'session_id')::uuid and s.created_at>=a.changed_at
 where a.user_id=auth.uid() and auth.jwt()->'app_metadata'->>'producer_portal'=pr.id::text and a.enabled and pr.is_active;
 if not found then raise exception 'Müstahsil erişimi kapalı veya oturum süresi doldu';end if;

 if p_month is null or p_month<>date_trunc('month',p_month)::date or p_month>d or p_month<date '2000-01-01' then raise exception 'Geçersiz ay';end if;
 if p_price is null then delete from private.producer_estimates where producer_id=p.id and period=p_month;
 elsif p_price>0 and p_price<100000000 and p_price=round(p_price,4) then
 insert into private.producer_estimates values(p.id,p_month,p_price) on conflict(producer_id,period) do update set price=excluded.price;
 else raise exception 'Geçersiz fiyat';end if;
 return true;
end $function$;
revoke all on function public.set_my_milk_estimate(date,numeric) from public,anon,authenticated;
grant execute on function public.set_my_milk_estimate(date,numeric) to authenticated;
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
 'prices','[]'::jsonb,
 'account',(select jsonb_build_object('personal_price',e.price,'document',case when e.price is not null then to_jsonb(tx) end,
 'earnings',tx.gross+tx.delta,'balance',tx.gross+tx.delta+am.net,'movements',am.lines)
 from (select coalesce(sum(quantity_liters),0) liters from public.milk_collection_items where producer_id=p.id and status='ACTIVE' and business_date between first_day and last_day) vol
 left join private.producer_estimates e on e.producer_id=p.id and e.period=first_day
 cross join lateral private.milk_doc_calc(private.milk_doc_kind(p.id,first_day),round(vol.liters*e.price,2)) tx,
 lateral (select coalesce(sum(signed_amount),0) net,
 coalesce(jsonb_agg(jsonb_build_object('date',transaction_date,'type',case when movement_type='OTHER_DEBIT' and document_number like 'TAKEP-%' and notes='Bağ-Kur tarımsal kesintisi' then 'TAKEP' else movement_type end,'method',payment_method,'amount',signed_amount) order by transaction_date desc,recorded_at desc) filter(where transaction_date>=first_day),'[]') as lines
 from public.producer_account_movements where producer_id=p.id and transaction_date between first_day and last_day) am),
 'milk',coalesce((select jsonb_agg(x order by x.day desc) from
 (select business_date as day,sum(quantity_liters) filter(where shift='MORNING') morning,sum(quantity_liters) filter(where shift='EVENING') evening
 from public.milk_collection_items where producer_id=p.id and status='ACTIVE' and business_date between first_day-14 and last_day group by business_date)x),'[]'),
 'samples',coalesce((select jsonb_agg(x order by x.sample_date desc,x.shift) from
 (select sample_date,shift,fat,protein,ph,conductivity,antibiotic from public.producer_samples where producer_id=p.id and sample_date between first_day and last_day)x),'[]'));
end $function$
;