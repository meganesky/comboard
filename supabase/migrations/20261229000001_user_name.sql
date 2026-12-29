-- 既存アカウントは初回設定までNULL。論理削除後も名前を予約する。
alter table public.user_accounts
    add column user_name text collate "C",
    add constraint user_accounts_user_name_length_ck check (char_length(user_name) between 1 and 30),
    add constraint user_accounts_user_name_uq unique (user_name);

grant select (user_name) on public.user_accounts to anon, authenticated;

-- 名前なしで新規登録できる旧シグネチャを残さない。
drop function public.register_account(bigint);

create function public.register_account(p_game_id bigint, p_user_name text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
    v_uuid uuid := auth.uid();
    v_uid bigint;
    -- String.trim() と同じ空白文字を両端だけ除去する。
    v_name text := btrim(p_user_name, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
begin
    if v_uuid is null then raise exception 'UNAUTHENTICATED'; end if;
    if v_name is null or char_length(v_name) not between 1 and 30 then
        raise exception 'INVALID_NAME';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(v_uuid::text, 0));
    v_uid := public.get_my_uid();
    if v_uid is not null then
        perform public.memo_lock(v_uid, null);
        if not public.memo_active(v_uid) then raise exception 'ACCOUNT_INACTIVE'; end if;
        -- 移行前のアカウントだけが対象。設定済みなら再登録しても元の名前を維持する。
        update public.user_accounts
        set user_name = v_name, updated_at = clock_timestamp()
        where uid = v_uid and user_name is null;
        return v_uid;
    end if;
    if not exists (select 1 from public.game_master where game_id = p_game_id) then
        raise exception 'INVALID_INPUT';
    end if;
    insert into public.user_accounts (game_id, user_name) values (p_game_id, v_name) returning uid into v_uid;
    insert into public.user_credentials (uid, uuid) values (v_uid, v_uuid);
    insert into public.tree_nodes (owner_id, title, inherit_command, priority)
    values (v_uid, 'root', false, 0);
    return v_uid;
end;
$$;
revoke all on function public.register_account(bigint, text) from public, anon, authenticated, service_role;
grant execute on function public.register_account(bigint, text) to authenticated;
