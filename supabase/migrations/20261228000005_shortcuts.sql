-- 末尾追加時は通常 MIN だけを参照。下限到達時、または隣接交換時のみ兄弟を走査。

create function public.memo_order_shortcut(p_owner bigint, p_group_name text, p_id bigint, p_swap bigint)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
    v_min integer;
    v_ids bigint[];
    v_values integer[];
    v_i integer;
    v_j integer;
    v_unique boolean;
begin
    if p_id is null then
        select min(priority) into v_min from public.ui_shortcuts
        where owner_id = p_owner and group_name = p_group_name and deleted_at is null;
        if v_min is null then return 0; end if;
        if v_min > -2147483648 then return v_min - 1; end if;
    end if;

    select array_agg(shortcut_id order by priority desc, shortcut_id),
           array_agg(priority order by priority desc, shortcut_id),
           count(distinct priority) = count(*)
    into v_ids, v_values, v_unique
    from public.ui_shortcuts where owner_id = p_owner and group_name = p_group_name and deleted_at is null;

    if p_id is not null then
        v_i := array_position(v_ids, p_id);
        v_j := array_position(v_ids, p_swap);
        if abs(v_i - v_j) is distinct from 1 then raise exception 'INVALID_INPUT'; end if;
        if v_unique then
            update public.ui_shortcuts set
                priority = case when shortcut_id = p_id then v_values[v_j] else v_values[v_i] end,
                updated_at = public.memo_tick(updated_at)
            where shortcut_id in (p_id, p_swap);
            return null;
        end if;
        v_ids[v_i] := p_swap;
        v_ids[v_j] := p_id;
    end if;

    update public.ui_shortcuts as t
    set priority = 1 - s.pos, updated_at = public.memo_tick(t.updated_at)
    from unnest(v_ids) with ordinality as s(id, pos)
    where t.shortcut_id = s.id and t.priority <> 1 - s.pos;
    return -cardinality(v_ids);
end;
$$;
revoke all on function public.memo_order_shortcut(bigint, text, bigint, bigint) from public, anon, authenticated, service_role;

create function public.create_shortcut(p_title text, p_word text, p_group_name text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
    v_uid bigint := public.memo_actor();
    v_row public.ui_shortcuts;
begin
    perform public.memo_lock(v_uid, null);
    if not public.memo_active(v_uid) then raise exception 'ACCOUNT_INACTIVE'; end if;
    insert into public.ui_shortcuts (owner_id, title, word, group_name, priority)
    values (v_uid, p_title, p_word, p_group_name,
        public.memo_order_shortcut(v_uid, p_group_name, null, null))
    returning shortcut_id into v_row.shortcut_id;
    return v_row.shortcut_id;
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.create_shortcut(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.create_shortcut(text, text, text) to authenticated;

create function public.update_shortcut(p_shortcut_id bigint, p_title text, p_word text, p_group_name text, p_updated_at timestamptz)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
    v_uid bigint := public.memo_actor();
    v_row public.ui_shortcuts;
begin
    perform public.memo_lock(v_uid, null);
    if not public.memo_active(v_uid) then raise exception 'ACCOUNT_INACTIVE'; end if;
    select * into v_row from public.ui_shortcuts
    where owner_id = v_uid and shortcut_id = p_shortcut_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_row.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
    perform public.memo_version(v_row.updated_at, p_updated_at);
    if (v_row.title, v_row.word, v_row.group_name)
        is not distinct from (p_title, p_word, p_group_name) then return v_row.updated_at; end if;
    if v_row.group_name <> p_group_name then
        v_row.priority := public.memo_order_shortcut(v_uid, p_group_name, null, null);
    end if;
    update public.ui_shortcuts set title = p_title, word = p_word, group_name = p_group_name,
        priority = v_row.priority, updated_at = public.memo_tick(updated_at)
    where shortcut_id = p_shortcut_id returning updated_at into v_row.updated_at;
    return v_row.updated_at;
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.update_shortcut(bigint, text, text, text, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.update_shortcut(bigint, text, text, text, timestamptz) to authenticated;

create function public.delete_shortcut(p_shortcut_id bigint, p_updated_at timestamptz)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
    v_uid bigint := public.memo_actor();
    v_row public.ui_shortcuts;
begin
    perform public.memo_lock(v_uid, null);
    if not public.memo_active(v_uid) then raise exception 'ACCOUNT_INACTIVE'; end if;
    select * into v_row from public.ui_shortcuts
    where owner_id = v_uid and shortcut_id = p_shortcut_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_row.deleted_at is not null then return; end if;
    perform public.memo_version(v_row.updated_at, p_updated_at);
    v_row.updated_at := public.memo_tick(v_row.updated_at);
    update public.ui_shortcuts set deleted_at = v_row.updated_at, updated_at = v_row.updated_at
    where shortcut_id = p_shortcut_id;
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.delete_shortcut(bigint, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.delete_shortcut(bigint, timestamptz) to authenticated;

create function public.reorder_shortcut(p_shortcut_id bigint, p_swap_shortcut_id bigint, p_updated_at timestamptz)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
    v_uid bigint := public.memo_actor();
    v_row public.ui_shortcuts;
begin
    perform public.memo_lock(v_uid, null);
    if not public.memo_active(v_uid) then raise exception 'ACCOUNT_INACTIVE'; end if;
    select * into v_row from public.ui_shortcuts
    where owner_id = v_uid and shortcut_id = p_shortcut_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_row.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
    perform public.memo_version(v_row.updated_at, p_updated_at);
    perform public.memo_order_shortcut(v_uid, v_row.group_name, p_shortcut_id, p_swap_shortcut_id);
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.reorder_shortcut(bigint, bigint, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.reorder_shortcut(bigint, bigint, timestamptz) to authenticated;
