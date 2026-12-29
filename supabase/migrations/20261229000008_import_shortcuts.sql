-- プレビューで確定した変更だけを受け取る。追加はIDなし、上書きはIDと更新日時が必須。
create function public.import_shortcuts(p_game_id bigint, p_items jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
    v_uid bigint := public.memo_actor();
    v_item jsonb;
    v_count bigint;
    v_id bigint;
begin
    perform public.memo_lock(v_uid, null);
    if not public.memo_active(v_uid) then raise exception 'ACCOUNT_INACTIVE'; end if;
    if not exists (
        select 1 from public.user_accounts where uid = v_uid and game_id = p_game_id
    ) then raise exception 'INVALID_INPUT'; end if;

    if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'INVALID_INPUT'; end if;
    if jsonb_array_length(p_items) not between 1 and 1000 then raise exception 'INVALID_INPUT'; end if;
    if exists (
        select 1 from jsonb_array_elements(p_items) as t(item)
        group by item->>'group_name', item->>'title' having count(*) > 1
    ) then raise exception 'INVALID_INPUT'; end if;

    for v_item in select value from jsonb_array_elements(p_items) loop
        if jsonb_typeof(v_item->'title') is distinct from 'string'
            or jsonb_typeof(v_item->'group_name') is distinct from 'string'
            or jsonb_typeof(v_item->'word') is distinct from 'string' then
            raise exception 'INVALID_INPUT';
        end if;

        -- 所有者ロック取得後に再照合。確認後の追加・削除・同名化は全体を取り消す。
        select count(*), min(shortcut_id) into v_count, v_id
        from public.ui_shortcuts
        where owner_id = v_uid and deleted_at is null
            and group_name = v_item->>'group_name' and title = v_item->>'title';

        if v_item ? 'shortcut_id' or v_item ? 'updated_at' then
            if v_count <> 1 or v_id::text is distinct from v_item->>'shortcut_id'
                or jsonb_typeof(v_item->'updated_at') is distinct from 'string' then
                raise exception 'CONFLICT';
            end if;
            perform public.update_shortcut(v_id, v_item->>'title', v_item->>'word',
                v_item->>'group_name', (v_item->>'updated_at')::timestamptz);
        else
            if v_count <> 0 then raise exception 'CONFLICT'; end if;
            perform public.create_shortcut(v_item->>'title', v_item->>'word', v_item->>'group_name');
        end if;
    end loop;
end;
$$;

revoke all on function public.import_shortcuts(bigint, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.import_shortcuts(bigint, jsonb) to authenticated;
