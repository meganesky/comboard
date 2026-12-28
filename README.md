# ComBoard（段階1）

格闘ゲームのコンボを整理・共有するサービス。名前は Combo と Board に由来する。

既存の開発用DBを引き継ぐため、Supabaseの内部IDは `combo-memo` を維持する。6本目のマイグレーションで新規ページの既定タイトルを ComBoard に変更する。既存ページのタイトルは保持する。

WSL上のローカルDB検証用。Next.jsのページは空。画面、OAuth連携、共有編集用のサーバーAPI、本番設定は未実装。

## 再実行手順

Node 26.10.0、npm 12.1.0、Docker Desktop Engine 29.9.3、Supabase CLI 3.8.0、PostgreSQL 17.12で確認。依存は package-lock.json に固定。TurbopackのCSS処理でポートのbindが拒否されたため、開発・ビルドにはNext.jsのWebpackモードを指定した。

Docker DesktopのWSL連携を有効にし、プロジェクト直下で実行する。Dockerが全インターフェースにポートを割り当てる場合がある。外部からの着信を遮断した開発環境でのみ使う。CLIの起動・status出力には鍵が含まれ得るため共有しない。

```bash
npm ci
npx supabase start -x realtime,storage-api,imgproxy,mailpit,edge-runtime,logflare,vector,supavisor >/dev/null
npx supabase status -o env | grep -E '^(API_URL|STUDIO_URL)='
npx supabase migration up --local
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
