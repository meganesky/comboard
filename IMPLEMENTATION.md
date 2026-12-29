# 実装計画・技術構成

## 1. 方針

フロントエンド志望の開発者のポートフォリオ。DB設計は本人が学習しながら判断、実装はAIを積極的に利用、品質は本人が確認。まず動くものを早くコミュニティに届け、使われる機能を優先して改善する。

| 領域 | 採用方針 |
|---|---|
| Web | Next.js App Router / React / TypeScript |
| CSS | Tailwind CSS（学習を兼ねる） |
| DB | Supabase / PostgreSQL |
| 認証 | Supabase Auth / Google OAuth |
| 認可 | GRANT + RLS + RPC |
| 共有編集 | Next.jsのサーバー専用POST API + 特権RPC |
| マイグレーション | Supabase CLI、SQLファイル、シード |
| ソース管理 | Git / GitHub |
| ホスティング | Vercel Hobbyを第一候補とする。個人・非商用利用を前提に、Next.jsとの互換性と運用負担の小ささを優先。DBと認証はSupabase Free。 |

## 2. ローカル環境

依頼者のPCはWindows + WSL + VS Code。Windows側Docker Desktop起動済み、WSLから docker run --rm hello-world が動作したとの申告。Node.js v26との申告あり。Codexは実際の環境を検証すること。ツールチェーンに非互換があればサポート中のLTSへ切り替える案を説明し、OS全体の設定を勝手に変更しない。以降コマンドはWSL内で実行する。

想定プロジェクトルート：~/projects/combo-memo （実際のpwdを確認する）。

1. pwd / git status / node -v / npm -v / docker version を確認。Git未初期化ならgit init、既存Gitやファイルを保持する。
2. Next.js/TS/Tailwindの最小雛形を既存設計書を消さずに作る（CLIが非空ディレクトリで拒否したら一時ディレクトリへ生成して安全に移す）。UI本実装は後。
3. npm install --save-dev supabase。導入バージョンを固定しpackage-lock.jsonを管理する。
4. npx supabase init、npx supabase start。すでに初期化済みなら重複しない。CLI生成configの形式は実際のバージョンを尊重。ポート等の競合時には既存プロジェクトに影響を与えない。
5. npx supabase status でローカルURLとStudioを確認。ローカルスタックはインターネットへ公開しない。秘密出力は報告に貼り付けない。
6. マイグレーションを実装、ローカル環境で適用。npx supabase db reset はローカルの既存データまで消すので、専用の空・テストDBであることを確認してから使う。接続先のホストがローカルであることを確認。
7. 初期データとダミーデータを分け、npx supabase gen types typescript --local で型生成。CLIのバージョンが要求する引数に従う。
8. TEST.mdを参照して、DDL/RLS/RPCテストを実行。SQLとテスト結果をユーザーに提示。レビューが終わるまで画面実装を進めない。

公式CLI：https://supabase.com/docs/guides/local-development/cli/getting-started

## 3. ソース構成案

```
project/
  AGENTS.md
  SPEC.md
  DATABASE.md
  SECURITY.md
  RPC.md
  IMPLEMENTATION.md
  TEST.md
  README.md
  src/
    app/                   # Next App Router, route handlers
      auth/callback/
      api/guest/edit/
      api/account/common-password/
    components/
      tree/
      combo/
      editor/
      settings/
    lib/
      supabase/            # browser/server client
      server/              # サーバー専用secret client, hash, rate limit
      commands/            # tokenizer/parser, 辞書、表示用データ
      tree/                # ツリー構築、継承、順序
      validation/          # 入力検証
    types/                 # DB型・ドメイン型
  public/                  # 独自コマンド画像
  supabase/
    migrations/
    seed.sql                # デフォルトマスター（CLI設定に基づく）
    tests/                  # SQL/DBテスト
  tests/                    # TSテスト・APIの統合テスト
  .env.example
  .gitignore
  package.json
  package-lock.json
```

厳密なフォルダ名は実装時に変更可。責務分離を優先し、ページ内の小部品まで無理にフォルダ化しない。

- 閲覧：Supabaseの公開SELECT権限とRLSを利用して選択ユーザーのアカウント、ノード、コンボ、辞書、ボタンを取得。小規模な公開ページではまとめて取得してメモリでツリー・継承を組み立てる案。大量化したら取得単位を見直す。許可列のみ明示し、過剰なデータ取得を避ける。
- 認証：最新のSupabase SSR向け推奨ライブラリ/方法でCookie連携とOAuth callback。セッションを検証し所有者/委任権限を表示（サーバーでも認可）。
- ログイン済みユーザーの編集はJWT付きの通常クライアントからRPC、匿名用はNext.jsサーバーAPIのみ。秘密鍵を通常のクライアントと混ぜない。接続ロールの責務を分離。
- コマンドパーサーは副作用のないTypeScript関数で単体テスト可能にする。React側は解析結果から文字/画像/ルビ要素を組み立てる。DB内でHTMLを生成しない。
- UIはシンプルなツリーと一覧から開始。ロード中、空、エラー、権限なし、入力エラー、更新競合を区別。アクセシビリティ（ラベル、キーボード、可視フォーカス等）の基本を守る。
- .env.exampleには環境変数名のみとダミー値。ローカル/本番の実値はGit外。公開キーと秘密キーを混同しない。

## 4. 段階的実装

| 段階 | 内容 | 完了条件 |
|---|---|---|
| 1 | ローカル開発環境、DDL、初期マスター、RLS、RPC | DBテスト、SQLレビュー |
| 2 | 公開画面、ツリー表示、継承、辞書パーサー | ダミーデータ閲覧、単体テスト |
| 3 | 認証・登録、所有者操作、ツリー/コンボのCRUD | 登録と編集が一通り動く |
| 4 | ショートカット、委任権、共有パスワード、異常系 | 権限・競合・レート制限の検証 |
| 5 | デプロイ、公開前点検、README、ER図 | 本番URLから検証、ユーザーに試用依頼 |

2026年末〜2027年正月休み（5〜7日想定）。既に仕様・DB設計に時間をかけているので、UIの凝った装飾や追加機能を先に進めない。公開日に間に合わない機能は依頼者と相談して縮小する。共有編集の安全性が確認できない場合は機能を安全に無効化しておく。安全確認を飛ばして公開しない。

CIはGitHub Actionsでnpm ci / lint / typecheck / unit tests / buildを目標。余裕があればローカルSupabase起動とDBテストもCIに加える。初回デプロイ手順はホスティング選定後に記録。本番に対するdb resetは禁止。自動デプロイやマイグレーションは本番と接続先・秘密管理が確認できてから。

## 5. 未決事項・実装前/公開前の確認

| 確認事項 | 現状と進め方 |
|---|---|
| パスワードハッシュ | ローカルはArgon2idで合意。本番はホスティング決定時にライブラリ互換性、CPU負荷、メモリ消費量を再確認 |
| レート制限・バックアップ | PostgreSQLの固定ウィンドウ方式をローカル実装。公開前にVercelで検証する。バックアップの保持期間と復元手順は未決。 |
| コンボ個別の継承切断 | 初期案と現在のノード単位設計に差がある。DB拡張の要否を依頼者に確認。初期DBはノード単位で維持 |
| パーサーの細部 | 同時押しは+構文を提案、技名付き構文のエスケープ・不正文字列等を実装前に確認 |
| サブツリーURL/検索 | ノード直リンクは必要に応じ後日。まず公開UIDページ。検索の初期実装範囲は進捗次第 |
| ホスティング | VercelでSSRとArgon2idの動作・CPU時間・メモリ使用量を検証。初回公開に共有編集を含めるため分散レート制限の検証完了が必要。Vercelの転送量とSupabaseの送信量を別々に監視する。 |
| アカウント停止と匿名編集 | 停止ユーザーの認証経由編集は禁止。匿名パスワード保有者の人物特定はできない。必要に応じ共有パスワードを変更 |
| バージョン/微細な仕様 | 制約長、操作番号、RFC的エラーコード等は設計を具体化する補助案。変更理由を明示し、確認を受ける |

## 6. ポートフォリオ用README

目的、利用方法、画面例、技術選定理由、ER図、継承/パーサー、Auth/GRANT/RLS/RPC/履歴の説明、動作方法、AIの役割と検証方法、既知の制約、利用者反応と改善点。まだ未実装・未検証の項目を実績として書かない。前職の事情や無関係な個人情報は記載しない。

## α版以降のコメント追加

ComBoardはVercelとSupabaseで稼働中。適用済み11本を変更せず、コメントのDDL・RPC・定期削除を追加する。先にローカルで差分と新規構築を検証し、本番適用と再デプロイは別途承認を受ける。
