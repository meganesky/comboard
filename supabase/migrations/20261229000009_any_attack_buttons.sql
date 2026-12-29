-- 既存のSF6環境を補完。初期化時はseed.sqlで同じ2件を登録する。
do $$
declare
    v_game bigint;
begin
    select game_id into strict v_game from public.game_master
    where game_name = 'ストリートファイター6';

    insert into public.game_dict_master (game_id, source_word, dest_word, dest_image)
    values (v_game, 'p', 'P', '/images/commands/sf6/p.png'),
           (v_game, 'k', 'K', '/images/commands/sf6/k.png')
    on conflict (game_id, source_word) do nothing;

    insert into public.default_button_master (dict_id, operation_type, priority)
    select dict_id, 1, case source_word when 'p' then -26 else -27 end
    from public.game_dict_master
    where game_id = v_game and source_word in ('p', 'k')
    on conflict (dict_id) do nothing;
exception
    when no_data_found then return;
    when too_many_rows then raise exception 'AMBIGUOUS_GAME';
end;
$$;
