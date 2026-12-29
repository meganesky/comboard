-- 新規プロジェクトの既定権限に依存せず、ゲスト編集APIの照合に使う列を明示する。
grant select (combo_id, node_id) on public.combo_data to service_role;
grant select (node_id, owner_id) on public.tree_nodes to service_role;
grant select (uid, common_password_hash) on public.user_credentials to service_role;
