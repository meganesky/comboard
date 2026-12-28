create function public.memo_actor()
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare v_uid bigint;
begin
    if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
    v_uid := public.get_my_uid();
    if v_uid is null then raise exception 'ACCOUNT_NOT_REGISTERED'; end if;
    return v_uid;
end;
$$;
revoke all on function public.memo_actor() from public, anon, authenticated, service_role;

create function public.memo_lock(p_uid bigint, p_other bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
    perform uid from public.user_accounts
    where uid in (p_uid, p_other) order by uid for update;
end;
$$;
revoke all on function public.memo_lock(bigint, bigint) from public, anon, authenticated, service_role;

create function public.memo_active(p_uid bigint)
returns boolean
language sql security definer set search_path = ''
as $$
select exists (select 1 from public.user_accounts where uid = p_uid and deleted_at is null);
$$;
revoke all on function public.memo_active(bigint) from public, anon, authenticated, service_role;

create function public.memo_version(p_current timestamptz, p_updated_at timestamptz)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
    if p_updated_at is null or p_current is distinct from p_updated_at then
        raise exception 'CONFLICT';
    end if;
end;
$$;
revoke all on function public.memo_version(timestamptz, timestamptz) from public, anon, authenticated, service_role;

create function public.memo_tick(p_old timestamptz)
returns timestamptz
language sql security definer set search_path = ''
as $$
select greatest(clock_timestamp(), p_old + interval '1 microsecond');
$$;
revoke all on function public.memo_tick(timestamptz) from public, anon, authenticated, service_role;

create function public.get_account_status()
returns table(status text, uid bigint)
language plpgsql security definer set search_path = ''
as $$
declare v_uid bigint := public.get_my_uid();
begin
    if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
    return query select case when v_uid is null then 'unregistered'
        when public.memo_active(v_uid) then 'active' else 'disabled' end, v_uid;
end;
$$;
revoke all on function public.get_account_status() from public, anon, authenticated, service_role;
grant execute on function public.get_account_status() to authenticated;

create function public.register_account(p_game_id bigint)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
    v_uuid uuid := auth.uid();
    v_uid bigint;
begin
    if v_uuid is null then raise exception 'UNAUTHENTICATED'; end if;
    perform pg_advisory_xact_lock(hashtextextended(v_uuid::text, 0));
    v_uid := public.get_my_uid();
    if v_uid is not null then
        perform public.memo_lock(v_uid, null);
        if not public.memo_active(v_uid) then raise exception 'ACCOUNT_INACTIVE'; end if;
        return v_uid;
    end if;
    if not exists (select 1 from public.game_master where game_id = p_game_id) then
        raise exception 'INVALID_INPUT';
    end if;
    insert into public.user_accounts (game_id) values (p_game_id) returning uid into v_uid;
    insert into public.user_credentials (uid, uuid) values (v_uid, v_uuid);
    insert into public.tree_nodes (owner_id, title, inherit_command, priority)
    values (v_uid, 'root', false, 0);
    return v_uid;
end;
$$;
revoke all on function public.register_account(bigint) from public, anon, authenticated, service_role;
grant execute on function public.register_account(bigint) to authenticated;

create function public.update_page_settings(p_page_title text, p_page_desc text, p_header_str text, p_updated_at timestamptz)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
    v_uid bigint := public.memo_actor();
    v_row public.user_accounts;
begin
    perform public.memo_lock(v_uid, null);
    if not public.memo_active(v_uid) then raise exception 'ACCOUNT_INACTIVE'; end if;
    select * into strict v_row from public.user_accounts where uid = v_uid;
    perform public.memo_version(v_row.updated_at, p_updated_at);
    if (v_row.page_title, v_row.page_desc, v_row.header_str)
        is not distinct from (p_page_title, p_page_desc, p_header_str) then
        return v_row.updated_at;
    end if;
    update public.user_accounts set page_title = p_page_title, page_desc = p_page_desc,
        header_str = p_header_str, updated_at = public.memo_tick(updated_at)
    where uid = v_uid returning updated_at into v_row.updated_at;
    return v_row.updated_at;
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.update_page_settings(text, text, text, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.update_page_settings(text, text, text, timestamptz) to authenticated;

create function public.delete_account()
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
end;
$$;
revoke all on function public.delete_account() from public, anon, authenticated, service_role;
grant execute on function public.delete_account() to authenticated;

create function public.grant_editor(p_editor_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid bigint := public.memo_actor();
begin
    perform public.memo_lock(v_uid, p_editor_id);
    if not public.memo_active(v_uid) then raise exception 'ACCOUNT_INACTIVE'; end if;
    if p_editor_id is null then raise exception 'INVALID_INPUT'; end if;
    if v_uid = p_editor_id or not public.memo_active(p_editor_id) then
        raise exception 'INVALID_INPUT';
    end if;
    insert into public.user_permissions (owner_id, editor_id)
    values (v_uid, p_editor_id) on conflict do nothing;
end;
$$;
revoke all on function public.grant_editor(bigint) from public, anon, authenticated, service_role;
grant execute on function public.grant_editor(bigint) to authenticated;

create function public.revoke_editor(p_editor_id bigint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid bigint := public.memo_actor();
begin
    perform public.memo_lock(v_uid, p_editor_id);
    if not public.memo_active(v_uid) then raise exception 'ACCOUNT_INACTIVE'; end if;
    if p_editor_id is null then raise exception 'INVALID_INPUT'; end if;
    -- 存在しない相手も取消済みとして扱う。
    delete from public.user_permissions where owner_id = v_uid and editor_id = p_editor_id;
end;
$$;
revoke all on function public.revoke_editor(bigint) from public, anon, authenticated, service_role;
grant execute on function public.revoke_editor(bigint) to authenticated;

create function public.set_common_password(p_actor_uuid uuid, p_new_hash text)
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
end;
$$;
revoke all on function public.set_common_password(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.set_common_password(uuid, text) to service_role;
