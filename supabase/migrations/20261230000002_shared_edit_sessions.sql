-- 生のトークンはDBに送らない。認証セッションとは独立し、ページ単位で発行する。
create table public.shared_edit_sessions (
    session_id bigint generated always as identity constraint shared_edit_sessions_pk primary key,
    owner_id bigint not null constraint shared_edit_sessions_owner_fk
        references public.user_accounts(uid) on delete restrict,
    token_hash text not null constraint shared_edit_sessions_token_ck check (token_hash ~ '^[0-9a-f]{64}$'),
    created_at timestamptz not null,
    expires_at timestamptz not null,
    constraint shared_edit_sessions_token_uq unique (token_hash),
    constraint shared_edit_sessions_period_ck check (expires_at = created_at + interval '168 hours')
);
alter table public.shared_edit_sessions enable row level security;
revoke all on public.shared_edit_sessions from public, anon, authenticated, service_role;
revoke all on sequence public.shared_edit_sessions_session_id_seq from public, anon, authenticated, service_role;
create index shared_edit_sessions_owner_idx on public.shared_edit_sessions (owner_id);
create index shared_edit_sessions_expiry_idx on public.shared_edit_sessions (expires_at);

-- 画面表示の確認用。編集時には必ずロック取得後に再照合する。
create function public.guest_session_expiry(p_owner bigint, p_token_hash text)
returns timestamptz
language sql security definer set search_path = ''
as $$
    select s.expires_at
    from public.shared_edit_sessions s
    join public.user_credentials c on c.uid = s.owner_id
    where s.owner_id = p_owner and s.token_hash = p_token_hash
        and s.expires_at > clock_timestamp() and c.common_password_hash is not null
        and public.memo_active(s.owner_id);
$$;
revoke all on function public.guest_session_expiry(bigint, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_session_expiry(bigint, text) to service_role;

create function public.guest_revoke_session(p_owner bigint, p_token_hash text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
    perform public.memo_lock(p_owner, null);
    delete from public.shared_edit_sessions where owner_id = p_owner and token_hash = p_token_hash;
end;
$$;
revoke all on function public.guest_revoke_session(bigint, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_revoke_session(bigint, text) to service_role;

-- p_expected_hashあり：サーバーで照合したパスワードで編集し、成功時だけ発行。
-- 省略時：既存セッションで編集。期限は延長しない。
create function public.guest_session_edit(
    p_owner bigint, p_token_hash text, p_operation text, p_args jsonb, p_expected_hash text default null
) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
    v_node bigint := (p_args->>'p_node_id')::bigint;
    v_parent bigint := (p_args->>'p_parent_id')::bigint;
    v_combo bigint := (p_args->>'p_combo_id')::bigint;
    v_title text := p_args->>'p_title';
    v_version timestamptz := (p_args->>'p_updated_at')::timestamptz;
    v_source bigint;
    v_digest text;
    v_created bigint;
    v_now timestamptz;
begin
    perform public.memo_lock(p_owner, null);
    if not public.memo_active(p_owner) then raise exception 'FORBIDDEN'; end if;

    -- パスワードが同じページ同士でもセッションを共有させない。移動は移動元で検査。
    case
        when p_operation = 'create_tree_node' then v_source := v_parent;
        when p_operation in ('update_combo','move_combo','delete_combo','reorder_combo') then
            select node_id into v_source from public.combo_data where combo_id = v_combo;
        else v_source := v_node;
    end case;
    if not exists (
        select 1 from public.tree_nodes where node_id = v_source and owner_id = p_owner
    ) then raise exception 'FORBIDDEN'; end if;

    select common_password_hash into v_digest from public.user_credentials where uid = p_owner;
    if p_expected_hash is null then
        if public.guest_session_expiry(p_owner, p_token_hash) is null then
            raise exception 'SESSION_EXPIRED';
        end if;
    elsif v_digest is distinct from p_expected_hash then
        raise exception 'FORBIDDEN';
    end if;

    -- 動的SQLは使わず、従来のゲスト用10操作だけを同じトランザクション内で実行。
    case p_operation
        when 'create_tree_node' then
            v_created := public.guest_create_tree_node(v_parent, v_title, v_digest);
        when 'update_tree_node' then
            perform public.guest_update_tree_node(v_node, v_title, p_args->>'p_common_combo_text',
                (p_args->>'p_inherit_command')::boolean, v_version, v_digest);
        when 'move_tree_node' then
            perform public.guest_move_tree_node(v_node, v_parent, v_version, v_digest);
        when 'delete_tree_node' then
            perform public.guest_delete_tree_node(v_node, v_version, v_digest);
        when 'reorder_tree_node' then
            perform public.guest_reorder_tree_node(v_node, (p_args->>'p_swap_node_id')::bigint,
                v_version, v_digest);
        when 'create_combo' then
            v_created := public.guest_create_combo(v_node, v_title, p_args->>'p_combo_text',
                (p_args->>'p_damage')::integer, p_args->>'p_description', v_digest);
        when 'update_combo' then
            perform public.guest_update_combo(v_combo, v_title, p_args->>'p_combo_text',
                (p_args->>'p_damage')::integer, p_args->>'p_description', v_version, v_digest);
        when 'move_combo' then
            perform public.guest_move_combo(v_combo, v_node, v_version, v_digest);
        when 'delete_combo' then
            perform public.guest_delete_combo(v_combo, v_version, v_digest);
        when 'reorder_combo' then
            perform public.guest_reorder_combo(v_combo, (p_args->>'p_swap_combo_id')::bigint,
                v_version, v_digest);
        else raise exception 'FORBIDDEN';
    end case;

    if p_expected_hash is not null then
        v_now := clock_timestamp();
        insert into public.shared_edit_sessions (owner_id, token_hash, created_at, expires_at)
        values (p_owner, p_token_hash, v_now, v_now + interval '168 hours');
    end if;
    return v_created;
end;
$$;
revoke all on function public.guest_session_edit(bigint, text, text, jsonb, text)
    from public, anon, authenticated, service_role;
grant execute on function public.guest_session_edit(bigint, text, text, jsonb, text) to service_role;

-- 同じ所有者ロック内で全端末の権限を破棄する。
create or replace function public.set_common_password(p_actor_uuid uuid, p_new_hash text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid bigint;
begin
    select uid into v_uid from public.user_credentials where uuid = p_actor_uuid;
    if not found then raise exception 'FORBIDDEN'; end if;
    perform public.memo_lock(v_uid, null);
    if not public.memo_active(v_uid) then raise exception 'ACCOUNT_INACTIVE'; end if;
    if p_new_hash = '' then raise exception 'INVALID_INPUT'; end if;
    update public.user_credentials set common_password_hash = p_new_hash
    where uid = v_uid and common_password_hash is distinct from p_new_hash;
    if found then
        update public.user_accounts set updated_at = public.memo_tick(updated_at) where uid = v_uid;
    end if;
    delete from public.shared_edit_sessions where owner_id = v_uid;
end;
$$;

create or replace function public.delete_account()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
    v_uid bigint := public.memo_actor();
    v_time timestamptz;
begin
    perform public.memo_lock(v_uid, null);
    select public.memo_tick(updated_at) into v_time from public.user_accounts where uid = v_uid;
    update public.user_accounts set updated_at = v_time, deleted_at = v_time
    where uid = v_uid and deleted_at is null;
    delete from public.shared_edit_sessions where owner_id = v_uid;
end;
$$;

-- 期限切れは照合時に即拒否。物理削除は毎日05:00 JST。
select cron.schedule('comboard-shared-session-cleanup', '0 20 * * *', $job$
    delete from public.shared_edit_sessions where expires_at <= now()
$job$);
