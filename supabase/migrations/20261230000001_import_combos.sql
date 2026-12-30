-- 先頭は選択済みノード。以降のparentは先行する要素の0始まりの位置。
-- 既存ノードの設定やコンボは一切更新しない。
create function public.import_combos(
    p_node_id bigint, p_game_id bigint, p_versions jsonb, p_targets jsonb
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
    v_owner bigint;
    v_ids bigint[] := '{}';
    v_depths integer[] := '{}';
    v_depth integer;
    v_target jsonb;
    v_item jsonb;
    v_parent bigint;
    v_index integer;
    v_node bigint;
    v_count integer;
    v_total integer := 0;
    v_damage integer;
begin
    select owner_id into v_owner from public.tree_nodes where node_id = p_node_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    perform public.memo_authorize(v_owner, false, null);
    if not exists (
        select 1 from public.tree_nodes where node_id = p_node_id
        and owner_id = v_owner and deleted_at is null
    ) then raise exception 'NOT_FOUND'; end if;
    if not exists (
        select 1 from public.user_accounts where uid = v_owner and game_id = p_game_id
    ) then raise exception 'GAME_MISMATCH'; end if;

    -- 追加・削除も含め、プレビュー時のページ全体の版をロック下で照合する。
    if jsonb_typeof(p_versions->'nodes') is distinct from 'object'
        or jsonb_typeof(p_versions->'combos') is distinct from 'object'
        or jsonb_typeof(p_targets) is distinct from 'array' then
        raise exception 'INVALID_INPUT';
    end if;
    if jsonb_array_length(p_targets) not between 1 and 100 then raise exception 'NODE_LIMIT'; end if;
    if (select count(*) <> (select count(*) from jsonb_object_keys(p_versions->'nodes'))
        or bool_or(n.updated_at is distinct from (p_versions->'nodes'->>n.node_id::text)::timestamptz)
        from public.tree_nodes n where n.owner_id = v_owner and n.deleted_at is null)
    or (select count(*) <> (select count(*) from jsonb_object_keys(p_versions->'combos'))
        or bool_or(c.updated_at is distinct from (p_versions->'combos'->>c.combo_id::text)::timestamptz)
        from public.combo_data c join public.tree_nodes n on n.node_id = c.node_id
        where n.owner_id = v_owner and n.deleted_at is null and c.deleted_at is null)
    then raise exception 'CONFLICT'; end if;

    for v_target in select value from jsonb_array_elements(p_targets) loop
        if jsonb_typeof(v_target->'combos') is distinct from 'array'
            or jsonb_typeof(v_target->'title') is distinct from 'string'
            or jsonb_typeof(v_target->'base') is distinct from 'string'
            or jsonb_typeof(v_target->'inherit') is distinct from 'boolean'
            or jsonb_typeof(v_target->'parent') is distinct from 'number'
        then raise exception 'INVALID_INPUT'; end if;
        v_total := v_total + jsonb_array_length(v_target->'combos');
        if v_total > 500 then raise exception 'COMBO_LIMIT'; end if;

        if cardinality(v_ids) = 0 then
            v_node := p_node_id;
            v_depth := 1;
            if (v_target->>'existing')::bigint is distinct from p_node_id
                or v_target->>'parent' <> '-1' then raise exception 'INVALID_INPUT'; end if;
        else
            v_index := (v_target->>'parent')::integer + 1;
            v_parent := v_ids[v_index];
            if v_parent is null then raise exception 'INVALID_INPUT'; end if;
            v_depth := v_depths[v_index] + 1;
            if v_depth > 10 then raise exception 'DEPTH_LIMIT'; end if;

            select count(*), min(node_id) into v_count, v_node
            from public.tree_nodes where parent_id = v_parent and owner_id = v_owner
                and title = v_target->>'title' and deleted_at is null;
            if v_count > 1 or v_node is distinct from (v_target->>'existing')::bigint
                then raise exception 'CONFLICT'; end if;
            if v_node is null then
                insert into public.tree_nodes
                    (owner_id, parent_id, title, common_combo_text, inherit_command, priority)
                values (v_owner, v_parent, v_target->>'title', nullif(v_target->>'base',''),
                    (v_target->>'inherit')::boolean, public.memo_order_tree_node(v_parent, null, null))
                returning node_id into v_node;
            end if;
        end if;
        v_ids := array_append(v_ids, v_node);
        v_depths := array_append(v_depths, v_depth);

        for v_item in select value from jsonb_array_elements(v_target->'combos') loop
            if jsonb_typeof(v_item->'title') is distinct from 'string'
                or jsonb_typeof(v_item->'command') is distinct from 'string'
                or jsonb_typeof(v_item->'damage') not in ('number','null')
                or jsonb_typeof(v_item->'description') not in ('string','null')
            then raise exception 'INVALID_INPUT'; end if;
            v_damage := (v_item->>'damage')::integer;
            if exists (
                select 1 from public.combo_data where node_id = v_node and deleted_at is null
                    and title = v_item->>'title' and combo_text = v_item->>'command'
                    and damage is not distinct from v_damage
                    and nullif(description,'') is not distinct from nullif(v_item->>'description','')
            ) then continue; end if;

            insert into public.combo_data (node_id, title, combo_text, damage, description, priority)
            values (v_node, v_item->>'title', v_item->>'command', v_damage,
                nullif(v_item->>'description',''), public.memo_order_combo(v_node, null, null));
        end loop;
    end loop;
exception when check_violation or not_null_violation or invalid_text_representation
    or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then
    raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.import_combos(bigint, bigint, jsonb, jsonb)
    from public, anon, authenticated, service_role;
grant execute on function public.import_combos(bigint, bigint, jsonb, jsonb) to authenticated;
