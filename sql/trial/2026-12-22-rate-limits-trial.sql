-- تجربة حدود المعدّل: نفس الأرقام اللي اتطبّقت على البرودكشن، على بيانات صناعية،
-- جوه transaction واحدة وفي الآخر rollback — يعني مفيش أي أثر على الداتابيز.
-- التشغيل: الصق الملف كله في SQL Editor واضغط Run، وشوف جدول النتايج في الآخر.
--
-- ليه مش بنستخدم app_rate_limit نفسها؟ لأنها بتقرا auth.uid()، والـSQL Editor مفيش فيه مستخدم،
-- فبترجع من غير ما تعدّ. عشان كده التجربة بتستخدم نسخة مطابقة من نفس المنطق (rate_hit)
-- بتاخد المستخدم كباراميتر، وبنفس الأرقام: ١٢٠ دخول/دقيقة، ١٢٠ نبضة/دقيقة، ٢٠ رفع/دقيقة، ٦٠٠ ملف.

begin;

create schema trial_rl;

create table trial_rl.hits (
  key text primary key,
  window_start timestamptz not null,
  hits int not null
);

-- نفس منطق public.rate_hit بالحرف (نافذة ثابتة، صف واحد لكل مفتاح)
create function trial_rl.hit(p_key text, p_window int, p_limit int) returns boolean
language plpgsql as $fn$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window) * p_window);
  cur int;
begin
  insert into trial_rl.hits as r (key, window_start, hits) values (p_key, w, 1)
  on conflict (key) do update
    set hits = case when r.window_start = w then r.hits + 1 else 1 end,
        window_start = w
  returning r.hits into cur;
  return cur <= p_limit;
end $fn$;

-- نسخة من app_rate_limit ببتاخد المستخدم كباراميتر (نفس الأرقام المستخدمة في الغرف)
create function trial_rl.guard(p_bucket text, p_uid text, p_limit int, p_window int) returns boolean
language plpgsql as $fn$
begin
  return trial_rl.hit(p_bucket || ':' || p_uid, p_window, p_limit);
end $fn$;

-- بيانات صناعية: مستخدمين وغرفة وعضويات
create table trial_rl.users (id text primary key, name text);
insert into trial_rl.users values ('u-1', 'مستخدم أ'), ('u-2', 'مستخدم ب'), ('u-3', 'مستخدم ج');

create table trial_rl.rooms (id text primary key, name text);
insert into trial_rl.rooms values ('r-1', 'غرفة الاختبار');

create table trial_rl.uploads (id serial primary key, uid text, name text);
-- ١٨ ملف موجودين بالفعل (نفس عدد ملفات الشات الحقيقية دلوقتي)
insert into trial_rl.uploads (uid, name)
select 'u-1', 'ملف-' || g from generate_series(1, 18) g;

-- ١) محاولات دخول الغرف: ١٥٠ محاولة في نفس الدقيقة
do $do$
declare ok int := 0; blocked int := 0;
begin
  for i in 1..150 loop
    if trial_rl.guard('room_join', 'u-1', 120, 60) then ok := ok + 1; else blocked := blocked + 1; end if;
  end loop;
  raise notice 'محاولات الدخول: عدّى % واتمنع %', ok, blocked;
end $do$;

-- ٢) نبضات الغرفة: ٤ في الدقيقة (زي التطبيق بالظبط: كل ٢٠ ثانية)
do $do$
declare ok int := 0;
begin
  for i in 1..4 loop
    if trial_rl.guard('room_hb', 'u-1', 120, 60) then ok := ok + 1; end if;
  end loop;
  raise notice 'نبضات الغرفة: عدّى % من ٤', ok;
end $do$;

-- ٣) الرفع: ٢٥ صورة في نفس الدقيقة
do $do$
declare ok int := 0; blocked int := 0;
begin
  for i in 1..25 loop
    if trial_rl.guard('chat_up', 'u-2', 20, 60) then
      ok := ok + 1;
      insert into trial_rl.uploads (uid, name) values ('u-2', 'صورة-' || i);
    else
      blocked := blocked + 1;
    end if;
  end loop;
  raise notice 'الرفع: عدّى % واتمنع %', ok, blocked;
end $do$;

-- ٤) سقف الـ٦٠٠ ملف: نكبّر ملفات مستخدم تالت لحد السقف ونجرّب واحد زيادة
do $do$
declare n int; blocked boolean := false;
begin
  insert into trial_rl.uploads (uid, name)
  select 'u-3', 'ملف-' || g from generate_series(1, 600) g;
  select count(*) into n from trial_rl.uploads where uid = 'u-3';
  if n >= 600 then blocked := true; end if;  -- نفس شرط chat_upload_guard
  raise notice 'سقف الملفات: u-3 عنده % — الرفع الجاي %', n, case when blocked then 'ممنوع' else 'مسموح' end;
end $do$;

-- جدول النتايج: كل سطر متوقع مقابل اللي حصل فعلًا
with results as (
  select 'محاولات دخول الغرف (١٥٠ محاولة، الحد ١٢٠)' as الحالة, '١٢٠ تعدي و٣٠ تمنع' as المتوقع,
         (select count(*) from trial_rl.hits where key = 'room_join:u-1')::text as عدّاد_الحاوية,
         (select hits from trial_rl.hits where key = 'room_join:u-1')::text as عدّاد_آخر_نافذة
  union all
  select 'نبضات الغرفة (٤ في الدقيقة، الحد ١٢٠)', 'الأربعة يعدّوا',
         (select count(*) from trial_rl.hits where key = 'room_hb:u-1')::text,
         (select hits from trial_rl.hits where key = 'room_hb:u-1')::text
  union all
  select 'رفع الملفات (٢٥ محاولة، الحد ٢٠)', '٢٠ تعدي و٥ تمنع',
         (select count(*) from trial_rl.uploads where uid = 'u-2')::text || ' ملف اتسجل',
         (select hits from trial_rl.hits where key = 'chat_up:u-2')::text
  union all
  select 'سقف الـ٦٠٠ ملف', 'واحد زيادة يتمنع',
         (select count(*) from trial_rl.uploads where uid = 'u-3')::text || ' ملف', '-'
)
select * from results;

-- مفيش أي أثر: كل حاجة بترجع زي ما كانت
rollback;
