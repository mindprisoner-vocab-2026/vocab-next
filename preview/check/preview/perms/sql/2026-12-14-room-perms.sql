-- صلاحيات الروم (المايك/الكاميرا/الشات/الرسالة الصوتية) + الروم الشخصي.
-- إضافي بالكامل: جدول جديد + دوال جديدة. مفيش حذف ولا تعديل على أي جدول أو بيانات موجودة،
-- ومفيش استبدال لأي دالة موجودة (room_join بتفضل زي ما هي).

-- 1) جدول الصلاحيات: صف واحد لكل عضو في كل روم.
create table if not exists public.room_perms (
  room_id uuid not null references public.rooms(id) on delete cascade,
  member_key text not null,
  can_mic boolean not null default true,
  can_cam boolean not null default false,
  can_chat boolean not null default true,
  can_vn boolean not null default true,
  role text not null default 'member',
  updated_at timestamptz not null default now(),
  primary key (room_id, member_key)
);

alter table public.room_perms enable row level security;

-- قراءة: أي مستخدم مسجل يقدر يقرا صلاحيات الروم اللي هو فيه (مفيش بيانات شخصية هنا).
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'room_perms' and policyname = 'room_perms_read') then
    create policy room_perms_read on public.room_perms for select to authenticated using (true);
  end if;
end $$;

-- 2) تغيير صلاحية عضو واحد. المضيف بس.
create or replace function public.room_set_perm(p_slug text, p_target text, p_field text, p_value boolean)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare
  uid uuid := auth.uid();
  r public.rooms;
  f text := lower(btrim(coalesce(p_field, '')));
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  if f not in ('can_mic', 'can_cam', 'can_chat', 'can_vn') then
    raise exception 'bad_field' using errcode = '22023';
  end if;
  select * into r from rooms where slug = lower(btrim(p_slug));
  if r.id is null then raise exception 'room_not_found' using errcode = 'P0002'; end if;
  if r.host_id <> uid then raise exception 'host_only' using errcode = '42505'; end if;
  if p_target is null or btrim(p_target) = '' then raise exception 'bad_target' using errcode = '22023'; end if;

  insert into room_perms (room_id, member_key, can_mic, can_cam, can_chat, can_vn, updated_at)
  values (r.id, btrim(p_target),
          case when f = 'can_mic' then coalesce(p_value, false) else true end,
          case when f = 'can_cam' then coalesce(p_value, false) else false end,
          case when f = 'can_chat' then coalesce(p_value, false) else true end,
          case when f = 'can_vn' then coalesce(p_value, false) else true end,
          now())
  on conflict (room_id, member_key) do update
    set can_mic  = case when f = 'can_mic'  then coalesce(p_value, false) else room_perms.can_mic  end,
        can_cam  = case when f = 'can_cam'  then coalesce(p_value, false) else room_perms.can_cam  end,
        can_chat = case when f = 'can_chat' then coalesce(p_value, false) else room_perms.can_chat end,
        can_vn   = case when f = 'can_vn'   then coalesce(p_value, false) else room_perms.can_vn   end,
        updated_at = now();

  return jsonb_build_object('ok', true, 'target', btrim(p_target), 'field', f, 'value', coalesce(p_value, false));
end $function$;

-- 3) تغيير صلاحية لكل الأعضاء الموجودين. المضيف بس.
create or replace function public.room_set_perm_all(p_slug text, p_field text, p_value boolean)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare
  uid uuid := auth.uid();
  r public.rooms;
  f text := lower(btrim(coalesce(p_field, '')));
  n int := 0;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  if f not in ('can_mic', 'can_cam', 'can_chat', 'can_vn') then
    raise exception 'bad_field' using errcode = '22023';
  end if;
  select * into r from rooms where slug = lower(btrim(p_slug));
  if r.id is null then raise exception 'room_not_found' using errcode = 'P0002'; end if;
  if r.host_id <> uid then raise exception 'host_only' using errcode = '42505'; end if;

  insert into room_perms (room_id, member_key, can_mic, can_cam, can_chat, can_vn, updated_at)
  select r.id, m.member_key,
         case when f = 'can_mic' then coalesce(p_value, false) else true end,
         case when f = 'can_cam' then coalesce(p_value, false) else false end,
         case when f = 'can_chat' then coalesce(p_value, false) else true end,
         case when f = 'can_vn' then coalesce(p_value, false) else true end,
         now()
  from room_members m
  where m.room_id = r.id and m.left_at is null and coalesce(m.banned, false) = false
  on conflict (room_id, member_key) do update
    set can_mic  = case when f = 'can_mic'  then coalesce(p_value, false) else room_perms.can_mic  end,
        can_cam  = case when f = 'can_cam'  then coalesce(p_value, false) else room_perms.can_cam  end,
        can_chat = case when f = 'can_chat' then coalesce(p_value, false) else room_perms.can_chat end,
        can_vn   = case when f = 'can_vn'   then coalesce(p_value, false) else room_perms.can_vn   end,
        updated_at = now();
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'field', f, 'value', coalesce(p_value, false), 'members', n);
end $function$;

-- 4) ترقية/تنزيل عضو (مشرف أو عضو عادي). المضيف بس.
create or replace function public.room_set_role(p_slug text, p_target text, p_role text)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare
  uid uuid := auth.uid();
  r public.rooms;
  role_new text := lower(btrim(coalesce(p_role, 'member')));
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  if role_new not in ('mod', 'member') then raise exception 'bad_role' using errcode = '22023'; end if;
  select * into r from rooms where slug = lower(btrim(p_slug));
  if r.id is null then raise exception 'room_not_found' using errcode = 'P0002'; end if;
  if r.host_id <> uid then raise exception 'host_only' using errcode = '42505'; end if;

  insert into room_perms (room_id, member_key, role, updated_at)
  values (r.id, btrim(p_target), role_new, now())
  on conflict (room_id, member_key) do update set role = role_new, updated_at = now();

  return jsonb_build_object('ok', true, 'target', btrim(p_target), 'role', role_new);
end $function$;

-- 5) قراءة صلاحيات الروم: بترجّع المضيف + الأعضاء الحاليين بصلاحياتهم.
-- (بديل آمن عن تعديل room_join الموجودة.)
create or replace function public.room_perms_get(p_slug text)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare
  uid uuid := auth.uid();
  r public.rooms;
  out jsonb;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;
  select * into r from rooms where slug = lower(btrim(p_slug));
  if r.id is null then raise exception 'room_not_found' using errcode = 'P0002'; end if;
  if r.host_id <> uid and not exists (
    select 1 from room_members m where m.room_id = r.id and m.user_id = uid and m.left_at is null
  ) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'member_key', m.member_key,
           'can_mic', coalesce(p.can_mic, true),
           'can_cam', coalesce(p.can_cam, false),
           'can_chat', coalesce(p.can_chat, true),
           'can_vn', coalesce(p.can_vn, true),
           'role', coalesce(p.role, 'member')
         )), '[]'::jsonb)
    into out
  from room_members m
  left join room_perms p on p.room_id = m.room_id and p.member_key = m.member_key
  where m.room_id = r.id and m.left_at is null and coalesce(m.banned, false) = false;

  return jsonb_build_object('room', r.slug, 'host_key', room_key(r.id, r.host_id), 'perms', out);
end $function$;

-- 6) الروم الشخصي: بيرجّع سلَغ روم دائم خاص بصاحب الحساب، وبيعمل واحد لو مفيش.
-- ما بيمسحش ولا بيعدّل أي روم تاني؛ بيدوّر على رومه هو بس (host_id = uid و permanent = true).
create or replace function public.my_private_room()
returns text language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare
  uid uuid := auth.uid();
  s text;
  made text;
begin
  if uid is null then raise exception 'auth_required' using errcode = '28000'; end if;

  select slug into s from rooms
   where host_id = uid and permanent = true and closed_at is null
   order by created_at asc limit 1;
  if s is not null then return s; end if;

  -- سلَغ ثابت لكل حساب: me-<أول ١٢ حرف من الـuid>
  made := 'me-' || left(replace(uid::text, '-', ''), 12);
  insert into rooms (slug, name, host_id, host_name, is_public, permanent)
  values (made, 'رومي', uid, '', false, true)
  on conflict (slug) do nothing;

  select slug into s from rooms
   where host_id = uid and permanent = true and closed_at is null
   order by created_at asc limit 1;
  return s;
end $function$;

-- 7) الصلاحيات على الدوال: للمسجلين بس.
revoke all on function public.room_set_perm(text, text, text, boolean) from public;
revoke all on function public.room_set_perm_all(text, text, boolean) from public;
revoke all on function public.room_set_role(text, text, text) from public;
revoke all on function public.room_perms_get(text) from public;
revoke all on function public.my_private_room() from public;
grant execute on function public.room_set_perm(text, text, text, boolean) to authenticated;
grant execute on function public.room_set_perm_all(text, text, boolean) to authenticated;
grant execute on function public.room_set_role(text, text, text) to authenticated;
grant execute on function public.room_perms_get(text) to authenticated;
grant execute on function public.my_private_room() to authenticated;
