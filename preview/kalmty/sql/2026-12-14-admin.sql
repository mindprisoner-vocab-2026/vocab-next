-- لوحة الإدارة: صلاحية الأدمن + الإحصائيات + إدارة المستخدمين + البلاغات + البث.
-- إضافي بالكامل: مفيش حذف ولا تعديل لأي بيانات موجودة. كل جدول جديد له RLS وسياسة.
-- الترتيب مهم: العمود والدوال الأول، وبعدين الجداول والسياسات.

-- ١) عمود الصلاحية على البروفايل. الافتراضي 'user' لكل الموجودين.
alter table public.profiles add column if not exists role text not null default 'user';
alter table public.profiles add column if not exists blocked_at timestamptz;
alter table public.profiles add column if not exists blocked_reason text;

-- ٢) هل اللي بينادي أدمن؟ SECURITY DEFINER عشان تقرا البروفايل من غير ما تعتمد على RLS.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- ٣) أي حد بيشوف دوره هو بس. الأدمن بس يقدر يغيّر الأدوار.
create or replace function public.admin_whoami() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'is_admin', coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false),
    'username', coalesce((select username from public.profiles where id = auth.uid()), '')
  );
$$;
revoke all on function public.admin_whoami() from public;
grant execute on function public.admin_whoami() to authenticated;

-- ٤) إحصائيات عامة. أرقام بس، من غير أي بيانات شخصية.
create or replace function public.admin_stats() returns json
language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not public.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  select json_build_object(
    'users', (select count(*) from public.profiles),
    'with_words', (select count(*) from public.profiles where coalesce(stat_words, 0) > 0),
    'new_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'blocked', (select count(*) from public.profiles where blocked_at is not null),
    'rooms_open', (select count(*) from public.rooms where closed_at is null and coalesce(expires_at, now() + interval '1 day') > now()),
    'rooms_public', (select count(*) from public.rooms where is_public is true and closed_at is null),
    'reports_open', (select count(*) from public.reports where status = 'open'),
    'broadcasts_30d', (select count(*) from public.broadcasts where created_at > now() - interval '30 days')
  ) into r;
  return r;
end $$;
revoke all on function public.admin_stats() from public;
grant execute on function public.admin_stats() to authenticated;

-- ٥) قايمة مستخدمين: بحث بالاسم، صفحة بصفحة. الأدمن بس.
create or replace function public.admin_users(p_q text default '', p_limit int default 25, p_offset int default 0) returns json
language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not public.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  select json_build_object(
    'total', count(*) over (),
    'rows', coalesce(json_agg(row_to_json(t) order by t.created_at desc), '[]'::json)
  ) into r
  from (
    select p.id, p.username, p.display_name, p.role, p.blocked_at, p.blocked_reason,
           p.created_at, p.is_private, coalesce(p.stat_words, 0) as stat_words,
           (select count(*) from public.follows f where f.follower = p.id) as following,
           (select count(*) from public.follows f where f.followee = p.id) as followers
    from public.profiles p
    where coalesce(p_q, '') = '' or p.username ilike '%' || p_q || '%' or p.display_name ilike '%' || p_q || '%'
    order by p.created_at desc
    limit greatest(1, least(coalesce(p_limit, 25), 100)) offset greatest(0, coalesce(p_offset, 0))
  ) t;
  return coalesce(r, json_build_object('total', 0, 'rows', '[]'::json));
end $$;
revoke all on function public.admin_users(text, int, int) from public;
grant execute on function public.admin_users(text, int, int) to authenticated;

-- ٦) إجراء على مستخدم: block / unblock / promote / demote. الحذف الحقيقي محتاج قرار منفصل.
create or replace function public.admin_user_action(p_id uuid, p_action text, p_reason text default null) returns json
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  if p_id = auth.uid() and p_action in ('block', 'demote') then raise exception 'self_action' using errcode = '22023'; end if;
  if p_action = 'block' then
    update public.profiles set blocked_at = now(), blocked_reason = left(coalesce(p_reason, ''), 200) where id = p_id;
  elsif p_action = 'unblock' then
    update public.profiles set blocked_at = null, blocked_reason = null where id = p_id;
  elsif p_action = 'promote' then
    update public.profiles set role = 'admin' where id = p_id;
  elsif p_action = 'demote' then
    update public.profiles set role = 'user' where id = p_id;
  else
    raise exception 'bad_action' using errcode = '22023';
  end if;
  return json_build_object('ok', true, 'id', p_id, 'action', p_action);
end $$;
revoke all on function public.admin_user_action(uuid, text, text) from public;
grant execute on function public.admin_user_action(uuid, text, text) to authenticated;

-- ٧) البلاغات: المستخدم يبلّغ، الأدمن بس يقرا ويغيّر الحالة.
create table if not exists public.reports (
  id bigserial primary key,
  reporter uuid references public.profiles(id) on delete set null,
  target_kind text not null check (target_kind in ('user', 'room', 'word', 'list', 'other')),
  target_id text,
  body text not null check (char_length(body) <= 2000),
  status text not null default 'open' check (status in ('open', 'seen', 'closed')),
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid references public.profiles(id) on delete set null
);
alter table public.reports enable row level security;
drop policy if exists reports_insert_self on public.reports;
create policy reports_insert_self on public.reports for insert to authenticated
  with check (reporter = auth.uid());
drop policy if exists reports_admin_all on public.reports;
create policy reports_admin_all on public.reports for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ٨) البث: رسالة واحدة بتظهر لكل المستخدمين (أو لشريحة). الأدمن بس يكتب.
create table if not exists public.broadcasts (
  id bigserial primary key,
  title text not null check (char_length(title) <= 120),
  body text not null check (char_length(body) <= 1000),
  audience text not null default 'all' check (audience in ('all', 'active', 'new')),
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null,
  expires_at timestamptz
);
alter table public.broadcasts enable row level security;
drop policy if exists broadcasts_read_live on public.broadcasts;
create policy broadcasts_read_live on public.broadcasts for select to authenticated
  using (expires_at is null or expires_at > now());
drop policy if exists broadcasts_admin_write on public.broadcasts;
create policy broadcasts_admin_write on public.broadcasts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ٩) صحة النظام: نسخة الداتابيز، عدد الدوال، آخر بث، آخر بلاغ.
create or replace function public.admin_health() returns json
language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not public.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  select json_build_object(
    'db_version', current_setting('server_version'),
    'functions', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'),
    'tables', (select count(*) from pg_tables where schemaname = 'public'),
    'last_broadcast', (select max(created_at) from public.broadcasts),
    'last_report', (select max(created_at) from public.reports),
    'now', now()
  ) into r;
  return r;
end $$;
revoke all on function public.admin_health() from public;
grant execute on function public.admin_health() to authenticated;

-- ١٠) آخر البلاغات + البث للأدمن (قراءة).
create or replace function public.admin_reports(p_limit int default 50) returns json
language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not public.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  select coalesce(json_agg(row_to_json(t) order by t.created_at desc), '[]'::json) into r
  from (select * from public.reports order by created_at desc limit greatest(1, least(coalesce(p_limit, 50), 200))) t;
  return coalesce(r, '[]'::json);
end $$;
revoke all on function public.admin_reports(int) from public;
grant execute on function public.admin_reports(int) to authenticated;

create or replace function public.admin_report_set(p_id bigint, p_status text) returns json
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  if p_status not in ('open', 'seen', 'closed') then raise exception 'bad_status' using errcode = '22023'; end if;
  update public.reports set status = p_status, handled_at = now(), handled_by = auth.uid() where id = p_id;
  return json_build_object('ok', true);
end $$;
revoke all on function public.admin_report_set(bigint, text) from public;
grant execute on function public.admin_report_set(bigint, text) to authenticated;

-- ١١) إرسال بث.
create or replace function public.admin_broadcast(p_title text, p_body text, p_audience text default 'all', p_hours int default 72) returns json
language plpgsql security definer set search_path = public as $$
declare nid bigint;
begin
  if not public.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  insert into public.broadcasts (title, body, audience, created_by, expires_at)
  values (left(p_title, 120), left(p_body, 1000), coalesce(p_audience, 'all'), auth.uid(), now() + make_interval(hours => greatest(1, least(coalesce(p_hours, 72), 720))))
  returning id into nid;
  return json_build_object('ok', true, 'id', nid);
end $$;
revoke all on function public.admin_broadcast(text, text, text, int) from public;
grant execute on function public.admin_broadcast(text, text, text, int) to authenticated;

-- ١٢) المحتوى: الكلمات المشتركة والقوايم العامة والغرف العامة (قراءة للأدمن).
create or replace function public.admin_content(p_limit int default 50) returns json
language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not public.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  select json_build_object(
    'rooms', coalesce((select json_agg(row_to_json(x) order by x.created_at desc) from (
        select id, name, slug, is_public, permanent, created_at, expires_at,
               (select count(*) from public.room_members m where m.room_id = rooms.id and m.left_at is null) as members
        from public.rooms order by created_at desc limit greatest(1, least(coalesce(p_limit, 50), 200))) x), '[]'::json),
    'lists', coalesce((select json_agg(row_to_json(y) order by y.created_at desc) from (
        select id, name, created_at, owner, coalesce(array_length(terms, 1), 0) as words from public.shared_lists order by created_at desc limit greatest(1, least(coalesce(p_limit, 50), 200))) y), '[]'::json)
  ) into r;
  return r;
end $$;
revoke all on function public.admin_content(int) from public;
grant execute on function public.admin_content(int) to authenticated;
