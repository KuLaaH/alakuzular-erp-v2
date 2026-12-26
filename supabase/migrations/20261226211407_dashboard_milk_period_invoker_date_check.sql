create or replace function public.get_dashboard_milk_period(p_start date,p_end date)
returns jsonb language plpgsql stable security invoker set search_path to '' as $$
begin
 if auth.uid() is null or private.has_permission('collection.view_all') is not true then raise exception 'Süt toplama raporu yetkiniz yok'; end if;
 if p_start is null or p_end is null or p_start>p_end or p_end-p_start>365 or p_end>((now() at time zone 'Europe/Istanbul')-interval '5 hours')::date then raise exception 'Geçerli bir tarih aralığı seçin (en fazla 366 gün)'; end if;
 return (with records as (
 select business_date,shift,quantity_liters,producer_id from public.milk_collection_items
 where status='ACTIVE' and business_date between p_start and p_end
 ), days as (
 select business_date as date,coalesce(sum(quantity_liters) filter(where shift='MORNING'),0) morning,coalesce(sum(quantity_liters) filter(where shift='EVENING'),0) evening
 from records group by business_date
 )
 select jsonb_build_object('days',coalesce((select jsonb_agg(to_jsonb(d) order by d.date) from days d),'[]'::jsonb),
 'producerCount',(select count(distinct producer_id) from records),'recordCount',(select count(*) from records)));
end $$;
revoke all on function public.get_dashboard_milk_period(date,date) from public,anon,authenticated;
grant execute on function public.get_dashboard_milk_period(date,date) to authenticated;