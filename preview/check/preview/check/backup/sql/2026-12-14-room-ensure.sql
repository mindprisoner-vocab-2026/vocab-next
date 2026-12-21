-- room_ensure: بتربط كود الغرفة القصير (اللي بيتولد على الجهاز في «أصحاب») بصف روم حقيقي على السيرفر.
-- إضافية بالكامل: جدول جديد room_codes + دالة جديدة. مفيش أي تعديل على rooms أو room_members أو room_join.
-- السبب: قيد rooms_slug_check بيطلب سلَغ ١٤–٣٢ حرف، فالكود القصير (٥ حروف) عمره ما يبقى سلَغ.
-- الحل: الروم بتتعمل بسلَغ عادي، والكود القصير بيتخزن في room_codes كمرجع ليه.

drop function if exists public.room_ensure(text, text);

create table if not exists public.room_codes (
  code text primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.room_codes enable row level security;
-- مفيش سياسات: القراءة والكتابة كلها عن طريق الدالة (security definer) بس.

create or replace function public.room_ensure(p_code text)
returns text language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare
  uid uuid := auth.uid();
  c text := lower(btrim(coalesce(p_code, '')));
  rid uuid;
  s text;
  recent int;
  openn int;
  tries int := 0;
begin
  if uid is null then raise exception 'signin_required' using errcode = '42501'; end if;
  if c !~ '^[a-z0-9]{4,32}$' then raise exception 'bad_code' using errcode = '22023'; end if;

  -- الكود مربوط بروم شغال: نرجّع السلَغ بتاعه على طول.
  select room_id into rid from room_codes where code = c;
  if rid is not null then
    select slug into s from rooms where id = rid and closed_at is null;
    if s is not null then return s; end if;
  end if;

  -- نفس حدود room_create: مفيش تحايل على السقف ولا على المعدّل.
  select count(*) into recent from rooms where host_id = uid and created_at > now() - interval '10 minutes';
  if recent > 0 then raise exception 'rate_10min' using errcode = '42901'; end if;
  select count(*) into openn from rooms where host_id = uid and closed_at is null and expires_at > now();
  if openn >= 2 then raise exception 'max_two_rooms' using errcode = '42902'; end if;

  loop
    s := room_slug();
    exit when not exists (select 1 from rooms where slug = s);
    tries := tries + 1;
    if tries > 5 then raise exception 'slug_failed' using errcode = 'P0001'; end if;
  end loop;

  insert into rooms (slug, name, host_id, host_name, is_public, permanent, expires_at)
  values (s, 'غرفة ' || c, uid, null, false, false, now() + interval '24 hours');

  insert into room_codes (code, room_id)
  select c, id from rooms where slug = s
  on conflict (code) do update set room_id = excluded.room_id;

  return s;
end $function$;

revoke all on function public.room_ensure(text) from public;
grant execute on function public.room_ensure(text) to authenticated;
