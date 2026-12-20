alter table public.reports add column if not exists status text not null default 'open';
alter table public.reports add column if not exists target_kind text default 'user';
alter table public.reports add column if not exists target_id text;
alter table public.reports add column if not exists body text;
alter table public.reports add column if not exists handled_at timestamptz;
alter table public.reports add column if not exists handled_by uuid references public.profiles(id) on delete set null;

create or replace function public.admin_reports(p_limit int default 50) returns json
language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not public.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  select coalesce(json_agg(row_to_json(t) order by t.created_at desc), '[]'::json) into r
  from (
    select id,
           reporter,
           coalesce(target_kind, 'user') as target_kind,
           coalesce(target_id, target_username) as target_id,
           coalesce(body, reason) as body,
           coalesce(status, 'open') as status,
           created_at,
           handled_at
    from public.reports
    order by created_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 200))
  ) t;
  return coalesce(r, '[]'::json);
end $$;
revoke all on function public.admin_reports(int) from public;
grant execute on function public.admin_reports(int) to authenticated;

select count(*) as reports_rows from public.reports;
