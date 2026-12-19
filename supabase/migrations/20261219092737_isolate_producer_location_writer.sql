alter function public.save_producer_location(uuid,double precision,double precision,double precision,boolean) set schema private;
create function public.save_producer_location(p_producer_id uuid,p_latitude double precision,p_longitude double precision,p_accuracy double precision,p_replace boolean default false)
returns jsonb language sql security invoker set search_path='' as $$
select private.save_producer_location(p_producer_id,p_latitude,p_longitude,p_accuracy,p_replace)
$$;
revoke all on function public.save_producer_location(uuid,double precision,double precision,double precision,boolean) from public,anon;
grant execute on function public.save_producer_location(uuid,double precision,double precision,double precision,boolean) to authenticated;