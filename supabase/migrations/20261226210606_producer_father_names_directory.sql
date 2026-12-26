create or replace function private.producer_father_names()
returns table(id uuid, father_name text)
language sql stable security definer set search_path to ''
as $$
 select p.id, nullif(trim(d.father_name),'')
 from public.producers p
 left join public.producer_private_details d on d.producer_id=p.id
 where auth.uid() is not null
 and (private.has_permission('producers.manage')
      or (private.has_permission('producers.view') and
           (p.is_active or p.id in (select i.id from public.collection_inactive_directory() i))))
 order by p.id
$$;
revoke all on function private.producer_father_names() from public, anon, authenticated;
grant execute on function private.producer_father_names() to authenticated;
create or replace function public.producer_father_names()
returns table(id uuid, father_name text)
language sql stable security invoker set search_path to ''
as $$ select * from private.producer_father_names() $$;
revoke all on function public.producer_father_names() from public, anon, authenticated;
grant execute on function public.producer_father_names() to authenticated;