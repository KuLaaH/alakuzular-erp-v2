create table private.milk_document_rules(
 producer_id uuid not null references public.producers(id),
 starts date not null check(extract(day from starts)=1),
 kind text not null check(kind in ('RECEIPT','INVOICE','NONE')),
 changed_by uuid not null references public.profiles(id),changed_at timestamptz not null default now(),
 primary key(producer_id,starts));
alter table private.milk_document_rules enable row level security;
revoke all on private.milk_document_rules from public,anon,authenticated;

create function private.milk_doc_kind(pid uuid,d date) returns text language sql stable set search_path='' as $$
 select coalesce((select kind from private.milk_document_rules where producer_id=pid and starts<=d order by starts desc limit 1),'NONE')
$$;
create function private.milk_doc_calc(k text, g numeric) returns table(doc text,gross numeric,withholding numeric,exchange_fee numeric,vat numeric,delta numeric)
language sql immutable set search_path='' as $$
 select k,g,w,f,v,v-w-f from (select case when k='RECEIPT' then round(g*0.01,2) else 0 end w,
 case when k='RECEIPT' then round(g*0.002,2) else 0 end f,
 case when k='INVOICE' then round(g*0.01,2) else 0 end v) t
$$;
create function private.milk_doc_carry(pid uuid,d date) returns numeric language sql stable set search_path='' as $$
 select coalesce(sum(c.delta),0) from (
 select distinct date_trunc('month',m.business_date::timestamp)::date as mo from public.milk_collection_items m
 where m.producer_id=pid and m.status='ACTIVE' and m.business_date<d and m.business_date>=(select min(starts) from private.milk_document_rules where producer_id=pid)
 ) x cross join lateral private.producer_milk_earnings(pid,x.mo,(x.mo+interval '1 month')::date) e
 cross join lateral private.milk_doc_calc(private.milk_doc_kind(pid,x.mo),e.net_earnings) c
$$;
revoke all on function private.milk_doc_kind(uuid,date),private.milk_doc_calc(text,numeric),private.milk_doc_carry(uuid,date) from public,anon,authenticated;

create function public.milk_document_rule(p_id uuid,p_start date,p_kind text default null,p_expected text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare current_kind text; amount numeric; begin
 if not coalesce(private.has_permission('accounts.manage'),false) then raise exception 'Muhasebe yönetim yetkisi gerekli';end if;
 if p_start is null or extract(day from p_start)<>1 or p_start<date '2000-01-01' or p_start>date_trunc('month',private.resolve_business_date(now())::timestamp)::date then raise exception 'Geçersiz başlangıç ayı';end if;
 perform 1 from public.producers where id=p_id for update;
 if not found then raise exception 'Müstahsil bulunamadı';end if;
 current_kind:=private.milk_doc_kind(p_id,p_start);
 select net_earnings into amount from private.producer_milk_earnings(p_id,p_start,(p_start+interval '1 month')::date);
 if p_kind is not null then
 if p_kind not in ('RECEIPT','INVOICE','NONE') or current_kind is distinct from p_expected then raise exception 'Seçim değişti. Kartı yeniden açın.';end if;
 perform private.ensure_open_accounting_period(p_start);
 perform 1 from public.producer_accounting_periods where period_start>p_start order by period_start for update;
 if exists(select from public.producer_accounting_periods where period_start>=p_start and status<>'OPEN') then raise exception 'Kapalı dönemin bakiyesi değiştirilemez';end if;
 insert into private.milk_document_rules values(p_id,p_start,p_kind,auth.uid(),now())
 on conflict(producer_id,starts) do update set kind=excluded.kind,changed_by=auth.uid(),changed_at=now();
 current_kind:=p_kind;
 end if;
 return jsonb_build_object('kind',current_kind,'amount',amount,'next',(select min(starts) from private.milk_document_rules where producer_id=p_id and starts>p_start),
 'options',(select jsonb_object_agg(c.doc,to_jsonb(c)) from unnest(array['NONE','INVOICE','RECEIPT']) k cross join lateral private.milk_doc_calc(k,amount) c));
end $$;
revoke all on function public.milk_document_rule(uuid,date,text,text) from public,anon;
grant execute on function public.milk_document_rule(uuid,date,text,text) to authenticated;
CREATE OR REPLACE FUNCTION public.get_producer_monthly_account(p_producer_id uuid, p_year integer, p_month integer)
 RETURNS TABLE(producer_id uuid, producer_name text, period_start date, period_end date, morning_liters numeric, evening_liters numeric, total_liters numeric, original_earnings numeric, price_difference numeric, net_milk_earnings numeric, average_milk_price numeric, previous_balance numeric, payments numeric, advances numeric, other_movements numeric, closing_balance numeric, unpriced_records bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_delta numeric;
    v_start DATE;
    v_end DATE;

    v_current RECORD;
    v_previous RECORD;

    v_previous_movements NUMERIC;
    v_payments NUMERIC;
    v_advances NUMERIC;
    v_other NUMERIC;
    v_opening NUMERIC;

BEGIN

    IF private.has_permission('accounts.view')
        IS NOT TRUE
       AND private.has_permission('accounts.manage')
        IS NOT TRUE THEN

        RAISE EXCEPTION
            'Cari hesap goruntuleme yetkiniz yok';

    END IF;

    IF p_year IS NULL
       OR p_month IS NULL
       OR p_year NOT BETWEEN 2000 AND 2100
       OR p_month NOT BETWEEN 1 AND 12 THEN

        RAISE EXCEPTION 'Gecersiz muhasebe donemi';

    END IF;

    v_start := make_date(p_year, p_month, 1);

    v_end :=
        (v_start + INTERVAL '1 month')::DATE;

    SELECT *
    INTO v_current
    FROM private.producer_milk_earnings(
        p_producer_id,
        v_start,
        v_end
    );

    SELECT *
    INTO v_previous
    FROM private.producer_milk_earnings(
        p_producer_id,
        NULL,
        v_start
    );

    SELECT COALESCE(
        SUM(am.signed_amount), 0
    )
    INTO v_previous_movements

    FROM public.producer_account_movements am

    WHERE am.producer_id = p_producer_id
    AND am.transaction_date < v_start;

    select delta into v_delta from private.milk_doc_calc(private.milk_doc_kind(p_producer_id,v_start),v_current.net_earnings);
    v_opening := private.milk_doc_carry(p_producer_id,v_start)+
        v_previous.net_earnings
        + v_previous_movements;

    SELECT

        COALESCE(
            SUM(am.amount)
            FILTER (
                WHERE am.movement_type = 'PAYMENT'
            ), 0
        ),

        COALESCE(
            SUM(am.amount)
            FILTER (
                WHERE am.movement_type = 'ADVANCE'
            ), 0
        ),

        COALESCE(
            SUM(am.signed_amount)
            FILTER (
                WHERE am.movement_type NOT IN (
                    'PAYMENT', 'ADVANCE'
                )
            ), 0
        )

    INTO
        v_payments,
        v_advances,
        v_other

    FROM public.producer_account_movements am

    WHERE am.producer_id = p_producer_id
    AND am.transaction_date >= v_start
    AND am.transaction_date < v_end;

    RETURN QUERY

    SELECT
        p.id,
        p.full_name,
        v_start,
        v_end - 1,

        v_current.morning_liters,
        v_current.evening_liters,
        v_current.total_liters,

        v_current.original_amount,
        v_current.adjustment_amount,
        v_current.net_earnings + v_delta,

        CASE
            WHEN v_current.unpriced_count = 0
            THEN ROUND(
                v_current.net_earnings /
                NULLIF(v_current.total_liters, 0),
                4
            )
            ELSE NULL::NUMERIC
        END,

        v_opening,
        v_payments,
        v_advances,
        v_other,

        v_opening
        + v_current.net_earnings + v_delta
        - v_payments
        - v_advances
        + v_other,

        v_current.unpriced_count
        + v_previous.unpriced_count

    FROM public.producers p
    WHERE p.id = p_producer_id;

END;
$function$
;
CREATE OR REPLACE FUNCTION public.get_accounting_period_check(p_period_start date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_tax numeric; v_carry numeric;

    v_end DATE;
    v_status TEXT;

    v_unpriced BIGINT;
    v_corrections BIGINT;
    v_open_runs BIGINT;
    v_deliveries BIGINT;

    v_producers BIGINT;
    v_records BIGINT;
    v_liters NUMERIC;

    v_earnings NUMERIC;
    v_adjustments NUMERIC;
    v_payments NUMERIC;
    v_advances NUMERIC;
    v_other NUMERIC;
    v_previous_balance NUMERIC;

    v_ready BOOLEAN;

BEGIN

    IF private.has_permission('accounts.view')
        IS NOT TRUE

       AND private.has_permission('accounts.manage')
        IS NOT TRUE

       AND private.has_permission('accounts.close_period')
        IS NOT TRUE THEN

        RAISE EXCEPTION
            'Muhasebe goruntuleme yetkiniz yok';

    END IF;

    IF p_period_start IS NULL

       OR EXTRACT(
           DAY FROM p_period_start
       ) <> 1 THEN

        RAISE EXCEPTION
            'Ay baslangic tarihi girilmelidir';

    END IF;

    v_end :=
        (p_period_start + INTERVAL '1 month')::DATE;

    SELECT ap.status
    INTO v_status
    FROM public.producer_accounting_periods ap
    WHERE ap.period_start = p_period_start;

    v_status := COALESCE(v_status, 'OPEN');

    -- Fiyatlandirilmamis sutler.

    SELECT COUNT(*)
    INTO v_unpriced

    FROM public.milk_collection_items m

    LEFT JOIN public.milk_collection_pricing cp
        ON cp.collection_id = m.id

    WHERE m.status = 'ACTIVE'

    AND m.business_date >= p_period_start
    AND m.business_date < v_end

    AND cp.price_per_liter IS NULL

    AND NOT EXISTS (
        SELECT 1
        FROM public.milk_price_adjustments a
        WHERE a.collection_id = m.id
    );

    -- Bekleyen duzeltmeler.

    SELECT COUNT(*)
    INTO v_corrections

    FROM public.collection_correction_requests cr

    JOIN public.milk_collection_items m
        ON m.id = cr.collection_id

    WHERE cr.status = 'PENDING'

    AND m.business_date >= p_period_start
    AND m.business_date < v_end;

    -- Tamamlanmamis arac seferleri.

    SELECT COUNT(*)
    INTO v_open_runs

    FROM public.collection_runs r

    WHERE r.business_date >= p_period_start
    AND r.business_date < v_end

    AND r.status IN (
        'PLANNED',
        'ACTIVE',
        'COMPLETED'
    );

    -- Bekleyen kantar farklari.

    SELECT COUNT(*)
    INTO v_deliveries

    FROM public.milk_deliveries d

    JOIN public.collection_runs r
        ON r.id = d.run_id

    WHERE r.business_date >= p_period_start
    AND r.business_date < v_end

    AND d.review_status = 'PENDING';

    -- Sut miktari ve asil hak edisler.

    SELECT

        COUNT(DISTINCT m.producer_id),

        COUNT(*),

        COALESCE(
            SUM(m.quantity_liters), 0
        ),

        COALESCE(
            SUM(cp.total_amount), 0
        )

    INTO
        v_producers,
        v_records,
        v_liters,
        v_earnings

    FROM public.milk_collection_items m

    LEFT JOIN public.milk_collection_pricing cp
        ON cp.collection_id = m.id

    WHERE m.status = 'ACTIVE'

    AND m.business_date >= p_period_start
    AND m.business_date < v_end;

    -- Fiyat farklari.

    SELECT COALESCE(
        SUM(a.difference_amount), 0
    )
    INTO v_adjustments

    FROM public.milk_price_adjustments a

    JOIN public.milk_collection_items m
        ON m.id = a.collection_id

    WHERE m.status = 'ACTIVE'

    AND m.business_date >= p_period_start
    AND m.business_date < v_end;

    -- Cari hesap hareketleri.

    SELECT

        COALESCE(
            SUM(am.amount)
            FILTER (
                WHERE am.movement_type = 'PAYMENT'
            ), 0
        ),

        COALESCE(
            SUM(am.amount)
            FILTER (
                WHERE am.movement_type = 'ADVANCE'
            ), 0
        ),

        COALESCE(
            SUM(am.signed_amount)
            FILTER (
                WHERE am.movement_type NOT IN (
                    'PAYMENT', 'ADVANCE'
                )
            ), 0
        )

    INTO
        v_payments,
        v_advances,
        v_other

    FROM public.producer_account_movements am

    WHERE am.transaction_date >= p_period_start
    AND am.transaction_date < v_end;

    -- Onceki donemlerden gelen bakiye.

    SELECT

        COALESCE(
            SUM(e.net_earnings), 0
        )

        +

        COALESCE(
            (
                SELECT SUM(am.signed_amount)
                FROM public.producer_account_movements am
                WHERE am.transaction_date < p_period_start
            ), 0
        )

    INTO v_previous_balance

    FROM public.producers p

    CROSS JOIN LATERAL
        private.producer_milk_earnings(
            p.id,
            NULL,
            p_period_start
        ) e;

    -- Kapatmaya uygunluk.

    select coalesce(sum(t.delta),0),coalesce(sum(private.milk_doc_carry(p.id,p_period_start)),0)
    into v_tax,v_carry from public.producers p
    cross join lateral private.producer_milk_earnings(p.id,p_period_start,v_end) e
    cross join lateral private.milk_doc_calc(private.milk_doc_kind(p.id,p_period_start),e.net_earnings) t;
    v_previous_balance:=v_previous_balance+v_carry;
    v_ready :=

        v_status = 'OPEN'

        AND v_end <=
            private.resolve_business_date(NOW())

        AND v_unpriced = 0

        AND v_corrections = 0

        AND v_open_runs = 0

        AND v_deliveries = 0;

    RETURN jsonb_build_object(

        'period_start', p_period_start,
        'period_end', v_end - 1,
        'status', v_status,

        'producer_count', v_producers,
        'record_count', v_records,
        'total_liters', v_liters,

        'unpriced_records', v_unpriced,
        'pending_corrections', v_corrections,
        'open_runs', v_open_runs,
        'pending_deliveries', v_deliveries,

        'original_earnings', v_earnings,
        'price_adjustments', v_adjustments,

        'document_adjustment',v_tax,'net_earnings',
            v_earnings + v_adjustments + v_tax,

        'previous_balance', v_previous_balance,
        'payments', v_payments,
        'advances', v_advances,
        'other_movements', v_other,

        'closing_balance',

            v_previous_balance
            + v_earnings
            + v_adjustments + v_tax
            - v_payments
            - v_advances
            + v_other,

        'can_close', v_ready

    );

END;
$function$
;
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
 coalesce(jsonb_agg(jsonb_build_object('date',transaction_date,'type',movement_type,'method',payment_method,'amount',signed_amount) order by transaction_date desc,recorded_at desc) filter(where transaction_date>=first_day),'[]') as lines
 from public.producer_account_movements where producer_id=p.id and transaction_date<first_day+interval '1 month') am),
 'milk',coalesce((select jsonb_agg(x order by x.day desc) from
 (select business_date as day,sum(quantity_liters) filter(where shift='MORNING') morning,sum(quantity_liters) filter(where shift='EVENING') evening
 from public.milk_collection_items where producer_id=p.id and status='ACTIVE' and business_date between first_day-14 and last_day group by business_date)x),'[]'),
 'samples',coalesce((select jsonb_agg(x order by x.sample_date desc,x.shift) from
 (select sample_date,shift,fat,protein,ph,conductivity,antibiotic from public.producer_samples where producer_id=p.id and sample_date between first_day and last_day)x),'[]'));
end $function$
;
CREATE OR REPLACE FUNCTION public.get_group_document_accounts(p_group_id uuid, p_year integer, p_month integer)
 RETURNS TABLE(producer_id uuid, account_code text, producer_name text, total_liters numeric, net_milk_earnings numeric, previous_balance numeric, payments numeric, advances numeric, closing_balance numeric, unpriced_records bigint,doc text,gross numeric,withholding numeric,exchange_fee numeric,vat numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF private.has_permission('accounts.view')
        IS NOT TRUE

       AND private.has_permission('accounts.manage')
        IS NOT TRUE THEN

        RAISE EXCEPTION
            'Cari hesap goruntuleme yetkiniz yok';

    END IF;

    RETURN QUERY

    SELECT

        p.id,

        p.account_code,

        p.full_name,

        a.total_liters,

        a.net_milk_earnings,

        a.previous_balance,

        a.payments,

        a.advances,

        a.closing_balance,

        a.unpriced_records,tx.doc,tx.gross,tx.withholding,tx.exchange_fee,tx.vat

    FROM public.producers p

    CROSS JOIN LATERAL
        public.get_producer_monthly_account(
            p.id,
            p_year,
            p_month
        ) a

    cross join lateral private.milk_doc_calc(private.milk_doc_kind(p.id,a.period_start),a.original_earnings+a.price_difference) tx
    WHERE (
        p_group_id IS NULL
        OR p.group_id = p_group_id
    )

    AND (
        p.is_active = TRUE

        OR a.total_liters > 0

        OR a.closing_balance <> 0

        OR a.unpriced_records > 0
    )

    ORDER BY p.full_name;

END;
$function$
;
revoke all on function public.get_group_document_accounts(uuid,integer,integer) from public,anon;
grant execute on function public.get_group_document_accounts(uuid,integer,integer) to authenticated;