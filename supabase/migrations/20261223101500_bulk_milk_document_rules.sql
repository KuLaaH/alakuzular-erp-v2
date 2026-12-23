create function public.bulk_milk_document_rules(p_ids uuid[],p_start date,p_kind text,p_expected jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare person record; old_kind text; rule jsonb; preview jsonb:='[]'; changed integer:=0;
begin
 if not coalesce(private.has_permission('accounts.manage'),false) then raise exception 'Muhasebe yönetim yetkisi gerekli';end if;
 if p_kind is null or p_kind not in ('RECEIPT','INVOICE','NONE') or coalesce(cardinality(p_ids),0)=0 or cardinality(p_ids)<>(select count(distinct x) from unnest(p_ids) x) then raise exception 'Geçersiz seçim';end if;
 for person in select id,account_code,full_name,is_active from public.producers where id=any(p_ids) order by id for update loop
  rule:=public.milk_document_rule(person.id,p_start);
  old_kind:=rule->>'kind';
  preview:=preview||jsonb_build_array(jsonb_build_object('id',person.id,'code',person.account_code,'name',person.full_name,'active',person.is_active,'period',p_start,'kind',old_kind,'next',rule->'next','old',rule->'options'->old_kind,'new',rule->'options'->p_kind));
  if old_kind<>p_kind then changed:=changed+1;end if;
 end loop;
 if jsonb_array_length(preview)<>cardinality(p_ids) then raise exception 'Listede bulunamayan müstahsil var. Listeyi yenileyin.';end if;
 if p_expected is not null then
  if preview is distinct from p_expected then raise exception 'Önizlemeden sonra bilgiler değişti. Tekrar önizleyin.';end if;
  for person in select * from jsonb_to_recordset(preview) as t(id uuid,kind text) where kind<>p_kind order by id loop
   perform public.milk_document_rule(person.id,p_start,p_kind,person.kind);
  end loop;
 end if;
 return jsonb_build_object('rows',preview,'changed',changed,'saved',p_expected is not null);
end $$;
revoke all on function public.bulk_milk_document_rules(uuid[],date,text,jsonb) from public,anon;
grant execute on function public.bulk_milk_document_rules(uuid[],date,text,jsonb) to authenticated;