-- سياسة تحديث للقوايم المنشورة: صاحب الصف بس يقدر يعدّل صفه (USING و WITH CHECK).
-- الحرس بالاسم مش بـ"فيه أي بوليسي تحديث"، عشان لو فيه بوليسي تانية ما نعتبرهاش هي.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'shared_lists' and policyname = 'sl_owner_update'
  ) then
    execute 'create policy sl_owner_update on public.shared_lists for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid())';
  end if;
end $$;
