-- 既存のSF6環境を補完。初期化時はseed.sqlで同じ2件を登録する。
do $$
declare
    v_game bigint;
begin
    select game_id into strict v_game from public.game_master
    where game_name = 'ストリートファイター6';

    insert into public.game_dict_master (game_id, source_word, dest_word, dest_image)
    values (v_game, 'ppp', 'PPP', '/images/commands/sf6/ppp.png'),
           (v_game, 'kkk', 'KKK', '/images/commands/sf6/kkk.png')
    on conflict (game_id, source_word) do nothing;

    insert into public.default_button_master (dict_id, operation_type, priority)
    select dict_id, 3, case source_word when 'ppp' then -28 else -29 end
    from public.game_dict_master
    where game_id = v_game and source_word in ('ppp', 'kkk')
    on conflict (dict_id) do nothing;
exception
    when no_data_found then return;
    when too_many_rows then raise exception 'AMBIGUOUS_GAME';
end;
$$;
