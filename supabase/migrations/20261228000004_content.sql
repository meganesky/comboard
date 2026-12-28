create function public.memo_authorize(p_owner bigint, p_guest boolean, p_expected_hash text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_actor bigint;
begin
    if not p_guest then v_actor := public.memo_actor(); end if;
    perform public.memo_lock(p_owner, v_actor);
    if not public.memo_active(p_owner) then raise exception 'NOT_FOUND'; end if;
    if p_guest then
        if not exists (
            select 1 from public.user_credentials
            where uid = p_owner and common_password_hash = p_expected_hash
        ) then raise exception 'FORBIDDEN'; end if;
    else
        if not public.memo_active(v_actor) then raise exception 'ACCOUNT_INACTIVE'; end if;
        if v_actor <> p_owner and not exists (
            select 1 from public.user_permissions
            where owner_id = p_owner and editor_id = v_actor
        ) then raise exception 'FORBIDDEN'; end if;
    end if;
end;
$$;
revoke all on function public.memo_authorize(bigint, boolean, text) from public, anon, authenticated, service_role;

-- 末尾追加時は通常 MIN だけを参照。下限到達時、または隣接交換時のみ兄弟を走査。

create function public.memo_order_tree_node(p_parent_id bigint, p_id bigint, p_swap bigint)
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
        select min(priority) into v_min from public.tree_nodes
        where parent_id = p_parent_id and deleted_at is null;
        if v_min is null then return 0; end if;
        if v_min > -2147483648 then return v_min - 1; end if;
    end if;

    select array_agg(node_id order by priority desc, node_id),
           array_agg(priority order by priority desc, node_id),
           count(distinct priority) = count(*)
    into v_ids, v_values, v_unique
    from public.tree_nodes where parent_id = p_parent_id and deleted_at is null;

    if p_id is not null then
        v_i := array_position(v_ids, p_id);
        v_j := array_position(v_ids, p_swap);
        if abs(v_i - v_j) is distinct from 1 then raise exception 'INVALID_INPUT'; end if;
        if v_unique then
            update public.tree_nodes set
                priority = case when node_id = p_id then v_values[v_j] else v_values[v_i] end,
                updated_at = public.memo_tick(updated_at)
            where node_id in (p_id, p_swap);
            return null;
        end if;
        v_ids[v_i] := p_swap;
        v_ids[v_j] := p_id;
    end if;

    update public.tree_nodes as t
    set priority = 1 - s.pos, updated_at = public.memo_tick(t.updated_at)
    from unnest(v_ids) with ordinality as s(id, pos)
    where t.node_id = s.id and t.priority <> 1 - s.pos;
    return -cardinality(v_ids);
end;
$$;
revoke all on function public.memo_order_tree_node(bigint, bigint, bigint) from public, anon, authenticated, service_role;

create function public.memo_create_tree_node(p_parent_id bigint, p_title text, p_guest boolean, p_expected_hash text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner bigint;
    v_id bigint;
begin
    select owner_id into v_owner from public.tree_nodes where node_id = p_parent_id;
    perform public.memo_authorize(v_owner, p_guest, p_expected_hash);
    if not exists (select 1 from public.tree_nodes where node_id = p_parent_id
        and owner_id = v_owner and deleted_at is null) then raise exception 'NOT_FOUND'; end if;
    insert into public.tree_nodes (owner_id, parent_id, title, priority)
    values (v_owner, p_parent_id, p_title, public.memo_order_tree_node(p_parent_id, null, null))
    returning node_id into v_id;
    return v_id;
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.memo_create_tree_node(bigint, text, boolean, text) from public, anon, authenticated, service_role;

create function public.create_tree_node(p_parent_id bigint, p_title text)
returns bigint
language sql security definer set search_path = ''
as $$
select public.memo_create_tree_node(p_parent_id, p_title, false, null);
$$;
revoke all on function public.create_tree_node(bigint, text) from public, anon, authenticated, service_role;
grant execute on function public.create_tree_node(bigint, text) to authenticated;

create function public.guest_create_tree_node(p_parent_id bigint, p_title text, p_expected_hash text)
returns bigint
language sql security definer set search_path = ''
as $$
select public.memo_create_tree_node(p_parent_id, p_title, true, p_expected_hash);
$$;
revoke all on function public.guest_create_tree_node(bigint, text, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_create_tree_node(bigint, text, text) to service_role;

create function public.memo_update_tree_node(p_node_id bigint, p_title text, p_common_combo_text text, p_inherit_command boolean, p_updated_at timestamptz, p_guest boolean, p_expected_hash text)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner bigint;
    v_row public.tree_nodes;
    v_time timestamptz;
begin
    select n.owner_id into v_owner from public.tree_nodes n
    where n.node_id = p_node_id;
    perform public.memo_authorize(v_owner, p_guest, p_expected_hash);
    select * into v_row from public.tree_nodes where node_id = p_node_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_row.owner_id <> v_owner then raise exception 'FORBIDDEN'; end if;
    if v_row.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
    perform public.memo_version(v_row.updated_at, p_updated_at);
    if v_row.parent_id is null and p_inherit_command then raise exception 'ROOT_PROTECTED'; end if;
    if (v_row.title, v_row.common_combo_text, v_row.inherit_command)
        is not distinct from (p_title, p_common_combo_text, p_inherit_command) then
        return v_row.updated_at;
    end if;

    v_time := public.memo_tick(v_row.updated_at);
    insert into public.tree_nodes_history
        (node_id, owner_id, parent_id, title, inherit_command, common_combo_text, priority, created_at, updated_at, deleted_at, archived_at)
    select v_row.*, v_time;
    update public.tree_nodes set
        title = p_title,
        common_combo_text = p_common_combo_text,
        inherit_command = p_inherit_command, updated_at = v_time
    where node_id = p_node_id;
    return v_time;
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.memo_update_tree_node(bigint, text, text, boolean, timestamptz, boolean, text) from public, anon, authenticated, service_role;

create function public.update_tree_node(p_node_id bigint, p_title text, p_common_combo_text text, p_inherit_command boolean, p_updated_at timestamptz)
returns timestamptz
language sql security definer set search_path = ''
as $$
select public.memo_update_tree_node(p_node_id, p_title, p_common_combo_text, p_inherit_command, p_updated_at, false, null);
$$;
revoke all on function public.update_tree_node(bigint, text, text, boolean, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.update_tree_node(bigint, text, text, boolean, timestamptz) to authenticated;

create function public.guest_update_tree_node(p_node_id bigint, p_title text, p_common_combo_text text, p_inherit_command boolean, p_updated_at timestamptz, p_expected_hash text)
returns timestamptz
language sql security definer set search_path = ''
as $$
select public.memo_update_tree_node(p_node_id, p_title, p_common_combo_text, p_inherit_command, p_updated_at, true, p_expected_hash);
$$;
revoke all on function public.guest_update_tree_node(bigint, text, text, boolean, timestamptz, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_update_tree_node(bigint, text, text, boolean, timestamptz, text) to service_role;

create function public.memo_move_tree_node(p_node_id bigint, p_parent_id bigint, p_updated_at timestamptz, p_guest boolean, p_expected_hash text)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner bigint;
    v_row public.tree_nodes;
    v_time timestamptz;
begin
    select n.owner_id into v_owner from public.tree_nodes n
    where n.node_id = p_node_id;
    perform public.memo_authorize(v_owner, p_guest, p_expected_hash);
    select * into v_row from public.tree_nodes where node_id = p_node_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_row.owner_id <> v_owner then raise exception 'FORBIDDEN'; end if;
    if v_row.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
    perform public.memo_version(v_row.updated_at, p_updated_at);
    if v_row.parent_id is null then raise exception 'ROOT_PROTECTED'; end if;
    if not exists (select 1 from public.tree_nodes where node_id = p_parent_id
        and owner_id = v_owner and deleted_at is null) then raise exception 'NOT_FOUND'; end if;
    -- 根に到達しない経路（既存の循環・削除済み祖先）も拒否する。
    if (
        with recursive ancestors as (
            select node_id, parent_id from public.tree_nodes
            where node_id = p_parent_id and owner_id = v_owner and deleted_at is null
            union
            select n.node_id, n.parent_id from public.tree_nodes n
            join ancestors a on a.parent_id = n.node_id
            where n.owner_id = v_owner and n.deleted_at is null
        )
        select bool_or(node_id = p_node_id) or not bool_or(parent_id is null) from ancestors
    ) then raise exception 'CYCLE'; end if;
    if v_row.parent_id = p_parent_id then return v_row.updated_at; end if;

    v_time := public.memo_tick(v_row.updated_at);
    insert into public.tree_nodes_history
        (node_id, owner_id, parent_id, title, inherit_command, common_combo_text, priority, created_at, updated_at, deleted_at, archived_at)
    select v_row.*, v_time;
    update public.tree_nodes set
        parent_id = p_parent_id, priority = public.memo_order_tree_node(p_parent_id, null, null), updated_at = v_time
    where node_id = p_node_id;
    return v_time;
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.memo_move_tree_node(bigint, bigint, timestamptz, boolean, text) from public, anon, authenticated, service_role;

create function public.move_tree_node(p_node_id bigint, p_parent_id bigint, p_updated_at timestamptz)
returns timestamptz
language sql security definer set search_path = ''
as $$
select public.memo_move_tree_node(p_node_id, p_parent_id, p_updated_at, false, null);
$$;
revoke all on function public.move_tree_node(bigint, bigint, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.move_tree_node(bigint, bigint, timestamptz) to authenticated;

create function public.guest_move_tree_node(p_node_id bigint, p_parent_id bigint, p_updated_at timestamptz, p_expected_hash text)
returns timestamptz
language sql security definer set search_path = ''
as $$
select public.memo_move_tree_node(p_node_id, p_parent_id, p_updated_at, true, p_expected_hash);
$$;
revoke all on function public.guest_move_tree_node(bigint, bigint, timestamptz, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_move_tree_node(bigint, bigint, timestamptz, text) to service_role;

create function public.memo_delete_tree_node(p_node_id bigint, p_updated_at timestamptz, p_guest boolean, p_expected_hash text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner bigint;
    v_row public.tree_nodes;
    v_time timestamptz;
begin
    select n.owner_id into v_owner from public.tree_nodes n
    where n.node_id = p_node_id;
    perform public.memo_authorize(v_owner, p_guest, p_expected_hash);
    select * into v_row from public.tree_nodes where node_id = p_node_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_row.owner_id <> v_owner then raise exception 'FORBIDDEN'; end if;
    if v_row.deleted_at is not null then return; end if;
    perform public.memo_version(v_row.updated_at, p_updated_at);
    if v_row.parent_id is null then raise exception 'ROOT_PROTECTED'; end if;
    if exists (select 1 from public.tree_nodes where parent_id = p_node_id and deleted_at is null)
        or exists (select 1 from public.combo_data where node_id = p_node_id and deleted_at is null)
    then raise exception 'NODE_NOT_EMPTY'; end if;

    v_time := public.memo_tick(v_row.updated_at);
    insert into public.tree_nodes_history
        (node_id, owner_id, parent_id, title, inherit_command, common_combo_text, priority, created_at, updated_at, deleted_at, archived_at)
    select v_row.*, v_time;
    update public.tree_nodes set
        deleted_at = v_time, updated_at = v_time
    where node_id = p_node_id;
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.memo_delete_tree_node(bigint, timestamptz, boolean, text) from public, anon, authenticated, service_role;

create function public.delete_tree_node(p_node_id bigint, p_updated_at timestamptz)
returns void
language sql security definer set search_path = ''
as $$
select public.memo_delete_tree_node(p_node_id, p_updated_at, false, null);
$$;
revoke all on function public.delete_tree_node(bigint, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.delete_tree_node(bigint, timestamptz) to authenticated;

create function public.guest_delete_tree_node(p_node_id bigint, p_updated_at timestamptz, p_expected_hash text)
returns void
language sql security definer set search_path = ''
as $$
select public.memo_delete_tree_node(p_node_id, p_updated_at, true, p_expected_hash);
$$;
revoke all on function public.guest_delete_tree_node(bigint, timestamptz, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_delete_tree_node(bigint, timestamptz, text) to service_role;

create function public.memo_reorder_tree_node(p_node_id bigint, p_swap_node_id bigint, p_updated_at timestamptz, p_guest boolean, p_expected_hash text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner bigint;
    v_row public.tree_nodes;
    v_time timestamptz;
begin
    select n.owner_id into v_owner from public.tree_nodes n
    where n.node_id = p_node_id;
    perform public.memo_authorize(v_owner, p_guest, p_expected_hash);
    select * into v_row from public.tree_nodes where node_id = p_node_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_row.owner_id <> v_owner then raise exception 'FORBIDDEN'; end if;
    if v_row.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
    perform public.memo_version(v_row.updated_at, p_updated_at);
    if v_row.parent_id is null then raise exception 'ROOT_PROTECTED'; end if;
    perform public.memo_order_tree_node(v_row.parent_id, p_node_id, p_swap_node_id);
end;
$$;
revoke all on function public.memo_reorder_tree_node(bigint, bigint, timestamptz, boolean, text) from public, anon, authenticated, service_role;

create function public.reorder_tree_node(p_node_id bigint, p_swap_node_id bigint, p_updated_at timestamptz)
returns void
language sql security definer set search_path = ''
as $$
select public.memo_reorder_tree_node(p_node_id, p_swap_node_id, p_updated_at, false, null);
$$;
revoke all on function public.reorder_tree_node(bigint, bigint, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.reorder_tree_node(bigint, bigint, timestamptz) to authenticated;

create function public.guest_reorder_tree_node(p_node_id bigint, p_swap_node_id bigint, p_updated_at timestamptz, p_expected_hash text)
returns void
language sql security definer set search_path = ''
as $$
select public.memo_reorder_tree_node(p_node_id, p_swap_node_id, p_updated_at, true, p_expected_hash);
$$;
revoke all on function public.guest_reorder_tree_node(bigint, bigint, timestamptz, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_reorder_tree_node(bigint, bigint, timestamptz, text) to service_role;

-- 末尾追加時は通常 MIN だけを参照。下限到達時、または隣接交換時のみ兄弟を走査。

create function public.memo_order_combo(p_node_id bigint, p_id bigint, p_swap bigint)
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
        select min(priority) into v_min from public.combo_data
        where node_id = p_node_id and deleted_at is null;
        if v_min is null then return 0; end if;
        if v_min > -2147483648 then return v_min - 1; end if;
    end if;

    select array_agg(combo_id order by priority desc, combo_id),
           array_agg(priority order by priority desc, combo_id),
           count(distinct priority) = count(*)
    into v_ids, v_values, v_unique
    from public.combo_data where node_id = p_node_id and deleted_at is null;

    if p_id is not null then
        v_i := array_position(v_ids, p_id);
        v_j := array_position(v_ids, p_swap);
        if abs(v_i - v_j) is distinct from 1 then raise exception 'INVALID_INPUT'; end if;
        if v_unique then
            update public.combo_data set
                priority = case when combo_id = p_id then v_values[v_j] else v_values[v_i] end,
                updated_at = public.memo_tick(updated_at)
            where combo_id in (p_id, p_swap);
            return null;
        end if;
        v_ids[v_i] := p_swap;
        v_ids[v_j] := p_id;
    end if;

    update public.combo_data as t
    set priority = 1 - s.pos, updated_at = public.memo_tick(t.updated_at)
    from unnest(v_ids) with ordinality as s(id, pos)
    where t.combo_id = s.id and t.priority <> 1 - s.pos;
    return -cardinality(v_ids);
end;
$$;
revoke all on function public.memo_order_combo(bigint, bigint, bigint) from public, anon, authenticated, service_role;

create function public.memo_create_combo(p_node_id bigint, p_title text, p_combo_text text, p_damage integer, p_description text, p_guest boolean, p_expected_hash text)
returns bigint
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner bigint;
    v_id bigint;
begin
    select owner_id into v_owner from public.tree_nodes where node_id = p_node_id;
    perform public.memo_authorize(v_owner, p_guest, p_expected_hash);
    if not exists (select 1 from public.tree_nodes where node_id = p_node_id
        and owner_id = v_owner and deleted_at is null) then raise exception 'NOT_FOUND'; end if;
    insert into public.combo_data (node_id, title, combo_text, damage, description, priority)
    values (p_node_id, p_title, p_combo_text, p_damage, p_description, public.memo_order_combo(p_node_id, null, null))
    returning combo_id into v_id;
    return v_id;
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.memo_create_combo(bigint, text, text, integer, text, boolean, text) from public, anon, authenticated, service_role;

create function public.create_combo(p_node_id bigint, p_title text, p_combo_text text, p_damage integer, p_description text)
returns bigint
language sql security definer set search_path = ''
as $$
select public.memo_create_combo(p_node_id, p_title, p_combo_text, p_damage, p_description, false, null);
$$;
revoke all on function public.create_combo(bigint, text, text, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.create_combo(bigint, text, text, integer, text) to authenticated;

create function public.guest_create_combo(p_node_id bigint, p_title text, p_combo_text text, p_damage integer, p_description text, p_expected_hash text)
returns bigint
language sql security definer set search_path = ''
as $$
select public.memo_create_combo(p_node_id, p_title, p_combo_text, p_damage, p_description, true, p_expected_hash);
$$;
revoke all on function public.guest_create_combo(bigint, text, text, integer, text, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_create_combo(bigint, text, text, integer, text, text) to service_role;

create function public.memo_update_combo(p_combo_id bigint, p_title text, p_combo_text text, p_damage integer, p_description text, p_updated_at timestamptz, p_guest boolean, p_expected_hash text)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner bigint;
    v_row public.combo_data;
    v_time timestamptz;
begin
    select n.owner_id into v_owner from public.tree_nodes n
    join public.combo_data c on c.node_id = n.node_id where c.combo_id = p_combo_id;
    perform public.memo_authorize(v_owner, p_guest, p_expected_hash);
    select * into v_row from public.combo_data where combo_id = p_combo_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_row.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
    if not exists (select 1 from public.tree_nodes where node_id = v_row.node_id
        and owner_id = v_owner and deleted_at is null) then raise exception 'NOT_FOUND'; end if;
    perform public.memo_version(v_row.updated_at, p_updated_at);
    if (v_row.title, v_row.combo_text, v_row.damage, v_row.description)
        is not distinct from (p_title, p_combo_text, p_damage, p_description) then
        return v_row.updated_at;
    end if;

    v_time := public.memo_tick(v_row.updated_at);
    insert into public.combo_data_history
        (combo_id, node_id, title, combo_text, damage, description, priority, created_at, updated_at, deleted_at, archived_at)
    select v_row.*, v_time;
    update public.combo_data set
        title = p_title,
        combo_text = p_combo_text,
        damage = p_damage,
        description = p_description, updated_at = v_time
    where combo_id = p_combo_id;
    return v_time;
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.memo_update_combo(bigint, text, text, integer, text, timestamptz, boolean, text) from public, anon, authenticated, service_role;

create function public.update_combo(p_combo_id bigint, p_title text, p_combo_text text, p_damage integer, p_description text, p_updated_at timestamptz)
returns timestamptz
language sql security definer set search_path = ''
as $$
select public.memo_update_combo(p_combo_id, p_title, p_combo_text, p_damage, p_description, p_updated_at, false, null);
$$;
revoke all on function public.update_combo(bigint, text, text, integer, text, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.update_combo(bigint, text, text, integer, text, timestamptz) to authenticated;

create function public.guest_update_combo(p_combo_id bigint, p_title text, p_combo_text text, p_damage integer, p_description text, p_updated_at timestamptz, p_expected_hash text)
returns timestamptz
language sql security definer set search_path = ''
as $$
select public.memo_update_combo(p_combo_id, p_title, p_combo_text, p_damage, p_description, p_updated_at, true, p_expected_hash);
$$;
revoke all on function public.guest_update_combo(bigint, text, text, integer, text, timestamptz, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_update_combo(bigint, text, text, integer, text, timestamptz, text) to service_role;

create function public.memo_move_combo(p_combo_id bigint, p_node_id bigint, p_updated_at timestamptz, p_guest boolean, p_expected_hash text)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner bigint;
    v_row public.combo_data;
    v_time timestamptz;
begin
    select n.owner_id into v_owner from public.tree_nodes n
    join public.combo_data c on c.node_id = n.node_id where c.combo_id = p_combo_id;
    perform public.memo_authorize(v_owner, p_guest, p_expected_hash);
    select * into v_row from public.combo_data where combo_id = p_combo_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_row.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
    if not exists (select 1 from public.tree_nodes where node_id = v_row.node_id
        and owner_id = v_owner and deleted_at is null) then raise exception 'NOT_FOUND'; end if;
    perform public.memo_version(v_row.updated_at, p_updated_at);
    if not exists (select 1 from public.tree_nodes where node_id = p_node_id
        and owner_id = v_owner and deleted_at is null) then raise exception 'NOT_FOUND'; end if;
    if v_row.node_id = p_node_id then return v_row.updated_at; end if;

    v_time := public.memo_tick(v_row.updated_at);
    insert into public.combo_data_history
        (combo_id, node_id, title, combo_text, damage, description, priority, created_at, updated_at, deleted_at, archived_at)
    select v_row.*, v_time;
    update public.combo_data set
        node_id = p_node_id, priority = public.memo_order_combo(p_node_id, null, null), updated_at = v_time
    where combo_id = p_combo_id;
    return v_time;
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.memo_move_combo(bigint, bigint, timestamptz, boolean, text) from public, anon, authenticated, service_role;

create function public.move_combo(p_combo_id bigint, p_node_id bigint, p_updated_at timestamptz)
returns timestamptz
language sql security definer set search_path = ''
as $$
select public.memo_move_combo(p_combo_id, p_node_id, p_updated_at, false, null);
$$;
revoke all on function public.move_combo(bigint, bigint, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.move_combo(bigint, bigint, timestamptz) to authenticated;

create function public.guest_move_combo(p_combo_id bigint, p_node_id bigint, p_updated_at timestamptz, p_expected_hash text)
returns timestamptz
language sql security definer set search_path = ''
as $$
select public.memo_move_combo(p_combo_id, p_node_id, p_updated_at, true, p_expected_hash);
$$;
revoke all on function public.guest_move_combo(bigint, bigint, timestamptz, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_move_combo(bigint, bigint, timestamptz, text) to service_role;

create function public.memo_delete_combo(p_combo_id bigint, p_updated_at timestamptz, p_guest boolean, p_expected_hash text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner bigint;
    v_row public.combo_data;
    v_time timestamptz;
begin
    select n.owner_id into v_owner from public.tree_nodes n
    join public.combo_data c on c.node_id = n.node_id where c.combo_id = p_combo_id;
    perform public.memo_authorize(v_owner, p_guest, p_expected_hash);
    select * into v_row from public.combo_data where combo_id = p_combo_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_row.deleted_at is not null then return; end if;
    if not exists (select 1 from public.tree_nodes where node_id = v_row.node_id
        and owner_id = v_owner and deleted_at is null) then raise exception 'NOT_FOUND'; end if;
    perform public.memo_version(v_row.updated_at, p_updated_at);

    v_time := public.memo_tick(v_row.updated_at);
    insert into public.combo_data_history
        (combo_id, node_id, title, combo_text, damage, description, priority, created_at, updated_at, deleted_at, archived_at)
    select v_row.*, v_time;
    update public.combo_data set
        deleted_at = v_time, updated_at = v_time
    where combo_id = p_combo_id;
exception when check_violation or not_null_violation then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.memo_delete_combo(bigint, timestamptz, boolean, text) from public, anon, authenticated, service_role;

create function public.delete_combo(p_combo_id bigint, p_updated_at timestamptz)
returns void
language sql security definer set search_path = ''
as $$
select public.memo_delete_combo(p_combo_id, p_updated_at, false, null);
$$;
revoke all on function public.delete_combo(bigint, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.delete_combo(bigint, timestamptz) to authenticated;

create function public.guest_delete_combo(p_combo_id bigint, p_updated_at timestamptz, p_expected_hash text)
returns void
language sql security definer set search_path = ''
as $$
select public.memo_delete_combo(p_combo_id, p_updated_at, true, p_expected_hash);
$$;
revoke all on function public.guest_delete_combo(bigint, timestamptz, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_delete_combo(bigint, timestamptz, text) to service_role;

create function public.memo_reorder_combo(p_combo_id bigint, p_swap_combo_id bigint, p_updated_at timestamptz, p_guest boolean, p_expected_hash text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner bigint;
    v_row public.combo_data;
    v_time timestamptz;
begin
    select n.owner_id into v_owner from public.tree_nodes n
    join public.combo_data c on c.node_id = n.node_id where c.combo_id = p_combo_id;
    perform public.memo_authorize(v_owner, p_guest, p_expected_hash);
    select * into v_row from public.combo_data where combo_id = p_combo_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_row.deleted_at is not null then raise exception 'NOT_FOUND'; end if;
    if not exists (select 1 from public.tree_nodes where node_id = v_row.node_id
        and owner_id = v_owner and deleted_at is null) then raise exception 'NOT_FOUND'; end if;
    perform public.memo_version(v_row.updated_at, p_updated_at);
    perform public.memo_order_combo(v_row.node_id, p_combo_id, p_swap_combo_id);
end;
$$;
revoke all on function public.memo_reorder_combo(bigint, bigint, timestamptz, boolean, text) from public, anon, authenticated, service_role;

create function public.reorder_combo(p_combo_id bigint, p_swap_combo_id bigint, p_updated_at timestamptz)
returns void
language sql security definer set search_path = ''
as $$
select public.memo_reorder_combo(p_combo_id, p_swap_combo_id, p_updated_at, false, null);
$$;
revoke all on function public.reorder_combo(bigint, bigint, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.reorder_combo(bigint, bigint, timestamptz) to authenticated;

create function public.guest_reorder_combo(p_combo_id bigint, p_swap_combo_id bigint, p_updated_at timestamptz, p_expected_hash text)
returns void
language sql security definer set search_path = ''
as $$
select public.memo_reorder_combo(p_combo_id, p_swap_combo_id, p_updated_at, true, p_expected_hash);
$$;
revoke all on function public.guest_reorder_combo(bigint, bigint, timestamptz, text) from public, anon, authenticated, service_role;
grant execute on function public.guest_reorder_combo(bigint, bigint, timestamptz, text) to service_role;
