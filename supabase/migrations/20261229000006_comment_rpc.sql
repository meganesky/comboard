create function public.get_comments(p_combo_id bigint)
returns table(comment_id bigint, content text, created_at timestamptz, author_name text, can_delete boolean)
language sql stable security definer set search_path = ''
as $$
    select d.comment_id, d.content, d.created_at,
        case when author.deleted_at is not null then '退会済みユーザー'
             else coalesce(author.user_name, 'NoName' || author.uid::text) end,
        coalesce(actor.uid in (owner.uid, author.uid), false)
    from public.combo_data c
    join public.tree_nodes n on n.node_id = c.node_id
    join public.user_accounts owner on owner.uid = n.owner_id
    join lateral (
        select x.comment_id, x.content, x.created_at, x.author_id
        from public.comment_data x
        where x.combo_id = c.combo_id and x.deleted_at is null
          and x.created_at > now() - owner.comment_retention_days * interval '24 hours'
        order by x.created_at desc, x.comment_id desc
        limit owner.comment_display_limit
    ) d on true
    join public.user_accounts author on author.uid = d.author_id
    left join public.user_accounts actor on actor.uid = public.get_my_uid() and actor.deleted_at is null
    where c.combo_id = p_combo_id and c.deleted_at is null
      and n.deleted_at is null and owner.deleted_at is null
    order by d.created_at desc, d.comment_id desc;
$$;
revoke all on function public.get_comments(bigint) from public, anon, authenticated, service_role;
grant execute on function public.get_comments(bigint) to anon, authenticated;

-- 通常の編集権限とは独立。既存の移動・削除RPCと同じ順でロック後に再取得する。
create function public.memo_comment_owner(p_combo_id bigint, p_actor bigint)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v_owner bigint;
begin
    select n.owner_id into v_owner from public.combo_data c
    join public.tree_nodes n on n.node_id = c.node_id where c.combo_id = p_combo_id;
    perform public.memo_lock(v_owner, p_actor);
    if not public.memo_active(p_actor) then raise exception 'ACCOUNT_INACTIVE'; end if;
    if not public.memo_active(v_owner) or not exists (
        select 1 from public.combo_data c join public.tree_nodes n on n.node_id = c.node_id
        where c.combo_id = p_combo_id and n.owner_id = v_owner
          and c.deleted_at is null and n.deleted_at is null
    ) then raise exception 'NOT_FOUND'; end if;
    return v_owner;
end;
$$;
revoke all on function public.memo_comment_owner(bigint,bigint) from public, anon, authenticated, service_role;

-- 全体→ページ→本人→本人とコンボの順で取得。上限超過の例外で全加算を取り消す。
create function public.memo_comment_limit(p_actor bigint, p_owner bigint, p_combo bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare
    v_rule record;
    v_now timestamptz;
begin
    for v_rule in
        select * from (values
            (1, 'comment_global', 'all', 300),
            (2, 'comment_page', p_owner::text, 60),
            (3, 'comment_author', p_actor::text, 10),
            (4, 'comment_combo', p_actor::text || ':' || p_combo::text, 3)
        ) as rules(position, scope, target_key, max_count) order by position
    loop
        v_now := clock_timestamp();
        insert into public.rate_limits as r (scope, target_key, attempt_count, window_start)
        values (v_rule.scope, v_rule.target_key, 1, v_now)
        on conflict (scope, target_key) do update set
            attempt_count = case when r.window_start <= v_now - interval '60 seconds'
                then 1 else r.attempt_count + 1 end,
            window_start = case when r.window_start <= v_now - interval '60 seconds'
                then v_now else r.window_start end
        where r.attempt_count < v_rule.max_count or r.window_start <= v_now - interval '60 seconds';
        if not found then raise exception 'RATE_LIMITED'; end if;
    end loop;
end;
$$;
revoke all on function public.memo_comment_limit(bigint,bigint,bigint) from public, anon, authenticated, service_role;

create function public.create_comment(p_combo_id bigint, p_content text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
    v_actor bigint := public.memo_actor();
    v_owner bigint;
    v_id bigint;
    v_body text := btrim(p_content, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
begin
    if v_body is null or char_length(v_body) not between 1 and 500 then
        raise exception 'INVALID_INPUT';
    end if;
    v_owner := public.memo_comment_owner(p_combo_id, v_actor);
    perform public.memo_comment_limit(v_actor, v_owner, p_combo_id);
    insert into public.comment_data (combo_id, author_id, content, created_at)
    values (p_combo_id, v_actor, v_body, clock_timestamp()) returning comment_id into v_id;
    return v_id;
end;
$$;
revoke all on function public.create_comment(bigint,text) from public, anon, authenticated, service_role;
grant execute on function public.create_comment(bigint,text) to authenticated;

create function public.delete_comment(p_comment_id bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare
    v_actor bigint := public.memo_actor();
    v_owner bigint;
    v_combo bigint;
    v_comment public.comment_data%rowtype;
begin
    select combo_id into v_combo from public.comment_data where comment_id = p_comment_id;
    v_owner := public.memo_comment_owner(v_combo, v_actor);
    select * into v_comment from public.comment_data
    where comment_id = p_comment_id and combo_id = v_combo for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_actor not in (v_owner, v_comment.author_id) then raise exception 'FORBIDDEN'; end if;
    if v_comment.deleted_at is null then
        update public.comment_data set deleted_at = clock_timestamp() where comment_id = p_comment_id;
    end if;
end;
$$;
revoke all on function public.delete_comment(bigint) from public, anon, authenticated, service_role;
grant execute on function public.delete_comment(bigint) to authenticated;
