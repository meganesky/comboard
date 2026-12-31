-- NULL は確認用。確定時には確認時点の対象と版を所有者ロック下で再照合する。
create function public.delete_subtree(
    p_node_id bigint, p_updated_at timestamptz, p_snapshot text default null
) returns table (child_count bigint, combo_count bigint, comment_count bigint, snapshot text)
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner bigint := public.memo_actor();
    v_root public.tree_nodes;
    v_nodes bigint[];
    v_combos bigint[];
    v_comments bigint[];
    v_node_versions text;
    v_combo_versions text;
    v_time timestamptz;
begin
    perform public.memo_lock(v_owner, null);
    if not public.memo_active(v_owner) then raise exception 'ACCOUNT_INACTIVE'; end if;
    select * into v_root from public.tree_nodes where node_id = p_node_id;
    if not found or v_root.owner_id <> v_owner then raise exception 'FORBIDDEN'; end if;
    if v_root.parent_id is null then raise exception 'ROOT_PROTECTED'; end if;
    if v_root.deleted_at is not null then
        if p_snapshot is not null then return; end if;
        raise exception 'NOT_FOUND';
    end if;
    perform public.memo_version(v_root.updated_at, p_updated_at);

    with recursive branch as (
        select v_root.node_id as node_id, v_root.updated_at as updated_at
        union all
        select n.node_id, n.updated_at from public.tree_nodes n
        join branch b on n.parent_id = b.node_id
        where n.owner_id = v_owner and n.deleted_at is null
    )
    select array_agg(node_id order by node_id),
           string_agg(extract(epoch from updated_at)::text, ',' order by node_id), max(updated_at)
    into v_nodes, v_node_versions, v_time from branch;

    select array_agg(combo_id order by combo_id),
           string_agg(extract(epoch from updated_at)::text, ',' order by combo_id),
           greatest(v_time, max(updated_at))
    into v_combos, v_combo_versions, v_time from public.combo_data
    where node_id = any(v_nodes) and deleted_at is null;

    -- コメントには編集機能がないので、未削除IDの集合で判定できる。
    select array_agg(comment_id order by comment_id) into v_comments
    from public.comment_data where combo_id = any(v_combos) and deleted_at is null;

    child_count := cardinality(v_nodes) - 1;
    combo_count := coalesce(cardinality(v_combos), 0);
    comment_count := coalesce(cardinality(v_comments), 0);
    snapshot := encode(sha256(convert_to(jsonb_build_array(
        v_nodes, v_node_versions, v_combos, v_combo_versions, v_comments
    )::text, 'UTF8')), 'hex');
    if p_snapshot is null then
        return next;
        return;
    end if;
    if snapshot <> p_snapshot then raise exception 'CONFLICT'; end if;

    v_time := public.memo_tick(v_time);
    insert into public.tree_nodes_history
        (node_id, owner_id, parent_id, title, inherit_command, common_combo_text, priority,
         created_at, updated_at, deleted_at, archived_at)
    select n.*, v_time from public.tree_nodes n where node_id = any(v_nodes);
    insert into public.combo_data_history
        (combo_id, node_id, title, combo_text, damage, description, priority,
         created_at, updated_at, deleted_at, archived_at)
    select c.*, v_time from public.combo_data c where combo_id = any(v_combos);

    update public.comment_data set deleted_at = v_time where comment_id = any(v_comments);
    update public.combo_data set updated_at = v_time, deleted_at = v_time where combo_id = any(v_combos);
    update public.tree_nodes set updated_at = v_time, deleted_at = v_time where node_id = any(v_nodes);
    return next;
end;
$$;
revoke all on function public.delete_subtree(bigint, timestamptz, text)
    from public, anon, authenticated, service_role;
grant execute on function public.delete_subtree(bigint, timestamptz, text) to authenticated;
