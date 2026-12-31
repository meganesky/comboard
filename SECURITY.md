# セキュリティ・認証・権限設計

## 1. 認証と認可

Supabase Auth (Google OAuth) を用いる。ログイン済みかどうかと、このアプリのユーザーとして登録・有効かどうかは別。auth.uid() はログイン中のUUIDを返し、user_credentials.uuid から公開UIDを取得する。ユーザーIDをブラウザから受け取るだけでは本人確認にならない。

| 利用者 | 公開閲覧 | ツリー/コンボ操作 | 設定/権限/ショートカット |
|---|---|---|---|
| 未ログイン | 可 | 有効な共有パスワード経由のみ | 不可 |
| ログイン済み・未登録 | 可 | 共有パスワード経由のみ | 不可 |
| 登録済みの第三者 | 可 | 共有パスワード経由のみ | 自分のページのみ |
| 委任された有効ユーザー | 可 | 対象のページ可 | 自分のページのみ |
| 所有者 | 可 | 自分のページ可 | 自分のページのみ |
| 運営者 | 管理経路 | 管理経路 | 管理経路 |

項目の一括削除と対象件数の取得は有効なページ所有者専用。委任・共有編集には空の項目の単体削除だけを許可し、共有編集APIの対象操作に一括削除を含めない。

削除済みアカウントはログインしてもアプリ上は使用不可と案内する。公開URLは通常の「存在しない/非公開」の画面にする。削除済みユーザーへの編集権とそのユーザーが所有する編集権は無効。匿名のパスワード利用は本人特定できないので、登録アカウント停止だけで特定人物の匿名操作まで防げるとは主張しない。必要なら対象ページのパスワードを変更・無効化する。

## 2. GRANT（テーブル・カラム）とRLS（行）

全15テーブルで RLS を有効化。anon/authenticated/PUBLICへの既存の権限とデフォルト権限を確認し、アプリテーブルに付いた不要な権限を明示的に取り消す。以下のSELECTのみ付与。直接のINSERT/UPDATE/DELETE/TRUNCATEおよびシーケンス使用権は付与しない。削除済みの行もGRANTだけでは隠れないためRLSと組み合わせる。

| テーブル | anon | authenticated |
|---|---|---|
| game_master | SELECT 全列 | 同左 |
| rate_limits | 不可 | 不可 |
| default_shortcut_group_master | SELECT 全列 | 同左 |
| game_dict_master | SELECT 全列 | 同左 |
| default_button_master | SELECT 全列 | 同左 |
| user_accounts | SELECT(uid,user_name,game_id,page_title,page_desc,header_str,updated_at) | 同左 |
| user_credentials | 不可 | 不可 |
| user_permissions | 不可 | SELECT 全列（行はRLSで限定） |
| tree_nodes | SELECT(node_id,owner_id,parent_id,title,inherit_command,common_combo_text,priority,updated_at) | 同左 |
| combo_data | SELECT(combo_id,node_id,title,combo_text,damage,description,priority,updated_at) | 同左 |
| tree_nodes_history | 不可 | 不可 |
| combo_data_history | 不可 | 不可 |
| ui_dict | SELECT 全列 | 同左 |
| ui_shortcuts | SELECT 全列 | 同左 |

制限付きテーブルはAPIの select('*') を使用せず、許可列を明示する。JOIN/埋め込み取得も制限を検証する。Supabaseの管理者・service_roleは通常のクライアントではない。どのロールで接続しているかを意識して検証する。

### SELECT用RLSポリシー

各CREATE POLICYでFOR SELECT TO anon, authenticated（user_permissionsのみ authenticated）を指定。以下は条件部分の設計であって、SQL実行には実際の名前と権限を確認する。

| テーブル | USING 条件 |
|---|---|
| 3マスター | true |
| user_accounts | deleted_at IS NULL |
| tree_nodes | deleted_at IS NULL AND public.is_active_user(owner_id) |
| combo_data | deleted_at IS NULL AND EXISTS (SELECT 1 FROM public.tree_nodes t WHERE t.node_id = combo_data.node_id) |
| ui_dict | deleted_at IS NULL AND public.is_active_user(owner_id) |
| ui_shortcuts | deleted_at IS NULL AND public.is_active_user(owner_id) |
| user_permissions | (owner_id = public.get_my_uid() OR editor_id = public.get_my_uid()) AND public.is_active_user(owner_id) AND public.is_active_user(editor_id) |
| user_credentials / 履歴2種 | ポリシーなし |

ポリシー中の他テーブル参照にも通常の権限/RLSが働く。combo_dataのpolicyでは tree_nodes.deleted_at の直接SELECT権限は与えていないので、tree_nodesのRLSで絞られた行が存在するかを見る。親ノードが存在しない/削除された組み合わせを更新RPCでそもそも作らない。SQL Editorの管理者実行だけで成功と判断しない。

### ヘルパー（最小限）

- get_my_uid() → bigint / NULL：引数なし。SECURITY DEFINER。auth.uid()から user_credentials を引く。未認証・未登録ならNULL。auth UUIDやハッシュを返さない。EXECUTEはauthenticatedのみ。削除済みUIDも内部で取得できるが、そのUIDが有効かは別の条件で検証する。
- is_active_user(p_uid bigint) → boolean：SECURITY INVOKERで、権限とRLSを通したuser_accountsの uid の存在を確認する。EXECUTEはanon/authenticated。特権RPC内で同関数に頼らず、deleted_at IS NULLを明示して判定する。
- 他の内部ヘルパーは必要に応じて作るが、クライアントに公開しない（EXECUTEの制限、必要なら非公開スキーマを提案）。呼び出し可能な関数を全件レビューする。

## 3. 更新の入口

認証ユーザーの通常更新は authenticated に限定したRPC（SECURITY DEFINER）を利用する。関数の実行権限だけでは行の所有権を保証しないため、RPC.mdの認可を関数内で毎回行う。RPCから直接引数で渡される owner_id / actor_uid / 認可済フラグを信用しない。

SECURITY DEFINERは役割を理解して必要な処理だけに使用。関数の所有者や実効権限を確認し、RLSに頼らず明示的な認可をする。SET search_path = ''、オブジェクトをスキーマ修飾する。pg_catalog関数との名前衝突にも注意、動的SQLは不要。関数は作成と同一マイグレーションで、PUBLIC/anon/authenticated等の不要EXECUTEを取り消し必要ロールだけに付与。デフォルト権限も確認する。外部から書き込み可能なスキーマや関数に依存しない。グローバルなSupabase管理用権限を壊すような無差別REVOKEはしない。

## 4. 共有パスワード経路

### 設定（所有者のみ）

- 初期状態はNULL＝共有パスワード編集不可。
- 8文字以上。長さの実装は選択したパスワードハッシュ方式に合わせ、切り捨てなしを保証する。
- ローカルはArgon2id（OWASP基準、19 MiB、反復2回、並列度1）を採用。ハッシュ化と照合はサーバー専用の共通モジュールに分離し、平文の保存・ログ出力は禁止。本番はホスティング決定時にライブラリ互換性、CPU負荷、メモリ消費量を再確認する。
- サーバーの認証済みセッションを検証し、新パスワードをサーバー側でハッシュ化。service_role専用の設定RPCで認証済みUUIDの所有者だけを更新し、同一トランザクションでアカウントのupdated_atも更新する。無効化はNULLをセット。現在のハッシュの公開/取得UIなし。
- admin_password_hashは将来用。初期の管理操作はGoogle認証＋所有者確認に限定。

### 投稿・編集（パスワード入力時）

```mermaid
sequenceDiagram
    participant B as ブラウザ
    participant S as Next.jsサーバー
    participant D as Supabase
    B->>S: HTTPS POST (操作、対象ID、入力値、パスワード)
    S->>S: 入力検証・レート制限
    S->>D: service_roleで対象所有者と現在のhashを取得
    S->>S: パスワード照合
    alt 照合成功
        S->>D: service_role専用RPC (操作、対象ID、照合済みhash)
        D->>D: 所有者行をロック、現在のhashと一致するか確認、認可・更新
        D-->>S: 結果
        S-->>B: 成功/競合など
    else 照合失敗
        S-->>B: 編集できない旨
    end
```

- 共有パスワードをGETクエリ、URL、Cookie、localStorage、例外メッセージ、監視/APM、ログに保存しない。フォーム入力とPOST通信のみ。HTTPS必須。
- ゲスト編集API用に service_role へ combo_data(combo_id,node_id)、tree_nodes(node_id,owner_id)、user_credentials(uid,common_password_hash) のSELECTを明示する。既存のプロジェクトで既に付与された広い権限は別途監査する。
- service_role/secretキーはサーバー専用。NEXT_PUBLIC_を付けない。クライアントバンドル、ブラウザ経由の直接API、ユーザーのJWTで上書きした共有serviceクライアントを作らない。
- サーバーが照合後のハッシュを同じRPCに渡し、更新直前にアカウント行をロックしてから秘密テーブルを再読込する。NULL/変更済みなら拒否。これでパスワード変更と編集の競合を防ぐ。
- ハッシュは内部通信の機微情報でもあるのでRPCの引数やPOST bodyのログ・トレーシングも除外する。レスポンスにはハッシュを含めない。
- 操作・ID・すべての入力値をサーバーでも型/上限/許可リストで検証する。service_role専用RPC側でも操作範囲と対象所有者を検証。shared password用のAPIから汎用SQL・任意RPC・設定/権限操作は選べない。
- 照合と設定ハッシュ生成の前に consume_rate_limit を呼び、判定不能なら503で停止する。Vercel直結時のみ x-vercel-forwarded-for の単一IPを使い、秘密鍵付きHMAC-SHA256で変換する。開発時はループバック固定。IP情報をDBへそのまま渡さない。詳細はRPC.mdを参照。
- CSRF対策（同一origin検証、適切なCookie設定、JSON POST等）とサイズ制限。OAuth redirectは許可URLに限定。サーバー側本人確認はsupabase.auth.getUser()等の検証済みAPIを使う。
- 削除/パスワード無効/不一致は匿名向けに詳細な原因やhashを漏らさず拒否。Supabase Authのログイン状態は変更しない。

### 共有編集の記憶

- 明示的に希望し編集が成功した場合だけ、サーバーで生成した32バイトの乱数をページ別のCookieに設定する。名前は `__Host-comboard_edit_<UID>`、HttpOnly、Secure、SameSite=Lax、Path=/、Domain指定なし、Max-Age=604800。CookieとSet-Cookieもログに残さない。
- DBにはトークンのSHA-256ダイジェストだけを渡す。画面に渡すのは有効期限だけ。再利用時もHTTPS、Origin、JSON、投稿制限、編集対象の所有者とDB上の有効期限を検証する。権限はツリーとコンボの共有操作に限る。
- 発行から168時間で固定失効。手動解除は該当ページのトークンだけを削除する。パスワード変更・無効化・退会時はその所有者の全端末分を削除する。ログアウトとは独立しているため共用端末での利用を避ける。

## 5. コンテンツと安全性

- コマンドや説明をReactのテキストとして表示。dangerouslySetInnerHTMLで字句解析結果を注入しない。
- ヘッダーMarkdownはraw HTMLを無効化、外部画像を初期禁止。リンクはhttp/httpsのみ（javascript/data等不可）、外部リンクに安全なrel属性を付ける。
- 画像URLは同梱画像を基本とし、外部URL許可は後から安全な方式で検討。任意URLをサーバーで取得する処理は初期作らない。
- 本番鍵の配置、マイグレーション、バックアップ（契約プランで何が利用可能か）、障害/漏洩時の対応手順を公開前に確認する。
- ログは秘密を除去し、必要最低限の時刻・操作種類・対象ID・結果等にとどめる。

## 6. 公式参考（2026-12-27確認）

- Supabase Database Functions: https://supabase.com/docs/guides/database/functions
- Supabase Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- OWASP Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- 認証・キー・SSRは導入するバージョンの公式ドキュメントを参照すること。上記RLS/ロック設計は実装・テストを要する。

## コメント

comment_data はRLS有効、直接アクセス不可。公開取得RPCは有効なコンボ・ノード・所有者を確認し、退会者の名前とUIDを公開しない。投稿と削除はauthenticated専用でDB内で有効な登録者か再検証する。委任・共有パスワードはコメント管理権限を与えない。投稿制限はRPC内で適用する。

## コンボの入出力

公開済みの項目とコンボだけをブラウザでJSONにする。インポート用Server Actionはログイン・有効なアカウント・所有または委任の確認をプレビュー時と保存時の両方で行う。ファイルサイズ、ゲーム、項目・コンボ数、深さ、各フィールドを検証し、入力とページの変更を検知する。DBでは既存テーブルのRLSと直接更新禁止を維持する。import_combosはauthenticatedだけに実行を許可し、所有者ロック取得後にも認可を行う。共有パスワード経路は設けない。
