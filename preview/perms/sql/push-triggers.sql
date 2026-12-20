-- Documentation copy of what is live in Supabase (project ihuspujnudlrtiafxbyd). The secret is NOT stored here.
-- Replace <PUSH_SECRET> with the value of the PUSH_SECRET edge-function secret when re-creating.
create or replace function public.notify_push() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  perform net.http_post(
    url := 'https://ihuspujnudlrtiafxbyd.supabase.co/functions/v1/push',
    headers := jsonb_build_object('content-type','application/json','x-push-secret','<PUSH_SECRET>'),
    body := jsonb_build_object('type', TG_OP, 'table', TG_TABLE_NAME, 'record', to_jsonb(NEW)));
  return NEW;
end $$;
create trigger messages_push after insert on public.messages for each row execute function notify_push();
create trigger follows_push after insert on public.follows for each row when (new.status = 'pending') execute function notify_push();
-- Other triggers seen on these tables: lim_msg / lim_fo (before insert, limit_rate()), follow_status (before insert, set_follow_status()).
-- To disable the follow-request push in one line: drop trigger follows_push on public.follows;
