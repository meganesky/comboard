\set ON_ERROR_STOP on
begin;
set local plpgsql.check_asserts = on;
-- 失敗すべき文と期待するエラーを照合。テスト専用。
create function pg_temp.reject(stmt text, expected text) returns void language plpgsql as $$
begin
    begin
        execute stmt;
    exception when others then
        if sqlstate = expected or sqlerrm = expected then return; end if;
        raise;
    end;
    raise exception 'Expected %', expected;
end;
$$;

do $$
declare
    r record;
    role_name text;
begin
    assert (select count(*) = 16 and bool_and(relrowsecurity) from pg_class
        where relnamespace = 'public'::regnamespace and relkind = 'r');
    foreach role_name in array array['anon','authenticated'] loop
        for r in select oid, relkind from pg_class where relnamespace = 'public'::regnamespace loop
            if r.relkind = 'r' then
                assert not has_table_privilege(role_name,r.oid,'INSERT,UPDATE,DELETE,TRUNCATE');
            elsif r.relkind = 'S' then
                assert not has_sequence_privilege(role_name,r.oid,'USAGE,SELECT,UPDATE');
            end if;
        end loop;
    end loop;
    for r in select * from pg_proc where pronamespace = 'public'::regnamespace loop
        assert r.proowner = 'postgres'::regrole;
        assert coalesce('search_path=""' = any(r.proconfig),false);
        assert has_function_privilege('anon',r.oid,'EXECUTE') = (r.proname in ('is_active_user','get_comments'));
        assert has_function_privilege('service_role',r.oid,'EXECUTE') =
            (r.proname ~ '^guest_' or r.proname in ('set_common_password','consume_rate_limit'));
        assert has_function_privilege('authenticated',r.oid,'EXECUTE') =
            (r.proname !~ '^(guest_|memo_|consume_rate_limit|set_common_password)');
    end loop;
end;
$$;
select defaclobjtype, defaclacl from pg_default_acl where defaclnamespace = 'public'::regnamespace;
-- 自分のトランザクションだけ空の状態で検証。末尾のrollbackで復元。
delete from public.rate_limits;
do $$
declare
    ip constant text := repeat('a',64);
    other_ip constant text := repeat('b',64);
    job_sql text;
begin
    assert not has_table_privilege('authenticated','public.rate_limits','SELECT');
    assert not has_table_privilege('anon','public.rate_limits','SELECT');
    for i in 1..15 loop
        assert public.consume_rate_limit('guest',1,ip) = 0;
    end loop;
    assert public.consume_rate_limit('guest',1,ip) between 1 and 60;
    assert (select count(*)=4 and bool_and(attempt_count=15) from public.rate_limits);
    assert public.consume_rate_limit('guest',1,other_ip)=0;
    assert public.consume_rate_limit('guest',2,ip)=0;
    update public.rate_limits set attempt_count=30 where scope='guest_ip';
    assert public.consume_rate_limit('guest',3,ip)>0;
    update public.rate_limits set attempt_count=60 where scope='guest_page';
    assert public.consume_rate_limit('guest',1,repeat('c',64))>0;
    update public.rate_limits set attempt_count=300 where scope='guest_global';
    assert public.consume_rate_limit('guest',3,repeat('c',64))>0;
    assert (select count(*)=8 from public.rate_limits);
    for i in 1..5 loop
        assert public.consume_rate_limit('settings',1,'')=0;
    end loop;
    assert public.consume_rate_limit('settings',1,'')>0;
    update public.rate_limits set attempt_count=60 where scope='setting_global';
    assert public.consume_rate_limit('settings',2,'')>0;
    update public.rate_limits set window_start=now()-interval '1 minute';
    assert public.consume_rate_limit('guest',1,ip)=0;
    assert (select count(*)=4 from public.rate_limits where attempt_count=1 and window_start>=now());
    update public.rate_limits set window_start=now()-interval '25 hours' where scope='password_setting';
    select command into strict job_sql from cron.job where jobname='comboard-rate-limit-cleanup' and active;
    execute job_sql;
    assert (select count(*)=9 from public.rate_limits);
end;
$$;


select game_id as game from public.game_master where game_name='ストリートファイター6' \gset
do $$
begin
    assert (select count(*)=30 from public.game_dict_master
        where dest_image='/images/commands/sf6/' || source_word || '.png');
end;
$$;
update public.game_dict_master set dest_word='変更済', dest_image='/custom.png' where source_word='lp' and game_id=:game;
\ir ../seed.sql
do $$
begin
    assert (select count(*)=30 from public.default_button_master);
    assert (select count(*)=30 from public.game_dict_master);
    assert exists(select 1 from public.game_dict_master where source_word='lp' and dest_word='変更済' and dest_image='/custom.png');
end;
$$;
insert into public.game_master(game_name) values ('test') returning game_id as second \gset
insert into public.game_dict_master(game_id,source_word,dest_word) values (:second,'lp','test');
select pg_temp.reject(format('insert into public.game_dict_master(game_id,source_word,dest_word) values (%s,''lp'',''x'')',:game),'23505');
select pg_temp.reject(format('delete from public.game_master where game_id=%s',:game),'23503');

-- 認証側に存在しない一時UUIDで資格情報FKを失敗させ、直前のアカウント作成も取り消す。
select count(*) as before_count from public.user_accounts \gset
select gen_random_uuid() as missing \gset
set local request.jwt.claim.sub = :'missing';
select pg_temp.reject(format('select public.register_account(%s, left(gen_random_uuid()::text,24))',:game),'23503');
select 1/(count(*)=:before_count)::int from public.user_accounts;

insert into auth.users(id) values (gen_random_uuid()) returning id as a \gset
insert into auth.users(id) values (gen_random_uuid()) returning id as b \gset
-- 移行前の未設定ユーザーと新規ユーザーで同名・変更・退会後の予約を検証。
insert into auth.users(id) values (gen_random_uuid()) returning id as legacy \gset
insert into public.user_accounts(game_id) values (:game) returning uid as old_uid \gset
insert into public.user_credentials(uid,uuid) values (:old_uid, :'legacy');
select left(gen_random_uuid()::text, 20) as suffix \gset
set local role authenticated;
set local request.jwt.claim.sub = :'legacy';
select public.register_account(:game,'　Ab' || :'suffix' || ' ');
select public.register_account(:game,'changed');
select 1/(user_name='Ab' || :'suffix')::int from public.user_accounts where uid=:old_uid;
select public.delete_account();
set local request.jwt.claim.sub = :'b';
select pg_temp.reject(format('select public.register_account(%s,%L)',:game,'  Ab' || :'suffix'),'23505');
select pg_temp.reject(format('select public.register_account(%s,%L)',:game,'　 '),'INVALID_NAME');
select pg_temp.reject(format('select public.register_account(%s,%L)',:game,repeat('あ',31)),'INVALID_NAME');
reset role;
set local role anon;
select count(*) from public.game_dict_master;
select 1/(count(*)=4 and array_agg(group_name order by priority desc) = array['通常技','特殊技','必殺技','スーパーアーツ'])::int
from public.default_shortcut_group_master where game_id=:game;
reset role;
set local role authenticated;
set local request.jwt.claim.sub = :'b';
select public.register_account(:game,'ab' || :'suffix') as editor \gset
select node_id as other from public.tree_nodes where owner_id=:editor \gset
set local request.jwt.claim.sub = :'a';
select public.register_account(:game,'Ａｂ' || :'suffix') as owner \gset
select 1/(count(*)=1)::int from public.user_accounts where uid=:owner and page_title='ComBoard';
select node_id as root from public.tree_nodes where owner_id=:owner \gset
select updated_at as rt from public.tree_nodes where node_id=:root \gset
-- 一括登録の途中で失敗した場合は、追加済みの行も取り消す。
savepoint combo_import;
select jsonb_build_object('nodes',jsonb_build_object(:root::text,:'rt'),'combos','{}'::jsonb) as snapshot,
       jsonb_build_object('parent',-1,'existing',:root,'title','root','base','','inherit',false,
         'combos','[{"title":"one","command":"[p]"},{"title":"one","command":"[p]"}]'::jsonb) as first_node,
       '{"parent":0,"title":"sub","inherit":false,"base":"[9]","combos":[{"title":"two","command":"[k]"}]}'::jsonb as second_node
\gset
select pg_temp.reject(format('select public.import_combos(%s,%s,%L,%L)',:root,:game,:'snapshot',
    jsonb_build_array(:'first_node'::jsonb, jsonb_set(:'second_node'::jsonb,'{combos,0,title}','""'))),'INVALID_INPUT');
select 1/(count(*)=0)::int from public.combo_data where node_id=:root;
select 1/(count(*)=0)::int from public.tree_nodes where parent_id=:root;
select pg_temp.reject(format('select public.import_combos(%s,-1,%L,%L)',:root,:'snapshot',
    jsonb_build_array(:'first_node'::jsonb)),'GAME_MISMATCH');
select pg_temp.reject(format('select public.import_combos(%s,%s,%L,%L)',:root,:game,:'snapshot',
    jsonb_build_array(:'first_node'::jsonb,jsonb_set(:'second_node'::jsonb,'{parent}','1'))),'INVALID_INPUT');
set local request.jwt.claim.sub = :'b';
select pg_temp.reject(format('select public.import_combos(%s,%s,%L,%L)',:root,:game,:'snapshot',
    jsonb_build_array(:'first_node'::jsonb)),'FORBIDDEN');
set local request.jwt.claim.sub = :'a';
select public.import_combos(:root,:game,:'snapshot',
    jsonb_build_array(:'first_node'::jsonb,:'second_node'::jsonb));
select 1/(count(*)=1)::int from public.combo_data where node_id=:root and title='one';
select 1/(count(*)=1)::int from public.tree_nodes n join public.combo_data c using(node_id)
where n.parent_id=:root and n.common_combo_text='[9]' and not n.inherit_command and c.title='two';
select pg_temp.reject(format('select public.import_combos(%s,%s,%L,%L)',:root,:game,:'snapshot',
    jsonb_build_array(:'first_node'::jsonb)),'CONFLICT');
rollback to combo_import;
select pg_temp.reject(format('select public.delete_tree_node(%s,%L)',:root,:'rt'),'ROOT_PROTECTED');
select pg_temp.reject(format('select public.move_tree_node(%s,%s,%L)',:root,:other,:'rt'),'ROOT_PROTECTED');
select pg_temp.reject(format('select public.update_tree_node(%s,''x'',null,true,%L)',:root,:'rt'),'ROOT_PROTECTED');
select pg_temp.reject(format('select public.create_tree_node(%s,'' 　'')',:root),'INVALID_INPUT');
select public.create_tree_node(:root,'A') as n \gset
select public.create_tree_node(:root,'B') as m \gset
select public.create_tree_node(:root,'C') as l \gset
select public.create_tree_node(:n,'child') as child \gset
select updated_at as nt from public.tree_nodes where node_id=:n \gset
select pg_temp.reject(format('select public.move_tree_node(%s,%s,%L)',:n,:child,:'nt'),'CYCLE');
select pg_temp.reject(format('select public.move_tree_node(%s,%s,%L)',:n,:n,:'nt'),'CYCLE');
select pg_temp.reject(format('select public.move_tree_node(%s,%s,%L)',:n,:other,:'nt'),'NOT_FOUND');
select pg_temp.reject(format('select public.delete_tree_node(%s,%L)',:n,:'nt'),'NODE_NOT_EMPTY');
select pg_temp.reject(format('select public.reorder_tree_node(%s,%s,%L)',:n,:l,:'nt'),'INVALID_INPUT');
select public.reorder_tree_node(:n,:m,:'nt');
select pg_temp.reject(format('select public.delete_tree_node(%s,%L)',:n,:'nt'),'CONFLICT');
reset role;
select pg_temp.reject(format('insert into public.tree_nodes(owner_id,title,priority) values (%s,''x'',0)',:owner),'23505');
select pg_temp.reject(format('insert into public.tree_nodes(owner_id,parent_id,title,priority) values (%s,%s,''x'',0)',:owner,:other),'23503');
insert into public.ui_dict(owner_id,source_word,dest_word) values (:owner,'x','y');
select pg_temp.reject(format('insert into public.ui_dict(owner_id,source_word,dest_word) values (%s,''x'',''y'')',:owner),'23505');
update public.ui_dict set deleted_at=now() where owner_id=:owner;
insert into public.ui_dict(owner_id,source_word,dest_word) values (:owner,'x','y');
set local role anon;
select 1/(count(*)=1)::int from public.ui_dict where owner_id=:owner;
reset role;
select pg_temp.reject(format('update public.ui_dict set width=0 where owner_id=%s',:owner),'23514');
select pg_temp.reject(format('update public.ui_dict set height=-1 where owner_id=%s',:owner),'23514');
update public.tree_nodes set priority=0 where parent_id=:root;
select updated_at as nt from public.tree_nodes where node_id=:n \gset
select public.reorder_tree_node(:n,:m,:'nt');
select 1/(priority=-1)::int from public.tree_nodes where node_id=:n;
update public.tree_nodes set priority=-2147483648 where node_id=:l;
select public.create_tree_node(:root,'D') as last_id \gset
select 1/(priority=-3)::int from public.tree_nodes where node_id=:last_id;
select 1/(count(*)=0)::int from public.tree_nodes_history where node_id=:n;
set local role anon;
select count(*) from public.game_dict_master;
reset role;
set local role authenticated;
select updated_at as nt from public.tree_nodes where node_id=:n \gset
select public.update_tree_node(:n,'edited','[mp]',false,:'nt') as edit_time \gset
select public.update_tree_node(:n,'edited','[mp]',false,:'edit_time');
select public.move_tree_node(:n,:m,:'edit_time');
select public.create_combo(:child,'combo','',null,null) as c \gset
-- 同時刻の21件から最新20件を選び、削除後に21番目が繰り上がる。
reset role;
savepoint comment_cases;
insert into public.comment_data(combo_id,author_id,content,created_at)
select :c,:editor,i::text,now()-interval '1 hour' from generate_series(1,21) i;
select comment_id as tenth from public.comment_data where combo_id=:c and content='10' \gset
set local request.jwt.claim.sub = :'missing';
set local role anon;
select pg_temp.reject('select * from public.comment_data','42501');
select 1/(count(*)=20 and bool_and(not can_delete) and min(content::int)=2)::int from public.get_comments(:c);
reset role;
set local role authenticated;
set local request.jwt.claim.sub = :'a';
select public.delete_comment(:tenth);
select public.delete_comment(:tenth);
select 1/(count(*)=20 and bool_and(can_delete) and bool_or(content='1') and bool_and(content<>'10'))::int
from public.get_comments(:c);
reset role;
select 1/(count(*)=21)::int from public.comment_data where combo_id=:c;
update public.user_accounts set comment_display_limit=1,comment_retention_days=2 where uid=:owner;
select 1/(count(*)=1 and min(content)='21')::int from public.get_comments(:c);
update public.comment_data set created_at=now()-interval '48 hours' where combo_id=:c and content in ('21','10');
select 1/(count(*)=1 and min(content)='20')::int from public.get_comments(:c);
select pg_temp.reject(format('update public.user_accounts set comment_display_limit=101 where uid=%s',:owner),'23514');
select pg_temp.reject(format('update public.user_accounts set comment_retention_days=0 where uid=%s',:owner),'23514');
update public.tree_nodes set deleted_at=now() where node_id=:child;
select 1/(count(*)=0)::int from public.get_comments(:c);
select pg_temp.reject(format('select public.create_comment(%s,''bad'')',:c),'NOT_FOUND');
-- 検証用にスケジュール済みSQLを同一トランザクションで2回実行する。
do $$
declare cleanup text;
begin
    select command into strict cleanup from cron.job
    where jobname='comboard-comment-cleanup' and active and schedule='0 19 * * *';
    execute cleanup;
    execute cleanup;
end;
$$;
select 1/(count(*)=19 and bool_and(content not in ('21','10')))::int from public.comment_data where combo_id=:c;
-- 各上限で拒否した際、別の枠の加算もロールバックする。
update public.tree_nodes set deleted_at=null where node_id=:child;
insert into public.rate_limits(scope,target_key,attempt_count,window_start) values
    ('comment_global','all',300,clock_timestamp()),
    ('comment_page',:owner::text,60,clock_timestamp()),
    ('comment_author',:owner::text,10,clock_timestamp());
select pg_temp.reject(format('select public.create_comment(%s,''x'')',:c),'RATE_LIMITED');
update public.rate_limits set attempt_count=1 where scope='comment_global';
select pg_temp.reject(format('select public.create_comment(%s,''x'')',:c),'RATE_LIMITED');
update public.rate_limits set attempt_count=1 where scope='comment_page';
select pg_temp.reject(format('select public.create_comment(%s,''x'')',:c),'RATE_LIMITED');
select 1/(attempt_count=1)::int from public.rate_limits where scope='comment_global';
update public.rate_limits set window_start=now()-interval '61 seconds' where scope='comment_author';
select public.create_comment(:c,'ok');
select 1/(attempt_count=1)::int from public.rate_limits where scope='comment_author';
rollback to comment_cases;
set local role authenticated;
select pg_temp.reject(format('select public.create_comment(%s,'' 　'')',:c),'INVALID_INPUT');
select pg_temp.reject(format('select public.create_comment(%s,repeat(''あ'',501))',:c),'INVALID_INPUT');
select public.create_comment(:c,repeat('あ',500));
select updated_at as ct from public.combo_data where combo_id=:c \gset
select pg_temp.reject(format('select public.update_combo(%s,''fail'','''',-1,null,%L)',:c,:'ct'),'INVALID_INPUT');
select pg_temp.reject(format('select public.create_combo(%s,repeat(''x'',101),'''',null,null)',:child),'INVALID_INPUT');
select pg_temp.reject(format('select public.move_combo(%s,%s,%L)',:c,:other,:'ct'),'NOT_FOUND');
select public.update_combo(:c,'combo',E'x\ny',0,null,:'ct') as changed \gset
select public.update_combo(:c,'combo',E'x\ny',0,null,:'changed');
select public.move_combo(:c,:child,:'changed');
select public.move_combo(:c,:n,:'changed') as moved \gset
select public.create_combo(:n,'next','',null,null) as c2 \gset
select 1/(count(*)=1 and char_length(min(content))=500)::int from public.get_comments(:c);
select 1/(count(*)=0)::int from public.get_comments(:c2);
select public.reorder_combo(:c,:c2,:'moved');
select updated_at as ct from public.combo_data where combo_id=:c \gset
select public.delete_combo(:c,:'ct');
select public.delete_combo(:c,:'ct');
select public.delete_combo(:c2,updated_at) from public.combo_data where combo_id=:c2;
select 1/(count(*)=0)::int from public.get_comments(:c);
select pg_temp.reject(format('select public.create_comment(%s,''bad'')',:c),'NOT_FOUND');
select public.delete_tree_node(:child,updated_at) from public.tree_nodes where node_id=:child;
select public.delete_tree_node(:n,updated_at) from public.tree_nodes where node_id=:n;
select public.delete_tree_node(:n,null);
select public.delete_combo(:c,null);
select pg_temp.reject(format('select public.create_combo(%s,''x'','''',null,null)',:n),'NOT_FOUND');
-- 選択項目を含む一括削除。確認後の追加・同件数での変更でも拒否する。
select pg_temp.reject(format('select public.delete_subtree(%s,%L)',:root,:'rt'),'ROOT_PROTECTED');
select public.create_tree_node(:root,'bulk') as top_id \gset
select updated_at as top_time from public.tree_nodes where node_id=:top_id \gset
select public.create_tree_node(:top_id,'middle') as mid_id \gset
select public.create_tree_node(:mid_id,'leaf') as leaf_id \gset
select public.create_combo(:top_id,'direct','',null,null) as direct_id \gset
select public.create_combo(:leaf_id,'deep','',null,null) as deep_id \gset
select public.grant_editor(:editor);
set local request.jwt.claim.sub = :'b';
select pg_temp.reject(format('select public.delete_subtree(%s,%L)',:top_id,:'top_time'),'FORBIDDEN');
set local request.jwt.claim.sub = :'a';
select snapshot as old_snapshot from public.delete_subtree(:top_id,:'top_time') \gset
select public.create_comment(:deep_id,'test') as new_comment \gset
select pg_temp.reject(format('select public.delete_subtree(%s,%L,%L)',:top_id,:'top_time',:'old_snapshot'),'CONFLICT');
select snapshot as old_snapshot from public.delete_subtree(:top_id,:'top_time') \gset
select public.update_tree_node(:leaf_id,'changed',null,true,updated_at) from public.tree_nodes where node_id=:leaf_id;
select pg_temp.reject(format('select public.delete_subtree(%s,%L,%L)',:top_id,:'top_time',:'old_snapshot'),'CONFLICT');
select 1/(child_count=2 and combo_count=2 and comment_count=1)::int as counts_ok, snapshot as confirmed
from public.delete_subtree(:top_id,:'top_time') \gset
select count(*) from public.delete_subtree(:top_id,:'top_time',:'confirmed');
select count(*) from public.delete_subtree(:top_id,:'top_time',:'confirmed');
reset role;
select 1/(count(*)=3 and bool_and(deleted_at is not null))::int from public.tree_nodes where node_id in (:top_id,:mid_id,:leaf_id);
select 1/(count(*)=2 and bool_and(deleted_at is not null))::int from public.combo_data where combo_id in (:direct_id,:deep_id);
select 1/(count(*)=1 and bool_and(deleted_at is not null))::int from public.comment_data where comment_id=:new_comment;
select 1/(count(*)=4)::int from public.tree_nodes_history where node_id in (:top_id,:mid_id,:leaf_id);
select 1/(count(*)=2)::int from public.combo_data_history where combo_id in (:direct_id,:deep_id);
select 1/(count(*)=2)::int from public.tree_nodes where node_id in (:root,:m) and deleted_at is null;
set local role authenticated;
-- 一括登録は配列順に追加し、1件でも失敗すれば先行する変更も戻す。
select public.import_shortcuts(:game, '[
  {"group_name":"取込","title":"a","word":"{name}"},
  {"group_name":"取込","title":"b","word":"[lp]"}
]');
select 1 / (array_agg(title order by priority desc) = array['a','b'])::int
from public.ui_shortcuts where group_name='取込' and owner_id=:owner;
select jsonb_build_object('shortcut_id',shortcut_id,'updated_at',updated_at,
    'title',title,'group_name',group_name,'word','[hp]') as change
from public.ui_shortcuts where owner_id=:owner and group_name='取込' and title='a' \gset
select pg_temp.reject(format('select public.import_shortcuts(%s,%L)',:game,
    jsonb_build_array(:'change'::jsonb, '{"group_name":"取込","title":"c","word":" "}'::jsonb)), 'INVALID_INPUT');
select 1 / (word='{name}')::int from public.ui_shortcuts where shortcut_id=(:'change'::jsonb->>'shortcut_id')::bigint;
select public.import_shortcuts(:game,jsonb_build_array(:'change'::jsonb));
select pg_temp.reject(format('select public.import_shortcuts(%s,%L)',:game,
    jsonb_build_array('{"group_name":"取込","title":"c","word":"[lp]"}'::jsonb, :'change'::jsonb)), 'CONFLICT');
select 1 / (count(*)=0)::int from public.ui_shortcuts where owner_id=:owner and group_name='取込' and title='c';
select pg_temp.reject(format('select public.import_shortcuts(%s,%L)',-1,jsonb_build_array(:'change'::jsonb)), 'INVALID_INPUT');
select public.create_shortcut('x','[lp]','共通') as s \gset
select public.create_shortcut('y','[mp]','共通') as s2 \gset
select public.reorder_shortcut(:s,:s2,updated_at) from public.ui_shortcuts where shortcut_id=:s;
select public.update_shortcut(:s,'z','[hp]','other',updated_at) as st from public.ui_shortcuts where shortcut_id=:s \gset
select pg_temp.reject(format('select public.reorder_shortcut(%s,%s,%L)',:s,:s2,:'st'),'INVALID_INPUT');
select public.delete_shortcut(:s,:'st');
select public.delete_shortcut(:s,null);
reset role;
select 1/(count(*)=3 and bool_or(title='A') and bool_or(parent_id=:m))::int from public.tree_nodes_history where node_id=:n;
select 1/(count(*)=3 and bool_or(damage is null) and bool_or(damage=0))::int from public.combo_data_history where combo_id=:c;

-- 秘密の代用値はセッション内で生成し、SQL出力に含めない。
select set_config('comboard.test_root', :'root', true);
set local role service_role;
select combo_id,node_id from public.combo_data limit 0;
select node_id,owner_id from public.tree_nodes limit 0;
select uid,common_password_hash from public.user_credentials limit 0;
do $$
declare
    v_actor uuid := auth.uid();
    v_owner bigint;
    v_key text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
    v_args jsonb;
    v_end timestamptz;
    v_token text := gen_random_uuid()::text;
    v_root bigint;
    v_node bigint;
begin
    select node_id,owner_id into strict v_root,v_owner from public.tree_nodes
    where node_id=current_setting('comboard.test_root')::bigint;
    perform public.set_common_password(v_actor,v_token);
    v_node := public.guest_create_tree_node(v_root,'guest',v_token);
    perform public.guest_create_combo(v_node,'guest','',null,null,v_token);
    v_args := jsonb_build_object('p_parent_id',v_root,'p_title','remember');
    assert not has_table_privilege('service_role','public.shared_edit_sessions','SELECT');
    assert not has_table_privilege('authenticated','public.shared_edit_sessions','SELECT');
    assert not has_table_privilege('anon','public.shared_edit_sessions','SELECT');
    begin
        perform public.guest_session_edit(v_owner,v_key,'create_tree_node',v_args,gen_random_uuid()::text);
        raise exception 'STALE_ACCEPTED';
    exception when raise_exception then
        if sqlerrm <> 'FORBIDDEN' then raise; end if;
    end;
    assert public.guest_session_expiry(v_owner,v_key) is null;
    perform public.guest_session_edit(v_owner,v_key,'create_tree_node',v_args,v_token);
    v_end := public.guest_session_expiry(v_owner,v_key);
    assert v_end > now();
    assert public.guest_session_expiry(v_owner+1,v_key) is null;
    perform public.guest_session_edit(v_owner,v_key,'create_tree_node',v_args);
    assert public.guest_session_expiry(v_owner,v_key) = v_end;
    perform public.guest_revoke_session(v_owner,v_key);
    begin
        perform public.guest_session_edit(v_owner,v_key,'create_tree_node',v_args);
        raise exception 'REVOKED_ACCEPTED';
    exception when raise_exception then
        if sqlerrm <> 'SESSION_EXPIRED' then raise; end if;
    end;
    for i in 1..2 loop
        perform public.set_common_password(v_actor,v_token);
        perform public.guest_session_edit(v_owner,v_key,'create_tree_node',v_args,v_token);
        perform public.set_common_password(v_actor,case when i=1 then gen_random_uuid()::text end);
        assert public.guest_session_expiry(v_owner,v_key) is null;
        begin
            perform public.guest_create_tree_node(v_root,'invalid',v_token);
            raise exception 'STALE_ACCEPTED';
        exception when raise_exception then
            if sqlerrm <> 'FORBIDDEN' then raise; end if;
        end;
    end loop;
end;
$$;
reset role;
do $$
declare
    v_job text;
    v_owner bigint;
    v_key text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
begin
    select owner_id into strict v_owner from public.tree_nodes where node_id=current_setting('comboard.test_root')::bigint;
    assert not exists (select from public.shared_edit_sessions where owner_id=v_owner);
    perform public.set_common_password(auth.uid(),gen_random_uuid()::text);
    insert into public.shared_edit_sessions(owner_id,token_hash,created_at,expires_at)
    values(v_owner,reverse(v_key),now(),now()+interval '168 hours');
    assert public.guest_session_expiry(v_owner,reverse(v_key)) is not null;
    insert into public.shared_edit_sessions(owner_id,token_hash,created_at,expires_at)
    values(v_owner,v_key,now()-interval '192 hours',now()-interval '24 hours');
    assert public.guest_session_expiry(v_owner,v_key) is null;
    select command into strict v_job from cron.job where jobname='comboard-shared-session-cleanup';
    execute v_job;
    assert not exists (select from public.shared_edit_sessions where token_hash=v_key);
    assert public.guest_session_expiry(v_owner,reverse(v_key)) is not null;
    perform public.delete_account();
    assert not exists (select from public.shared_edit_sessions where owner_id=v_owner);
end;
$$;
explain (analyze,buffers) select node_id from public.tree_nodes where owner_id=:owner;
explain (analyze,buffers) select node_id from public.tree_nodes where parent_id=:root;
explain (analyze,buffers) select combo_id from public.combo_data where node_id=:n;
rollback;
