-- 2026-12-22: حدود على نداءات الغرف المباشرة (room_join / room_heartbeat)
-- بيستخدم نفس الجدول والدالة الموجودين أصلاً (rate_limits + rate_hit) بدل جدول جديد.

create or replace function public.app_rate_limit(p_bucket text, p_limit int, p_window int)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare uid uuid := auth.uid();
begin
  if uid is null then return; end if;               -- الزائر مالوش uid: الحماية على مستوى تاني
  if not public.rate_hit(p_bucket || ':' || uid::text, p_window, p_limit) then
    raise exception 'rate_limited' using errcode = '42901', hint = p_bucket;
  end if;
end $function$;

grant execute on function public.app_rate_limit(text, int, int) to authenticated;

-- room_join: ١٢٠ في الدقيقة. التطبيق نفسه بينادي room_join كل ١٠ ثواني لتحديث
-- قايمة الأعضاء (٦ في الدقيقة) + محاولة دخول، فالحد لازم يبقى واسع (×٢٠ فوق الطبيعي)
-- وإلا كان هيقطع روم شغالة بعد ٣ دقايق. اتقاس فعليًا على اللايف: ٦ نداءات/دقيقة.
create or replace function public.room_join(p_slug text, p_display text default null::text)
returns json
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare uid uuid := auth.uid(); r public.rooms; k text; live int; m public.room_members; mem json;
begin
  if uid is null then raise exception 'signin_required' using errcode = '42501'; end if;
  perform public.app_rate_limit('room_join', 120, 60);
  select * into r from rooms where slug = lower(btrim(p_slug));
  if r.id is null then raise exception 'room_not_found' using errcode = 'P0002'; end if;
  if r.closed_at is not null then raise exception 'room_closed' using errcode = 'P0003'; end if;
  if not r.permanent and r.expires_at <= now() then
    update rooms set closed_at = now() where id = r.id;
    raise exception 'room_expired' using errcode = 'P0004';
  end if;
  k := room_key(r.id, uid);
  select * into m from room_members where room_id = r.id and member_key = k;
  if m.banned then raise exception 'banned' using errcode = '42503'; end if;
  select count(*) into live from room_members
    where room_id = r.id and banned = false and left_at is null
      and last_seen_at > now() - interval '45 seconds' and member_key <> k;
  if m.member_key is null and live >= 6 then raise exception 'room_full' using errcode = '42903'; end if;
  insert into room_members (room_id, member_key, user_id, display_name, joined_at, last_seen_at, left_at)
    values (r.id, k, uid, nullif(btrim(coalesce(p_display, '')), ''), now(), now(), null)
    on conflict (room_id, member_key) do update
      set last_seen_at = now(), left_at = null,
          display_name = coalesce(excluded.display_name, room_members.display_name);
  select coalesce(json_agg(json_build_object('key', member_key, 'name', coalesce(display_name, ''), 'host', (user_id = r.host_id)) order by joined_at), '[]'::json) into mem
    from room_members
    where room_id = r.id and banned = false and left_at is null and last_seen_at > now() - interval '45 seconds';
  return json_build_object('slug', r.slug, 'name', r.name, 'is_public', r.is_public, 'permanent', r.permanent,
    'expires_at', r.expires_at, 'host_key', room_key(r.id, r.host_id), 'my_key', k, 'members', mem);
end $function$;

-- room_heartbeat: كل ٢٠ ثانية = ٣-٤ في الدقيقة (اتقاس على اللايف). الحد ١٢٠ في الدقيقة
-- واسع جدًا وبيقطع بس اللي بيضرب الدالة في لوب.
create or replace function public.room_heartbeat(p_slug text)
returns json
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare uid uuid := auth.uid(); r public.rooms; k text; mem json;
begin
  if uid is null then raise exception 'signin_required' using errcode = '42501'; end if;
  perform public.app_rate_limit('room_hb', 120, 60);
  select * into r from rooms where slug = lower(btrim(p_slug));
  if r.id is null then raise exception 'room_not_found' using errcode = 'P0002'; end if;
  if r.closed_at is not null or (not r.permanent and r.expires_at <= now()) then
    if r.closed_at is null then update rooms set closed_at = now() where id = r.id; end if;
    return json_build_object('closed', true);
  end if;
  k := room_key(r.id, uid);
  if not exists (select 1 from room_members where room_id = r.id and member_key = k and banned = false) then
    raise exception 'not_member' using errcode = '42504';
  end if;
  update room_members set last_seen_at = now(), left_at = null where room_id = r.id and member_key = k;
  select coalesce(json_agg(json_build_object('key', member_key, 'name', coalesce(display_name, ''), 'host', (user_id = r.host_id)) order by joined_at), '[]'::json) into mem
    from room_members
    where room_id = r.id and banned = false and left_at is null and last_seen_at > now() - interval '45 seconds';
  return json_build_object('closed', false, 'members', mem);
end $function$;

-- عدادات الحدود مالهاش لازمة تتكتب من المتصفح: الدوال شغالة security definer.
revoke insert, update, delete, truncate, references, trigger on public.rate_limits from anon, authenticated;
grant select on public.rate_limits to authenticated;
