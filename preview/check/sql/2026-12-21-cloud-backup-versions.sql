-- النسخ الاحتياطية المتعددة في حساب المستخدم: صف لكل نسخة، وآخر ١٠ بس بتفضل لكل مستخدم.
-- الجدول موجود على السيرفر من الداشبورد، والملف ده بيوصفه زي ما هو فعلاً (اتقرأ من information_schema
-- وpg_indexes وpg_policy وpg_constraint يوم ٢٠٢٦-١٢-٢١) وبيضمن إن أي بيئة تانية تطلع بنفس الشكل.
-- كل سطر متكرر بأمان: مفيش حذف ولا تعديل لأي بيانات موجودة.

-- ١) عدّاد الـid: bigserial يعني sequence مستقلة مربوطة بعمود id.
create sequence if not exists public.cloud_backup_versions_id_seq;

-- ٢) الجدول: data هي النسخة نفسها (نفس شكل buildSnapshot في services/cloudBackup.js)،
-- وlists/words أعداد جاهزة للعرض السريع في صفحة التشخيص من غير ما نقرا الـjsonb كله.
create table if not exists public.cloud_backup_versions (
  id bigint not null default nextval('public.cloud_backup_versions_id_seq'::regclass),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  lists integer not null default 0,
  words integer not null default 0,
  data jsonb not null,
  constraint cloud_backup_versions_pkey primary key (id)
);

alter sequence public.cloud_backup_versions_id_seq owned by public.cloud_backup_versions.id;

-- ٣) فهرس القراءة: «آخر ١٠ نسخ للمستخدم» بالظبط اللي listVersions بيعمله.
create index if not exists cbv_user_idx on public.cloud_backup_versions (user_id, created_at desc);

-- ٤) RLS: كل صف لصاحبه بس. صفر وصول لغير المسجلين، ومفيش سياسة تحديث (النسخة مش بتتعدل بعد ما تتكتب).
alter table public.cloud_backup_versions enable row level security;

drop policy if exists cbv_select_own on public.cloud_backup_versions;
create policy cbv_select_own on public.cloud_backup_versions for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists cbv_insert_own on public.cloud_backup_versions;
create policy cbv_insert_own on public.cloud_backup_versions for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists cbv_delete_own on public.cloud_backup_versions;
create policy cbv_delete_own on public.cloud_backup_versions for delete to authenticated
  using (auth.uid() = user_id);

-- ٥) الصلاحيات: اللي التطبيق محتاجه بس. (سوبابيز بتدّي anon الصلاحيات افتراضيًا كمان،
-- لكن RLS بيقفلها لأن مفيش سياسة لـanon — فمش محتاجين نكررها هنا.)
grant select, insert, delete on public.cloud_backup_versions to authenticated;
grant all on public.cloud_backup_versions to service_role;
grant usage, select on sequence public.cloud_backup_versions_id_seq to authenticated, service_role;
