-- game_name は非一意。初期化同士の競合を防ぎ、同名複数なら選択しない。
do $$
declare
    r record;
    v_game bigint;
    v_name constant text := 'ストリートファイター6';
begin
    lock table public.game_master in share row exclusive mode;
    begin
        select game_id into strict v_game from public.game_master where game_name = v_name;
    exception
        when too_many_rows then raise exception 'AMBIGUOUS_GAME';
        when no_data_found then insert into public.game_master (game_name) values (v_name) returning game_id into v_game;
    end;

    insert into public.default_shortcut_group_master (game_id, group_name, priority) values
        (v_game, '通常技', 90), (v_game, '特殊技', 80),
        (v_game, '必殺技', 70), (v_game, 'スーパーアーツ', 60)
    on conflict (game_id, group_name) do nothing;

    -- 方向0、攻撃1、特殊2、その他3。方向はテンキー配置順。
    for r in select * from (values
        ('7','↖',0,0), ('8','↑',0,-1), ('9','↗',0,-2),
        ('4','←',0,-3), ('5','N',0,-4), ('6','→',0,-5),
        ('1','↙',0,-6), ('2','↓',0,-7), ('3','↘',0,-8),
        ('lp','弱P',1,-9), ('mp','中P',1,-10), ('hp','強P',1,-11),
        ('lk','弱K',1,-12), ('mk','中K',1,-13), ('hk','強K',1,-14),
        ('hadou','↓↘→',2,-15), ('tatsumaki','↓↙←',2,-16),
        ('syoryu','→↓↘',2,-17), ('gyakusyoryu','←↓↙',2,-18),
        ('yoga','←↙↓↘→',2,-19), ('gyakuyoga','→↘↓↙←',2,-20),
        ('pp','PP',3,-21), ('kk','KK',3,-22),
        ('360','一回転',2,-23), ('charge28','下溜め上',2,-24),
        ('charge46','後ろ溜め前',2,-25),
        ('p','P',1,-26), ('k','K',1,-27),
        ('ppp','PPP',3,-28), ('kkk','KKK',3,-29)
    ) as entries(src, dest, category, rank_value) loop
        insert into public.game_dict_master (game_id, source_word, dest_word, dest_image)
        values (v_game, r.src, r.dest, '/images/commands/sf6/' || r.src || '.png')
        on conflict (game_id, source_word) do nothing;

        insert into public.default_button_master (dict_id, operation_type, priority)
        select dict_id, r.category, r.rank_value from public.game_dict_master
        where game_id = v_game and source_word = r.src
        on conflict (dict_id) do nothing;
    end loop;
end;
$$;
