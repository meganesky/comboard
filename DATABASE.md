# データベース設計

PostgreSQL / Supabase。公開スキーマ public にアプリ15テーブルを置く。秘密テーブルは分離し、GRANTでクライアントから直接閲覧不可にする。RLS・RPCは SECURITY.md と RPC.md を参照。

## 1. 共通ルール

- IDは原則 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY。複合主キー・外部キーを兼ねる主キーでは自動採番しない。
- UUIDは Supabase Auth の auth.users.id。
- 日付型は timestamptz。各データの created_at / updated_at は NOT NULL DEFAULT now()。削除時刻は deleted_at（NULL=有効）。履歴のみ archived_at を追加する。
- NOT NULL が明示されたもの以外も、以下のカラム表で NULL 許容を明記する。文字列型は text、上限は CHECK(char_length(...))。タイトルや辞書キー等は trim 後の空白だけを禁止。NULL可のCHECKはNULLを通すことを理解して書く。
- FKは原則 ON DELETE RESTRICT。物理削除を前提としない。PK/UNIQUEの自動インデックスを重複作成しない。
- priority は整数、大きい順、同値ならID昇順。負数も可、重複可。初回0、末尾追加は min(priority)-1（有効行のみ）。移動先の末尾に追加する。並び替え処理はRPC.md。昇順/降順を混在させない。
- created_at <= updated_at。削除時も更新時刻を更新する。履歴のカラムは過去値保持のためビジネスCHECKを重ねない。
- カラム上限は会話での設計を踏まえた具体化。実装で変更が必要ならレビュー時に説明する。

## 2. テーブル一覧

| 名称 | 役割 |
|---|---|
| game_master | ゲームマスター |
| default_shortcut_group_master | ゲーム別のショートカットグループ候補 |
| rate_limits | 共有編集・設定の期間別カウンター |
| game_dict_master | ゲームごとの表示辞書マスター |
| default_button_master | デフォルト入力ボタンマスター |
| user_accounts | 公開ページ・ユーザー管理 |
| user_credentials | Auth UUIDと秘密情報 |
| user_permissions | ユーザー間の編集権 |
| tree_nodes | ツリー構造・継承 |
| combo_data | コンボの現在データ |
| comment_data | コンボごとの短期コメント |
| tree_nodes_history | ノードの過去スナップショット |
| combo_data_history | コンボの過去スナップショット |
| ui_dict | 所有者別の表示辞書 |
| ui_shortcuts | 所有者別の短縮入力ボタン |

関係の概略（履歴等の細かなFKは以下の表を正とする）：

```mermaid
erDiagram
    game_master ||--o{ user_accounts : game
    game_master ||--o{ game_dict_master : dictionary
    game_master ||--o{ default_shortcut_group_master : groups
    game_dict_master ||--o| default_button_master : button
    user_accounts ||--|| user_credentials : credentials
    user_accounts ||--o{ user_permissions : owner
    user_accounts ||--o{ user_permissions : editor
    user_accounts ||--o{ tree_nodes : owns
    tree_nodes o|--o{ tree_nodes : parent
    tree_nodes ||--o{ combo_data : contains
    combo_data ||--o{ comment_data : comments
    user_accounts ||--o{ comment_data : author
    tree_nodes ||--o{ tree_nodes_history : history
    combo_data ||--o{ combo_data_history : history
    user_accounts ||--o{ ui_dict : overrides
    user_accounts ||--o{ ui_shortcuts : shortcuts
```

## 3. マスター

### default_shortcut_group_master
ゲーム別の入力候補。game_id（bigint、game_masterへの外部キー）とgroup_name（text、非空、50文字以内）の複合主キー。priority（integer、必須）の降順で表示する。「共通」はシステム固定。独自グループを許すためui_shortcutsからの外部キーは設けない。

### game_master
| カラム | 型/制約 |
|---|---|
| game_id | bigint identity PK |
| game_name | text NOT NULL 非空、100文字上限 |

game_nameの一意制約は不要。日時も不要。登録済みアカウントのゲーム変更は不可。マスターは運営者が直接変更する。

### game_dict_master
| カラム | 型/制約 |
|---|---|
| dict_id | bigint identity PK |
| game_id | bigint NOT NULL FK game_master |
| source_word | text NOT NULL 非空、50文字上限 |
| dest_word | text NOT NULL 非空、100文字上限、alt兼用 |
| dest_image | text NULL、2048文字上限 |
| width | integer NULL、指定時 > 0 |
| height | integer NULL、指定時 > 0 |

UNIQUE(game_id, source_word)。source_word はブラケット内部のキー（例 hadou,6,lp）。同じゲーム内で一意。外部キー・複合一意インデックスで足りるため、追加のgame_id単独インデックスは初期不要。既存記法を破壊するキーの削除や変更は原則避ける。

### default_button_master
| カラム | 型/制約 |
|---|---|
| btn_id | bigint identity PK |
| dict_id | bigint NOT NULL FK game_dict_master、UNIQUE |
| priority | integer NOT NULL |
| operation_type | integer NOT NULL、CHECK IN (0,1,2,3) |

game_idを重複保存しない。辞書から取得する。operation_type の番号（0=方向、1=攻撃、2=特殊コマンド、3=その他）は実装時に定数として共有する具体案。ボタンラベルは dest_word/画像で描画、挿入は source_word を[]で包む。辞書はボタンがなくても使用可能。表示順は DESC, btn_id ASC。

## 4. アカウント・権限

### user_accounts
| カラム | 型/制約 |
|---|---|
| uid | bigint identity PK (公開URLのID) |
| user_name | text COLLATE "C" UNIQUE、前後の空白除去後1〜30文字。移行前の未設定行のみNULL。初回設定後は変更不可、論理削除後も予約。 |
| comment_display_limit | integer NOT NULL DEFAULT 20、1〜100 |
| comment_retention_days | integer NOT NULL DEFAULT 30、1〜90 |
| game_id | bigint NOT NULL FK game_master |
| page_title | text NOT NULL DEFAULT 'ComBoard'、非空、100文字上限 |
| page_desc | text NOT NULL DEFAULT ''、4000文字上限 |
| header_str | text NOT NULL DEFAULT ''、4000文字上限 |
| created_at | timestamptz NOT NULL DEFAULT now() |
| updated_at | timestamptz NOT NULL DEFAULT now() |
| deleted_at | timestamptz NULL |

ユーザー名の一意制約に伴うインデックスを使用。削除はこの行を論理削除し、子データは維持。復元は将来。アカウントの変更時に game_id/uid を更新しない。

### user_credentials
| カラム | 型/制約 |
|---|---|
| uid | bigint PK 兼 FK user_accounts(uid) |
| uuid | uuid NOT NULL UNIQUE FK auth.users(id) |
| admin_password_hash | text NULL（将来用、初期未使用） |
| common_password_hash | text NULL（無効時NULL） |

直接SELECTもDMLもanon/authenticatedに許可しない。Google認証のパスワードを保存しない。hash列は決して平文を保存しない。Authユーザーの物理削除は自動連動させない。

### user_permissions
| カラム | 型/制約 |
|---|---|
| owner_id | bigint NOT NULL FK user_accounts(uid) |
| editor_id | bigint NOT NULL FK user_accounts(uid) |
| created_at | timestamptz NOT NULL DEFAULT now() |

PRIMARY KEY(owner_id,editor_id)、CHECK(owner_id <> editor_id)、INDEX(editor_id)。所有者は権限テーブルに登録しない。権限レベルなし（初期は委任編集のみ）。取消はこのテーブルのみ物理DELETE、履歴なし。双方が有効な場合だけ権限を有効に扱う。

## 5. ツリー・コンボ

### tree_nodes
| カラム | 型/制約 |
|---|---|
| node_id | bigint identity PK |
| owner_id | bigint NOT NULL FK user_accounts(uid) |
| parent_id | bigint NULL（rootのみNULL） |
| title | text NOT NULL 非空、100文字上限 |
| inherit_command | boolean NOT NULL DEFAULT true |
| common_combo_text | text NULL、4000文字上限 |
| priority | integer NOT NULL |
| created_at | timestamptz NOT NULL DEFAULT now() |
| updated_at | timestamptz NOT NULL DEFAULT now() |
| deleted_at | timestamptz NULL |

- UNIQUE(owner_id,node_id) を追加し、FOREIGN KEY(owner_id,parent_id) REFERENCES tree_nodes(owner_id,node_id) ON DELETE RESTRICT。親が同一所有者である整合性をDBでも保証。
- CHECK(node_id <> parent_id)。多段の循環はRPCで検証する。
- UNIQUE INDEX(owner_id) WHERE parent_id IS NULL（論理削除行も対象）。根を複数作らない。根の存在は登録RPCで保証する。
- INDEX(parent_id)。複合一意の先頭owner_idで所有者絞り込みにも使える。
- root初期値 title='root', parent_id=NULL, inherit_command=false, common_combo_text=NULL, priority=0。rootの削除・移動・継承trueは禁止。rootの名前や共通コマンド入力は可。
- 有効な親の下にのみ追加・移動可能。所有者IDは変更しない。単体削除は空ノードのみ。所有者の一括削除は専用RPCで対象を明示して論理削除し、項目・コンボの旧行は履歴に残す。外部キーのカスケードは使わない。

### combo_data
| カラム | 型/制約 |
|---|---|
| combo_id | bigint identity PK |
| node_id | bigint NOT NULL FK tree_nodes(node_id) |
| title | text NOT NULL 非空、100文字上限 |
| combo_text | text NOT NULL DEFAULT ''、4000文字上限 |
| damage | integer NULL、CHECK >= 0 |
| description | text NULL、4000文字上限、プレーンテキスト |
| priority | integer NOT NULL |
| created_at | timestamptz NOT NULL DEFAULT now() |
| updated_at | timestamptz NOT NULL DEFAULT now() |
| deleted_at | timestamptz NULL |

INDEX(node_id)。owner_idを重複保存しない。所属ノードから一意に決まる。別所有者への移動は禁止。未入力と0ダメージを区別。継承された全文は別途保存しない。

## 6. 履歴

tree_nodes_history と combo_data_history はそれぞれ現在テーブルの列を全てコピーし、次の列を追加する。
- history_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY
- archived_at timestamptz NOT NULL DEFAULT now()

元データのIDは履歴側で自動採番しない。元IDへのFK（RESTRICT）、元のnode_id/owner_id/parent_id等のFK・NULL可否を保持する。履歴には現在行向けの一意制約・業務CHECK・コピー列の自動初期値を設定しない。
- tree_nodes_history：INDEX(node_id)、FK node_id→tree_nodes、owner_id→user_accounts、(owner_id,parent_id)→tree_nodes(owner_id,node_id)
- combo_data_history：INDEX(combo_id)、FK combo_id→combo_data、node_id→tree_nodes

編集・移動・論理削除の直前に旧行全部を1件挿入する。ソート順だけの変更では履歴不要。内容が同一なら更新・履歴とも不要。新規作成時の履歴も不要。変更理由・操作者・復元処理の追加は将来検討。過去の親コンボの展開結果は履歴として保存しない。

履歴取得は元IDで絞り、archived_at DESC, history_id DESC で並べる。初期規模ではID索引で十分。データ量が増えたら EXPLAIN (ANALYZE, BUFFERS) で (元ID,archived_at) 複合索引を検討。初回は履歴に自動削除期限を設けない。手動復元は整合性を確認してから行う。

## 7. 入力支援

### ui_dict
| カラム | 型/制約 |
|---|---|
| user_dict_id | bigint identity PK |
| owner_id | bigint NOT NULL FK user_accounts(uid) |
| source_word | text NOT NULL 非空、50文字上限 |
| dest_word | text NOT NULL 非空、100文字上限 |
| dest_image | text NULL、2048文字上限 |
| width | integer NULL、指定時 >0 |
| height | integer NULL、指定時 >0 |
| created_at | timestamptz NOT NULL DEFAULT now() |
| updated_at | timestamptz NOT NULL DEFAULT now() |
| deleted_at | timestamptz NULL |

部分UNIQUE INDEX(owner_id,source_word) WHERE deleted_at IS NULL。ゲームはowner_idから決まる。ゲーム辞書に上書き。専用履歴なし。初期は読み取り・描画への反映まで、設定・アップロードUIなし。

### ui_shortcuts
| カラム | 型/制約 |
|---|---|
| shortcut_id | bigint identity PK |
| owner_id | bigint NOT NULL FK user_accounts(uid) |
| title | text NOT NULL 非空、50文字上限 |
| word | text NOT NULL 非空、4000文字上限 |
| group_name | text NOT NULL DEFAULT '共通'、非空、50文字上限 |
| priority | integer NOT NULL |
| created_at | timestamptz NOT NULL DEFAULT now() |
| updated_at | timestamptz NOT NULL DEFAULT now() |
| deleted_at | timestamptz NULL |

INDEX(owner_id)。グループ内並べ替え。node_idは持たない。専用履歴なし。削除で過去コンボを変更しない。

## 8. マイグレーションとシード

初期SQLを次のような論理単位で分ける（実際のファイル名はCLIの時刻付きルールに従う）：
1. スキーマ・テーブル・FK・CHECK・INDEX
2. 読み取りGRANT・RLS・最小ヘルパー
3. 登録・アカウント・権限RPC
4. ノード・コンボRPC、履歴、共有パスワード専用経路
5. ショートカットRPC

依存順にCREATEする（マスター、アカウント、秘密/権限、ノード、コンボ、履歴、UI）。GRANT/RLS導入までを公開DBで非保護のまま運用しない。ローカルでまとめてテストしてから本番に適用する。

シード用SQLをGitに含める。最初はSF6のgame_master、テンキー方向、6種特殊方向、6攻撃、PP/KKなどの辞書とデフォルトボタン。既存値は上書きしない。辞書は複合一意、ボタンはdict_id一意を利用して冪等なINSERTを書く。game_nameは一意でないため、初期ゲームの識別方法（新規DBへのmigration固定行または、シードで既存件数を検証して選ぶ）を明記し、同名が複数なら勝手に選ばず停止する。IDENTITY採番と競合する手動IDは使わない。ローカルテストのダミーデータは本番シードと分離する。

本書はDDLそのものではない。Codexが実行可能なSQLを作成し、ローカルSupabaseで検証してから依頼者のレビューを受けること。

## rate_limits

主キーは (scope text, target_key text)。attempt_count integer と window_start timestamptz を含む全列が NOT NULL。対象ごとに現在の期間だけを保持し、時間切れ後の最初の操作で開始時刻と回数を上書きする。IPを含むキーはHMAC化する。利用者以外や全体の枠も扱うためアカウントへの外部キーは設けない。pg_cronで毎日18:00 UTCに開始から24時間を超えた行を削除する。日次実行なので保持期間は通常最大約48時間。

## comment_data

comment_id（bigint identity PK）、combo_id（combo_dataへのFK）、author_id（user_accountsへのFK）、content（前後空白除去後1〜500文字）、created_at（timestamptz）、deleted_at（timestamptz、論理削除時のみ）。両FKはON DELETE RESTRICT。ページ所有者はコンボの所属から取得する。未削除行だけを (combo_id, created_at DESC, comment_id DESC) で索引化する。削除済みも含め投稿日時から所有ページの保持日数を経過した行を毎日19時UTC（日本時間翌4時）にpg_cronで物理削除。親の削除状況は掃除に影響しない。

## shared_edit_sessions（共有編集の記憶）

session_id は採番主キー。owner_id は user_accounts.uid への外部キー。token_hash は一意な64桁の小文字16進文字列。created_at と expires_at は timestamptz で、差を168時間に制約する。全列NOT NULL。トークン照合は一意索引、所有者単位の一括失効と期限切れ掃除にはそれぞれ owner_id と expires_at の索引を使う。

RLS有効。直接アクセスを許可せず、サーバー専用RPCを通す。期限判定は編集時に行い、pg_cron が毎日日本時間5時に期限切れ行を削除する。
