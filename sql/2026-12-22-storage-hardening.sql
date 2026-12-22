-- 2026-12-22: تقوية تخزين صور الشات (bucket: chat)
-- الحالة اللي اتفحصت: bucket خاص (public=false)، RLS شغال، ٣ سياسات:
--   chat_up    : الواحد يرفع في فولدره هو وبس، ولصاحب متبادل.
--   chat_down  : الواحد يقرا فولدره أو فولدر اللي بيراسله، وبشرط المتابعة المتبادلة.
--   chat_del_own: يمسح من فولدره هو بس.
-- يعني مفيش ملف مكشوف لأي حد.
-- اتأكدت كمان: allowed_mime_types مش فاضي — مسموح صور (jpeg/png/webp) وصوت (webm/mp4/mpeg/ogg/aac/m4a)
-- والحد ٤ ميجا للملف. فمش محتاج نلمسه (ولو حصرناه على الصور بس كنا هنكسر الرسايل الصوتية).
-- الناقص الحقيقي: مفيش أي سقف على عدد الملفات ولا على سرعة الرفع →
-- صاحبين متبادلين يقدروا يملّوا مساحة المشروع (الخطة المجانية ١ جيجا) وده يوقف كل حاجة.

-- سقف عدد + سرعة رفع (العدّاد على نفس دالة rate_hit المستخدمة في باقي الحدود)
create or replace function public.chat_upload_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare uid uuid := auth.uid(); n int;
begin
  if new.bucket_id <> 'chat' then return new; end if;
  if uid is null then return new; end if;
  -- ٢٠ رفع في الدقيقة
  if not public.rate_hit('chat_up:' || uid::text, 60, 20) then
    raise exception 'rate_limited' using errcode = '42901', hint = 'chat_up';
  end if;
  -- ٦٠٠ صورة كحد أقصى للشخص
  select count(*) into n from storage.objects o
   where o.bucket_id = 'chat'
     and split_part(o.name, '/', 1) = uid::text;
  if n >= 600 then
    raise exception 'storage_quota' using errcode = '42902', hint = 'chat';
  end if;
  return new;
end $function$;

drop trigger if exists chat_upload_guard on storage.objects;
create trigger chat_upload_guard before insert on storage.objects
for each row execute function public.chat_upload_guard();
