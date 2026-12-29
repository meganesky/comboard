-- 試行履歴ではなく、各対象の現在の集計期間だけを保存する。
create table public.rate_limits (
    scope text not null,
    target_key text not null,
    attempt_count integer not null,
    window_start timestamptz not null,
    constraint rate_limits_pk primary key (scope, target_key)
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from public, anon, authenticated, service_role;

-- 0なら照合可能。正の値は再試行までの秒数。IPはサーバーでHMAC化済み。
create function public.consume_rate_limit(p_action text, p_owner_id bigint, p_ip_key text)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner text := p_owner_id::text;
    v_now timestamptz;
    v_window constant interval := interval '60 seconds';
    v_wait integer := 0;
    v_rule record;
    v_row public.rate_limits%rowtype;
begin
    if p_owner_id is null or p_owner_id <= 0 or p_action is null
       or p_action not in ('guest', 'settings')
       or (p_action = 'guest' and (p_ip_key is null or p_ip_key !~ '^[0-9a-f]{64}$')) then
        raise exception 'INVALID_INPUT';
    end if;

    -- 同じ操作種別では全体枠を必ず共有する。短い判定だけ直列化し、照合前に解放。
    perform pg_advisory_xact_lock(42710, case when p_action = 'guest' then 1 else 2 end);
    v_now := clock_timestamp();
    begin
        for v_rule in
            select * from (values
                ('guest', 'guest_global', 'all', 300),
                ('guest', 'guest_ip', p_ip_key, 30),
                ('guest', 'guest_page', v_owner, 60),
                ('guest', 'guest_ip_page', p_ip_key || ':' || v_owner, 15),
                ('settings', 'setting_global', 'all', 60),
                ('settings', 'password_setting', v_owner, 5)
            ) as rules(action, scope, target_key, max_count)
            where action = p_action
        loop
            select * into v_row from public.rate_limits
            where scope = v_rule.scope and target_key = v_rule.target_key;
            if not found or v_row.window_start + v_window <= v_now then
                insert into public.rate_limits (scope, target_key, attempt_count, window_start)
                values (v_rule.scope, v_rule.target_key, 1, v_now)
                on conflict (scope, target_key) do update set attempt_count = 1, window_start = v_now;
            elsif v_row.attempt_count >= v_rule.max_count then
                v_wait := greatest(v_wait, ceil(extract(epoch from v_row.window_start + v_window - v_now))::integer);
            else
                update public.rate_limits set attempt_count = attempt_count + 1
                where scope = v_rule.scope and target_key = v_rule.target_key;
            end if;
        end loop;
        -- どれか一つでも拒否なら、このブロック内の加算をすべて取り消す。
        if v_wait > 0 then raise sqlstate 'P4290'; end if;
    exception when sqlstate 'P4290' then
        return v_wait;
    end;
    return 0;
end;
$$;
revoke all on function public.consume_rate_limit(text, bigint, text) from public, anon, authenticated, service_role;
grant execute on function public.consume_rate_limit(text, bigint, text) to service_role;

-- UTC 18:00（日本時間 03:00）。集計期間のリセットは上記RPCで行う。
create extension if not exists pg_cron;
select cron.schedule('comboard-rate-limit-cleanup', '0 18 * * *',
    $$delete from public.rate_limits where window_start < now() - interval '24 hours'$$);
