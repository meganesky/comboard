# RPC・トランザクション設計

PostgreSQLのFUNCTIONをSupabase RPCから呼ぶ。更新操作は1呼び出し＝1トランザクション。エラーは例外で全体ロールバックさせる。手動BEGIN/COMMITを関数に書かない。トリガーを多用しない。以下は関数名・引数・返り値の仕様（具体名は実装のための案、型はDATABASE.md参照）。p_は引数、v_は内部変数。

## 0. 全更新系の規則

1. 対象IDから対象の所有者を取得する（tree_nodes.owner_id、combo_data.node_id→tree_nodes.owner_id）。認定済みユーザー経路ではauth.uid()から自分のアプリUIDを取得。引数として受け取らない。所有者は不変で、ノード/コンボの移動は同一所有者内に限定。
2. 必要な user_accounts 行（対象所有者、自分、権限対象のうち関与する行）をUID昇順で SELECT ... FOR UPDATE。重複を除く。全ての更新RPCで同じ順序を採用する。ゲストは対象所有者のみ。トランザクション終了まで保持する。この構成では同一所有者の書き込みを直列化する（初期は粒度の細かさより安全性/簡潔さ）。
3. ロック後の最新行で存在・deleted_at・権限を再検証。所有者と認証ユーザー双方が有効であること。委任編集なら user_permissions の(owner_id,editor_id)の両方が一致する行が必要。ゲストは現在の非NULLハッシュがサーバー照合時と一致すること。所有者専用操作は本人以外拒否。
4. 対象レコードを再取得（他所有者への誤参照、削除、親ノード、所属、兄弟関係等も確認）。必要なら SELECT ... FOR UPDATE。アカウント行ロックは共有パスワード設定、権限変更、アカウント削除を含むすべてのアプリ更新で取得することが前提。
5. 更新・移動・削除・並べ替えは p_updated_at で競合を検出する（削除済みの再削除や特記された操作を除く）。NULLを許可しない。IS DISTINCT FROM で比較し、異なれば更新せず競合エラー。フロントは取得したtimestamptzの文字列表現をDateへ丸めず、そのまま渡す。DB時計はミリ秒に丸めない。
6. 内容が同一なら更新しない（ROW(...) IS DISTINCT FROM ROW(...)等）。必要な旧行履歴をINSERTしてから現行行をUPDATE。エラーなら履歴もロールバックする。
7. 変更時刻にはロック取得後の clock_timestamp() を基本とし、同一行のupdated_atが単調に増加するように、必要なら GREATEST(実時刻, 旧updated_at + interval '1 microsecond') を使う（同じタイムスタンプになる競合を避けるための実装上の提案）。削除時刻/archived_atとの関係を揃える。複数行にまたがる並べ替えも更新時刻を取り違えない。初期created_at/updated_atはDEFAULT now()でよい。
8. 返り値は必要最小限（新ID、新updated_at、操作結果等）。削除済みや他人の内容/秘密は返さない。エラーは利用者用の意味にマップする。例: UNAUTHENTICATED, ACCOUNT_NOT_REGISTERED, ACCOUNT_INACTIVE, FORBIDDEN, NOT_FOUND, CONFLICT, INVALID_INPUT, NODE_NOT_EMPTY, CYCLE, ROOT_PROTECTED, RATE_LIMITED。SQLエラー詳細や例外内の秘密は外部へ返さない。JSON結果かSQLSTATE/メッセージの一貫した方式を決める。

認可の例（考え方。成立済みの変数とロックを前提とする）：
```sql
IF v_owner_id <> v_my_uid THEN
    IF NOT EXISTS (
        SELECT 1
        FROM public.user_permissions
        WHERE owner_id = v_owner_id
          AND editor_id = v_my_uid
    ) THEN
        RAISE EXCEPTION 'FORBIDDEN';
    END IF;
END IF;
```
自分と対象所有者の有効性も検証済みであること。UUID検索・存在チェックのFOUNDはすぐに使う。

## 1. アカウント

| RPC (authenticated) | 引数 | 返却/動作 |
|---|---|---|
| get_account_status | なし | unregistered / active / disabled、および本人のUID（該当時） |
| register_account | p_game_id bigint, p_user_name text | UID |
| update_page_settings | p_page_title text, p_page_desc text, p_header_str text, p_updated_at timestamptz | 新updated_at（no-op時は旧時刻） |
| delete_account | なし | 成功 |

get_account_status はcredentialsと削除済み行を確認できる限定SECURITY DEFINER。auth.uid()のみ使用。他人の状態を照会しない。未認証はエラー。停止済みアカウントは再登録させない。

register_account:
- auth.uid()必須。UUIDから算出したキーで pg_advisory_xact_lock（例：hashtextextended(uuid::text,0)）を取得し、同一UUIDの並行登録を直列化。UUIDハッシュ衝突は別UUIDを同時ロックする可能性のみで、本人の同一性判定にはUUIDそのものを使う。
- ロック後にcredentials再検索。既登録activeで名前がNULLなら初回だけ設定。設定済みなら変更せずそのUIDを返す（既存ゲーム設定を優先）。disabledはエラー。
- 名前は前後の空白を除き1〜30文字。範囲外はINVALID_NAME、重複は23505。新規ならgame_master存在を検証、user_accounts INSERT ... RETURNING uid INTO v_uid、user_credentials INSERT、root INSERTの順。同一トランザクションで途中失敗はすべて取り消す。
- ID採番はDB。ゲームは登録後変更なし。created/updated/default値を活用。

update_page_settings:
- 所有者本人のみ、アカウントロック、有効性、updated_at比較。値が同じなら更新なし。game_idは変更対象外。ページ設定に履歴は不要。

delete_account:
- 本人のアカウントロック。未登録エラー、すでに論理削除済みなら成功（冪等）。
- user_accounts.deleted_at と updated_at の設定だけ。子/認証情報/委任行は物理削除せず、公開RLSと認可で隠す/無効化する。復元は運営者の将来対応。

## 2. 編集権・共有パスワード

共有編集の記憶用RPCはservice_role専用とする。

- guest_session_expiry は画面表示用に期限またはNULLを返す。
- guest_session_edit は所有者をロックし、対象の所属を検査する。照合済みハッシュ指定時は現行値と比較し、既存ゲスト操作の成功と同一トランザクションで発行する。省略時はページとトークンの組に対して有効期限を再検証する。実行できるのは項目・コンボの追加、更新、移動、削除、並び替えだけ。
- guest_revoke_session は同じ所有者ロックで該当セッションを削除する。set_common_password と delete_account は全端末分を削除し、編集中の失効と競合しないようにする。

| RPC | 許可 | 引数 | 動作 |
|---|---|---|---|
| grant_editor | authenticated (owner) | p_editor_id bigint | 双方有効、自分不可、INSERT ON CONFLICT DO NOTHING |
| revoke_editor | authenticated (owner) | p_editor_id bigint | owner有効、DELETE WHERE owner_id=自分 AND editor_id=対象、なし成功 |
| set_common_password | service_role only | p_actor_uuid uuid, p_new_hash text NULL | 検証済みAuth UUIDに対応する本人だけ、hash設定/無効化 |

grant/revokeは所有者と対象をUID昇順ロック。取消は対象が停止中でもできる（対象が存在しないケースを明確に処理）。権限テーブルのSELECTで停止済み相手が隠れるので、初期のUIからそれを列挙する機能は必須ではない。権限付与はUID入力方式で十分、相手がログインしている必要はない。

set_common_passwordはNext.jsサーバーで検証したAuth UUIDを渡す。通常クライアントにはEXECUTEを一切付与しない。本人のアカウント行をロックして有効性を再確認。user_credentialsを更新し、更新が発生した場合 user_accounts.updated_at 更新。旧パスワードやhashを外部に返さない。

## 3. ツリー

次の関数は通常版 (authenticated) と共有パスワード専用版 (service_role) を設ける。共通内部実装は外部から実行できないよう権限を制限する。通常版はauth.uid()由来の認可のみ、ゲスト版はパスワード照合済みまたは有効な共有編集セッションに限る。ブラウザから認証方式や権限フラグを直接選べる汎用RPCを公開しない。

| RPC | 引数 | 動作 |
|---|---|---|
| create_tree_node | p_parent_id, p_title | INSERT、node_id返却 |
| update_tree_node | p_node_id, p_title, p_common_combo_text, p_inherit_command, p_updated_at | 編集、updated_at返却 |
| move_tree_node | p_node_id, p_parent_id, p_updated_at | 移動、updated_at返却 |
| delete_tree_node | p_node_id, p_updated_at | 論理削除 |
| reorder_tree_node | p_node_id, p_swap_node_id, p_updated_at | 隣接2項目の順序変更 |

create:
- 親の所有者から権限決定。親が有効、NULL不可（rootは登録RPC専用）。
- 同親の有効なノードから SELECT COALESCE(MIN(priority) - 1, 0) INTO v_priority。下限対策は末尾追加前の再採番。INSERT ... RETURNING node_id INTO v_node_id; RETURN v_node_id;。
- デフォルトinherit=true、共通テキストNULL。title必須。

update:
- rootのinherit=trueは禁止。共通テキストはNULL/空を許容。変更前の行を tree_nodes_history にコピー。子の変更履歴は自動生成しない。

move:
- 対象・親が同一所有者、有効。root移動禁止。自分自身/子孫を移動先にしない。
- 移動先から親を上方向に探索して自分を含むかチェック。循環防止のサンプル（認可・ロック・有効性検査済み前提）：
```sql
WITH RECURSIVE ancestors AS (
    SELECT node_id, parent_id
    FROM public.tree_nodes
    WHERE node_id = p_parent_id
      AND owner_id = v_owner_id
    UNION
    SELECT t.node_id, t.parent_id
    FROM public.tree_nodes t
    JOIN ancestors a ON t.node_id = a.parent_id
    WHERE t.owner_id = v_owner_id
)
SELECT EXISTS (
    SELECT 1 FROM ancestors WHERE node_id = p_node_id
) INTO v_has_cycle;
```
ここでは重複行を除くUNION（node_id,parent_idが同じなら重複）を用い、万一の循環データでも無限再帰を避ける。depth等の変動列を入れるとこの性質が失われる。別途異常な既存グラフも検知すること。同親なら競合検査後no-op。
- 移動先の有効な兄弟の末尾priority、履歴作成、parent_idとupdated_atを変更。継承表示の変化はUIで警告。

delete:
- root不可。すでにdeleted_atが非NULLかつ認可済みなら成功。現在の有効子ノード/コンボが一件でもあれば拒否。
- 旧行を履歴へコピーし論理削除。論理削除済ノード/コンボは空判定の対象外。単体削除では連鎖削除なし。

delete_subtree(p_node_id, p_updated_at, p_snapshot)
- authenticated 専用。ログイン本人の所有者行をロックし、有効な所有者本人かつ非ルートであることを検証。再帰CTEで未削除の子孫を取得する。
- p_snapshot 省略時は削除せず、子孫・コンボ・未削除コメントの件数と、対象IDおよび項目・コンボの更新日時から計算した確認用の値を返す。
- 確定時に再計算し、不一致ならCONFLICT。項目とコンボの履歴追加、コメント・コンボ・項目の論理削除を一括で確定する。コメントは通常の保持期限に従い後日物理削除する。

reorder:
- 同一親・同一所有者・有効、かつ表示上隣り合う別ID、rootは対象外。対象が編集時のupdated_atと異なれば失敗、相手が現在も隣接しているか検証。
- priorityが適切なら交換。重複priorityのため交換で望む順番にならない場合などは、その兄弟群だけ現順序を基に交換後の順序へ再採番（0,-1,-2...）。変更された行のupdated_atのみ更新。履歴を作らない。追加/移動時にinteger下限も検証。同じ並びになっていればno-op。
- フロントは結果としてその兄弟グループを再取得する（返却の具体形式は実装で統一する）。

## 4. コンボ

通常版/共有パスワード専用版の両方。認可対象所有者は所属ノードから導出する。

| RPC | 引数 | 動作 |
|---|---|---|
| create_combo | p_node_id, p_title, p_combo_text, p_damage, p_description | 末尾追加、combo_id返却 |
| update_combo | p_combo_id, p_title, p_combo_text, p_damage, p_description, p_updated_at | 内容変更、updated_at返却 |
| move_combo | p_combo_id, p_node_id, p_updated_at | 移動、updated_at返却 |
| delete_combo | p_combo_id, p_updated_at | 論理削除 |
| reorder_combo | p_combo_id, p_swap_combo_id, p_updated_at | 同ノードの隣接順序変更 |

- create: 有効ノードのみ、同node_idの末尾priority、タイトル必須、コマンド空可、ダメージと説明NULL可。
- update: 内容変更時は combo_data_history へ旧行コピー。no-opなら履歴不要。node_idの変更はmove経由。
- move: 移動元/先とも同一所有者かつ有効、移動先末尾。履歴作成。コマンド本文とdamageは自動変更しない。同ノードno-op。
- delete: 旧行履歴・論理削除。認可後の再削除は成功（所属ノードがその後論理削除されても所有者を辿れること）。
- reorder: 同一node_idの兄弟間だけ、ツリーと同じ交換/再採番条件。更新時刻だけ変更、履歴不要。

通常版とゲスト版は同じビジネスルール・ロック・履歴を使う。ゲスト版の関数名は例 guest_create_combo など。p_expected_hash textを追加し、現在値照合をロック後に行う。クライアントにハッシュを返さない。

## 5. ショートカット

authenticated 所有者本人のみ、現在のauth.uid()からowner_idを導出。ゲスト版なし。

| RPC | 引数 | 動作 |
|---|---|---|
| create_shortcut | p_title, p_word, p_group_name | shortcut_idを返す |
| update_shortcut | p_shortcut_id, p_title, p_word, p_group_name, p_updated_at | updated_atを返す |
| delete_shortcut | p_shortcut_id, p_updated_at | 論理削除 |
| reorder_shortcut | p_shortcut_id, p_swap_shortcut_id, p_updated_at | グループ内で順序変更 |
| import_shortcuts | p_game_id bigint, p_items jsonb | 確定した変更を一括保存。戻り値はvoid |

import_shortcutsはプレビューで除外した行を受け取らない。所有者ロック後にゲームと各行のグループ名・ボタン名を再確認する。追加は一致0件、上書きは一致1件かつ画面が保持するshortcut_idとupdated_atの一致が必要。ファイル由来のIDや時刻は使わない。既存のupdate_shortcutとcreate_shortcutを同じトランザクション内で呼び、競合・入力エラーなら全変更を取り消す。

グループ名はNOT NULL、空不可、初期値「共通」。新規・別グループへの変更はその(owner_id,group_name)の末尾。表示同値時はID ASC。削除再実行は認可後成功。履歴なし。辞書管理・履歴復元RPCは初期の対象にしない。

## 6. エラー/結果の注意

- 連打やネットワーク再送でcreateが二重に成立する可能性はある。UIの送信中無効化を初期に行う。登録・権限付与・削除の冪等を普通の新規追加全般に誤って広げない。
- SELECT INTO と RETURNING INTO の違い、FOUNDの有効範囲を意識する。例外を握りつぶして途中更新だけ残さない。
- 競合の場合は新データの取得と差分の確認を促す。自動で他人の変更を上書きしない。
- SQL型の変換について bigint はJSの安全整数上限を超える可能性がある。初期は安全整数範囲を検証するか精度を保持する表現を統一。timestampは生文字列保持。データ欠落を起こす自動変換を避ける。
- すべての通常更新RPCから秘密・履歴・他人の未公開データを返さない。

## consume_rate_limit(p_action text, p_owner_id bigint, p_ip_key text)

service_role専用。認証済み所有者の設定・変更は settings、対象行から確定した所有者への共有編集は guest。設定時のIPキーは空文字。集計は最初の許可から60秒間。照合結果にかかわらず消費し、後続の編集トランザクションが失敗しても戻さない。

| 種別 | 対象ごとの上限 |
|---|---|
| guest | 同じIPとページ15回、IP全体30回、ページ全体60回、全体300回 |
| settings | 所有者5回、全体60回 |

操作種別ごとに全体枠を共有するため、トランザクション単位のアドバイザリロックで短い判定処理だけを直列化する。全枠を通過したら0を返す。上限到達時は例外ブロック内の全加算を取り消し、最長の残り秒数を返す。HTTP 429とRetry-Afterで通知する。共有無効化は本人確認後に設定枠を使わず実行する。通常の閲覧とログイン済みの権限による編集は集計しない。

## コメント

get_comments(p_combo_id) は匿名・認証済み向け。所有者の設定で有効期間・最新件数を制限し、本文・投稿日時・コメントID・表示名・削除可否を返す。create_comment(p_combo_id,p_content) は新IDを返す。delete_comment(p_comment_id) は所有者または投稿者が論理削除し、認可後の再削除は成功。本文編集がないためバージョン引数は使わない。両更新は本人と所有者をUID順にロックして対象を再検証する。投稿はrate_limitsで60秒ごとに本人×コンボ3件、本人10件、ページ60件、全体300件。超過時は加算もロールバックする。

## コンボの一括取り込み

`public.import_combos(p_node_id bigint, p_game_id bigint, p_versions jsonb, p_targets jsonb)` は所有者・委任編集者用。対象から所有者を解決し、`memo_authorize` で所有者と操作者をロックして権限を再検証する。

- プレビューと保存の両方でサーバーがJSONから登録内容を組み立てる。ページの有効な項目・コンボのIDとupdated_atの対応をp_versionsに渡す。ロック後の件数と全行の更新時刻を照合するため、別の枝での追加や削除でも競合になる。
- p_targetsは親が先に現れる配列。先頭は選択先、子のparentは親の配列位置（0始まり）。既存の子は親とタイトルで再検索し、候補が一意かつ想定IDどおりか照合する。ファイルからDBのIDを指定できない。
- 新規項目は作成時にベースと継承を設定する。既存の並び順関数で末尾追加し、コンボはDBでも完全一致を除外する。既存の内容の編集は行わず、作成に履歴は不要。例外時は全件ロールバックする。
