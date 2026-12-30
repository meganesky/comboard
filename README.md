# ComBoard

格闘ゲームのコンボを整理・共有するサービス。名前は Combo と Board に由来する。

既存の開発用DBを引き継ぐため、Supabaseの内部IDは `combo-memo` を維持する。6本目のマイグレーションで新規ページの既定タイトルを ComBoard に変更する。既存ページのタイトルは保持する。

## 公開画面を試す

WSLで初回に `npm ci`、続いて `npm run dev`。http://localhost:3000/ ではDBなしで架空のサンプルを閲覧できる。実際の攻略情報ではない。

[PC表示](docs/desktop.png) ・ [スマホ表示](docs/mobile.png)

- 左のツリーで項目を選択する。最初は表示順でコンボのある最初のノードを選ぶ。スマホでは「コンボツリー」で開閉する。
- ページ内検索はタイトル・説明・ノード名・継承後のコマンド原文を部分一致で検索する。検索結果のパスから所属ノードに移動できる。
- 共有ボタンはページのURL、各カードのコピーは継承後のコマンド原文をコピーする。選択ノードはURLに含めない。
- `[2][lp]` は順番に表示し、`[lp+lk]` は同時押し、`>` は区切り、`([hadou][hp],波動拳)` は技名付き。技名は一段のみ。空の継承要素は飛ばし、非空の要素を ` > ` で連結する。画像が使えない場合は辞書の文字を表示する。
- ローカルDBの確認は下の起動・移行・シード手順を済ませ、Supabaseを起動したまま `npm run demo:db` を実行する。実行ごとにダミー所有者とページが1組増える。既存の開発サーバーを停止し、`npm run dev:local` で起動して、出力された `/?id=公開UID` を開く。次回からは同じUIDを再利用できる。接続先は127.0.0.1:54321に限定し、CLIから取得した公開キーでアクセスする。通常の `npm run dev` でDBを使う場合だけ、.env.exampleを参考にローカル公開キーを.env.localで指定する。
- `npm test` で継承・順序・記法・UID・画像などを検証する。サンプルではコメント欄を表示しない。

## コンボのコメント（ローカル確認）

未適用のマイグレーションをローカルに適用し（`npx supabase migration up --local`）、`npm run dev:local` で起動する。実データのページ（`/?id=公開UID`）でコンボの「コメント」を開く。公開閲覧と再取得は「更新」、投稿には有効なComBoardアカウントが必要。設定の初期値は最新20件、投稿から30日。表示上限を超えた投稿は期限まで保持し、削除時に繰り上げる。本文は改行可能なプレーンテキストで、前後の空白を除いて最大500文字。投稿者とページ所有者は削除可能。

`npm run test:comments` は所有者テストと同じ環境で、ダミー2人と匿名のモバイル画面から投稿、削除、再取得を確認する。終了時に両アカウントの論理削除を試みる。コメントは期限までDBに残る。本番にはテストデータを移さず、未適用のマイグレーションを承認後に適用してからWebを更新する。

## Googleログインと所有者編集

Googleの認証情報がない環境でも公開ページは閲覧できる。ログインボタンはローカルAuthでGoogleが有効になったときだけ押せる。実際のGoogle同意画面とコールバックの往復は未検証。

1. 手元の開発用Google OAuthクライアント（ウェブアプリ）でリダイレクトURIに `http://127.0.0.1:54321/auth/v1/callback` を登録する。これはGoogleからSupabaseへの戻り先。Supabaseからアプリへの戻り先は `http://127.0.0.1:3000/auth/callback` に限定している。
2. プロジェクト直下のGit対象外の `.env` に `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` と `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` を設定する。実値をチャットや設定ファイル、ログに貼らない。既存の .env は上書きしない。
3. `supabase/config.jsonc` の `auth.external.google.enabled` を手元で true にする。Supabaseを起動中なら `npx supabase stop` でデータを保持して停止し、下記の start コマンドで起動する。DBリセット不要。
4. `npm run dev:local` で起動し、[アカウント](http://127.0.0.1:3000/account)からGoogleでログインする。Cookieを同じホストで扱うため、127.0.0.1の3000番で開く。初回は公開ユーザー名とゲームを指定する。名前は前後の空白を除いて1〜30文字、完全一致は登録不可。登録後の変更や退会後の再利用はできない。既存のアカウントは未設定の場合に一度だけ名前を設定する。登録済みなら「自分のページを開く」を選ぶ。
5. 所有ページで「ページ設定」「項目を編集」「子項目」「コンボ」を使う。上下移動、別の項目への移動、削除は編集画面の下部にある。移動・並べ替え操作は入力中の変更を保存しない。コンボベースと継承設定は「項目を編集」で確認できる。検索中は検索を解除してから編集する。

Server Actionsから本人のセッションで既存のRPCを呼ぶ。Supabase Authの本人確認に加え、更新対象の認可・競合検査はDBが行う。ブラウザから渡された所有者情報には依存しない。Cookie更新はNext.jsのproxyで行い、サーバーだけがセッションを扱う。OAuthの認可コードを出力しないよう開発サーバーのリクエストログを無効にした。

### ショートカットと編集権限

- 所有ページの「ショートカット」でよく使うコマンドを登録する。編集画面で選ぶとカーソル位置に挿入され、範囲選択中はその部分を置き換える。登録内容を変更・削除しても挿入済みのコンボには影響しない。
- グループ欄には「共通」、ゲーム別の候補、使用中のグループが並ぶ。「＋ 新しいグループを追加」で名前を入力し、ショートカットを保存するとグループも追加される。「共通」以外は登録が0件になると一覧から消える。
- 「編集権限」で相手の公開UIDを指定する。委任されたユーザーはログインして対象ページを開くと、ツリーとコンボを編集できる。ページ設定・ショートカット管理・再委任は所有者専用。取り消し後は開いたままの編集画面から保存してもDBが拒否する。

### 共有パスワードを試す（ローカル専用）

1. Node.js 26、OpenSSL、起動済みのローカルSupabaseを使う。通常の開発サーバーでログイン後、別ターミナルで `npm run dev:shared` を実行する。CLIから取得したローカルの秘密キーはサーバー側だけで使う。
2. 自分のページのURLで `http://127.0.0.1:3000` を `https://127.0.0.1:3443` に変更し、公開UIDを含むクエリは残す。起動時に生成した自己署名証明書のため警告が出る。ローカルのこのアドレスだけで確認し、テスト専用のパスワードを使う。ブラウザの保存機能には登録しない。
3. 「編集権限」から設定・変更・無効化する。8文字以上、UTF-8で1024バイト以下。別のプライベートウィンドウで同じHTTPSのURLを開くと、そのまま「子項目」などの編集ボタンを使える。通常は保存や削除のたびに入力する。「この端末で7日間、共有編集を記憶する」を選んで保存すると、そのブラウザでこのページだけ再入力を省略できる。共用端末では選択しない。「この端末の共有編集を解除」で手動解除できる。通常のHTTP画面では共有編集を無効にしている。
4. `npm run test:shared` でダミー所有者の設定画面と匿名編集APIを検証する。終了時に論理削除を試みる。履歴は残る。

[OWASPの推奨設定](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)に沿って、サーバー側の `src/lib/server/password.ts` に [Node.js の非同期 Argon2id](https://nodejs.org/api/crypto.html#cryptoargon2algorithm-parameters-callback) を集約した。メモリ19 MiB、反復2回、並列度1、毎回ランダムな16バイトのソルトを使う。平文は保存・ログ出力せず、DBにはソルトと設定を含むハッシュを渡す。

共有編集と設定の回数は[DBの判定RPC](RPC.md)で管理する。開発中は全ブラウザが同じIP枠を使い、Next.jsを再起動しても集計は残る。上限時は429と残り秒数を返す。


### 検証

- `npm run test:collaboration` は下記の所有者テストと同じ環境でダミー2人を使い、ショートカット操作、権限の付与・取消、編集途中の取消を検証する。終了時に両アカウントの論理削除を試みる。履歴は残る。

- `npm test` で22件、`npm run typecheck`、`npm run build`、`npm run test:db` が成功。
- `npm run test:owner` は起動済みのローカルSupabaseと `npm run dev:local`、Playwright Chromiumが必要。初回は `npx playwright install chromium --only-shell` で準備する。Linuxでは共有ライブラリが必要なことがある。
- テスト用のローカルAuthセッションをChromiumに設定し、アプリ登録、設定変更、匿名時の編集ボタン非表示、コンボベース、プレビュー、追加・編集・並べ替え・移動・削除、別タブ競合、モバイル幅、本人アカウントの論理削除、ログアウトを確認。実行ごとにダミーAuthユーザーを作成し、その行と履歴は残る。途中終了時は有効なダミーページも残り得る。
- 公開前に、Googleでの認証、トークン更新、HTTPS・本番の許可URL、ログの秘密情報除外を実環境で点検する。

参考：[SupabaseのGoogleログイン](https://supabase.com/docs/guides/auth/social-login/auth-google)、[Next.js向けSSR](https://supabase.com/docs/guides/auth/server-side/nextjs)

## コマンド画像

[仮素材の一覧と高さ32pxでの表示例](docs/commands.png)

- SF6の26枚は `public/images/commands/sf6/<辞書キー>.png` に配置。方向9、特殊9、攻撃と同時押し8。追加キーは `360`（一回転）、`charge28`（下溜め上）、`charge46`（後ろ溜め前）。青い白線入り矢印が溜め方向。
- 二重三角の区切りはゲーム共通の `public/images/commands/common/separator.png`。辞書には含めない。
- 差し替えるときは同じファイル名で高さ96px、背景透過のPNGを保存する。幅は絵柄に合わせる。表示は高さ32px、幅自動を想定。画像一覧は静的な見本のため、差し替え時には別途更新する。
- 既存DBでは7本目のマイグレーションで旧23件の未設定画像を補い、シード再実行で3件を追加する。既存の画像パスや表示文字は保持する。

## 再実行手順

Node 26.10.0、npm 12.1.0、Docker Desktop Engine 29.9.3、Supabase CLI 3.8.0、PostgreSQL 17.12で確認。依存は package-lock.json に固定。TurbopackのCSS処理でポートのbindが拒否されたため、開発・ビルドにはNext.jsのWebpackモードを指定した。

Docker DesktopのWSL連携を有効にし、プロジェクト直下で実行する。Dockerが全インターフェースにポートを割り当てる場合がある。外部からの着信を遮断した開発環境でのみ使う。CLIの起動・status出力には鍵が含まれ得るため共有しない。

```bash
npm ci
npx supabase start -x realtime,storage-api,imgproxy,mailpit,edge-runtime,logflare,vector,supavisor >/dev/null
npx supabase status -o env | grep -E '^(API_URL|STUDIO_URL)='
npx supabase migration up --local
docker exec -i supabase_db_combo-memo psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/seed.sql
npm run test:db
npm run typecheck
npm run build
npx supabase stop
```

APIは http://127.0.0.1:54321 、DBは127.0.0.1の54322番、Studioは http://127.0.0.1:54323 。CLI 3ではローカルが既定で --local は省略可。新規起動時はマイグレーションとseedが適用される。既存の専用テスト環境でseedだけ再実行する場合と、型を更新する場合は起動中に次を使う。

```bash
docker exec -i supabase_db_combo-memo psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/seed.sql
npx supabase gen types typescript --local --schema public > src/types/database.ts
```

DBリセット不要。テストは初期マスターのみの専用環境を想定する。SQLテストの変更はロールバックするが、採番値は進む。APIテストは毎回ローカルAuthにダミー4人を登録し、登録したアプリ側アカウントは終了時に論理削除する。Auth行と子データ、履歴は残る。短時間に繰り返すとAuth側の回数制限にかかる場合がある。

## SQLの読み方

[supabase/migrations](supabase/migrations) を番号順に確認する。

1. tables は12表を作成し、各表でRLSを有効化して既定の公開権限を取り消す。複合外部キーが別所有者の親を拒否する。部分一意索引がrootを最大1件に制限し、登録RPCが1件作る。履歴のLIKEは型とNOT NULLをコピーする。業務CHECKや採番を引き継がず、参照整合性は履歴用FKで保つ。
2. access はGRANTで列、RLSで行を制限する。コンボの公開条件は呼出者に見えるノードの存在。資格情報と履歴は公開しない。get_my_uidだけが本人のAuth UUIDからUIDを引き、is_active_userは呼出者の権限で判定する。
3. accounts は登録時にUUID単位のトランザクションロックを取る。既存データの更新では関係者のアカウント行をUID昇順でロックし、待機後の状態で認可する。付与先の不在はエラー、取消先の不在は取消済みとして成功。競合判定には取得したupdated_at文字列をそのまま渡す。
4. content は通常版と guest_ 版で実行ロールを分け、内部の memo_ 関数を直接呼べないようにする。特権関数は空のsearch_pathで所有者と権限を明示的に検証する。共有編集はサーバーによる照合を前提に、ロック後に現在値を再確認する。編集・移動・削除では旧行を保存し、例外時には全体を取り消す。並び替えは隣接確認後に交換し、同順位がある場合は兄弟内で再採番する。時刻は最低1マイクロ秒進める。
5. shortcuts は本人のグループ内で順序を管理する。コンボと独立しているため削除しても本文は変わらない。

[seed.sql](supabase/seed.sql) は同名ゲームが0件なら作成、1件なら再利用、複数なら停止。辞書・ボタンは既存値を維持。表示用の初期案は方向0、攻撃1、特殊2、その他3（PP・KK）。エラーはアプリ側で解釈する固定メッセージの例外を使用。生のDBエラーをブラウザに転送しない。生成型はDB全体を表し、実行権限や公開可能な列を保証しない。

## 2026-12-28のローカル検証

- 新規起動で5本適用、追加適用0件。シード再実行後も辞書・ボタン各23件。
- publicの既定権限ではanon・authenticatedにも新規表のDML、シーケンス使用、関数実行が付く。管理用の既定値は変更せず、今回の各オブジェクトで明示的に取り消した。関数52件の権限を検査済み。今後も新規作成と同じマイグレーションで権限を設定する。
- [SQL](supabase/tests/db.sql) と [実JWT](supabase/tests/api.mjs) の両方が成功。SQLではDDL、RLS、関数所有者・実行権、制約違反時のロールバック、共有編集の照合済み値の変更・無効化、履歴、並び順、ショートカットを検証。EXPLAIN ANALYZEでtree_nodes_key、tree_nodes_parent_id_idx、combo_data_node_id_idxの利用を確認。少量データでの結果。
- Data APIでは匿名、所有者、委任者、第三者、未登録、停止状態を検証。埋め込み取得、禁止列、直接DML、内部関数の拒否を確認。並行HTTP要求で二重登録、同時追加、同時編集と履歴、相互移動、削除と追加、相互委任、取消・停止と編集を検証。特定のロック待ち順序を強制する負荷試験は未実施。
- strict型チェック、Webpackビルド成功。lint、画面、Google OAuth、全ゲストRPCの個別網羅、実パスワード照合は未検証。TEST.md全項目の完了を意味しない。

共有編集のハッシュ方式、長さと負荷、分散レート制限、CSRF対策、秘密のログ除外、バックアップ・復元は公開前に確認が必要。サーバー側の対策が整うまで共有編集を公開しない。

参考：[Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started)、[RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)、[関数と権限](https://supabase.com/docs/guides/database/functions)、[Next.js](https://nextjs.org/docs/app/getting-started/installation)

## 本番環境（α版）

[ER図とテーブル定義](DATABASE.md)・[公開前チェック](TEST.md)・[認証と権限](SECURITY.md)

開発サーバーは引き続きローカルSupabaseだけを使う。本番ビルドは次の3変数を本番ホストのサーバー側に設定する。プレビューには本番の値を入れない。URLは末尾のスラッシュやパスを含まないHTTPSオリジンで指定する。

| 変数 | 値 |
|---|---|
| COMBOARD_SITE_URL | 公開サイトの正規URL |
| COMBOARD_SUPABASE_URL | 本番SupabaseのプロジェクトURL（標準の supabase.co ドメイン） |
| COMBOARD_PUBLISHABLE_KEY | 同一プロジェクトの公開キー |

1. ホスティング、費用、リージョン、バックアップと復元手順を決める。DBの対象プロジェクトとマイグレーション差分をレビューする。ローカルのダンプやテスト用アカウントを持ち込まない。
2. 承認後に新規DBへマイグレーションを順に適用し、初期データは supabase/seed.sql のみを使用する。ローカル用のリセットやテストを本番に実行しない。
3. [Google OAuth](https://supabase.com/docs/guides/auth/social-login/auth-google) のコールバックに本番Supabaseの /auth/v1/callback を指定し、Googleの認証情報はSupabase Auth側で設定する。[Site URLと許可リスト](https://supabase.com/docs/guides/auth/redirect-urls) は正規URLとその /auth/callback に限定する。
4. 本番用の環境変数を設定し、npm ci、npm run build でビルドする。共有パスワード編集は環境変数で明示的に有効化する。ローカルの秘密キーや共有編集フラグは設定しない。
5. 一般公開の前に認証コードや秘密がログに残らないこと、匿名閲覧、ログイン、登録、権限委任と取消、ログアウト、HTTPS、セッション更新、キャッシュの分離を実際のURLで確認する。

### 共有編集の公開条件

VercelのProduction環境に直接接続する構成を想定する。前段プロキシを追加する場合はIPの信頼境界を再検討する。公開前に、上記の3変数に加えてサーバー専用の COMBOARD_SECRET_KEY（本番Supabaseの秘密キー）と COMBOARD_RATE_SECRET（独立した乱数32バイトを小文字の16進64文字で設定）を用意する。ログやリポジトリには保存しない。COMBOARD_SHARED_ENABLED は既定で無効。検証時に1を指定し、HTTPS・正規Origin・VercelのIPヘッダー・負荷・制限動作・緊急停止を本番公開前に確認する。ローカルの検証は本番での動作を保証しない。

## コンボを他のページで使う

項目の「エクスポート」で直下だけ、または配下すべてを選択する。コンボ単体はタイトル横のダウンロードアイコンを使う。取り込み先では所有者または委任編集者が「インポート」からファイルを選ぶかJSONを貼り付ける。「AI向けプロンプトをコピー」には対象ゲームのコマンド一覧と形式例が含まれる。

```json
{
  "version": 1,
  "game": "sf6",
  "nodes": [{
    "title": "画面端",
    "base": "[9][hk]",
    "inherit": false,
    "combos": [{"title": "例", "command": "[hadou][p]", "damage": null}],
    "children": []
  }]
}
```

この例の先頭「画面端」は選択中の項目に統合される。取り込み先のベースが `[2]` なら表示は `[2] > [9][hk] > [hadou][p]` になる。元と同じ継承を使う場合は、単体出力時に継承分を外すか、プレビューで確認してJSONを修正する。バックアップからの取り込みも追加・統合方式で、ページ全体を以前の状態に巻き戻す操作は行わない。

ローカルでは `npx supabase migration up --local` の後に `npm run dev:local` で起動する。別のターミナルで `npm run test:combo-transfer` を実行するとローカル専用のテストアカウントで検証できる。
