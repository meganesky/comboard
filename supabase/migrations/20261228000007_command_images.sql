-- 旧シード適用済みの環境だけを補完する。新規DBには seed.sql から投入する。
do $$
declare
    v_game bigint;
begin
    select game_id into strict v_game from public.game_master
    where game_name = 'ストリートファイター6';

    update public.game_dict_master
    set dest_image = '/images/commands/sf6/' || source_word || '.png'
    where game_id = v_game and dest_image is null
      and source_word in (
          '1','2','3','4','5','6','7','8','9',
          'lp','mp','hp','lk','mk','hk','pp','kk',
          'hadou','tatsumaki','syoryu','gyakusyoryu','yoga','gyakuyoga'
      );
exception
    when no_data_found then return;
    when too_many_rows then raise exception 'AMBIGUOUS_GAME';
end;
$$;
