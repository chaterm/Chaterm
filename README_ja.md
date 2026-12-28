<div align="center">
  <a href="./README_zh.md">中文</a> / <a href="./README.md">English</a> / 日本語 / <a href="./README_de.md">Deutsch</a>
</div>
<br>

<p align="center">
  <a href="https://www.tbench.ai/leaderboard/terminal-bench/1.0"><img src="https://img.shields.io/badge/Terminal--Bench-Ranked_%232-00D94E?style=for-the-badge&logo=github&logoColor=white" alt="Terminal-Bench"></a>
  <a href="https://aws.amazon.com/cn/blogs/china/chaterm-aws-kms-envelope-encryption-for-zero-trust-security-en/"><img src="https://img.shields.io/badge/AWS-Security-FF9900?style=for-the-badge&logo=amazon-aws&logoColor=white&labelColor=232F3E" alt="AWS Security"></a>
  <a href="https://landscape.cncf.io/?item=provisioning--automation-configuration--chaterm"><img src="https://img.shields.io/badge/CNCF-Landscape-0086FF?style=for-the-badge&logo=kubernetes&logoColor=white" alt="CNCF Landscape"></a>
  <p align="center">
</p>

<p align="center">
  <a href="https://scorecard.dev/viewer/?uri=github.com/chaterm/Chaterm"><img src="https://api.scorecard.dev/projects/github.com/chaterm/Chaterm/badge" alt="OpenSSF Scorecard"></a>
  <a href="https://www.bestpractices.dev/projects/12617"><img src="https://www.bestpractices.dev/projects/12617/badge" alt="OpenSSF Best Practices"></a>
  <img src="https://img.shields.io/codecov/c/github/chaterm/Chaterm?style=flat&logo=codecov" alt="Coverage">
  <img src="https://img.shields.io/badge/AI-Native-blue?style=flat" alt="AI Native">
  <a href="https://x.com/chaterm_ai"><img src="https://img.shields.io/twitter/follow/chaterm_ai?style=flat&logo=x&logoColor=white&label=Follow" alt="Follow on X"></a>
  <a href="https://deepwiki.com/chaterm/Chaterm"><img src="https://img.shields.io/badge/Ask-DeepWiki-blue?style=flat" alt="DeepWiki"></a>
</p>

<p align="center">
  <a href="https://chaterm.ai/download/"><img src="https://img.shields.io/badge/macOS-000000?style=for-the-badge&logo=apple&logoColor=white" alt="macOS"></a>
  <a href="https://chaterm.ai/download/"><img src="https://img.shields.io/badge/Windows-0078D6?style=for-the-badge&logo=windows&logoColor=white" alt="Windows"></a>
  <a href="https://chaterm.ai/download/"><img src="https://img.shields.io/badge/Linux-FCC624?style=for-the-badge&logo=linux&logoColor=black" alt="Linux"></a>
  <a href="https://apps.apple.com/us/app/chaterm/id6754307456"><img src="https://img.shields.io/badge/iOS-000000?style=for-the-badge&logo=apple&logoColor=white" alt="iOS"></a>
  <a href="https://play.google.com/store/apps/details?id=com.intsig.chaterm.global"><img src="https://img.shields.io/badge/Android-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Android"></a>
  <a href="https://aws.amazon.com/marketplace/"><img src="https://img.shields.io/badge/AWS-Marketplace-FF9900?style=for-the-badge&logo=amazon-aws&logoColor=white&labelColor=232F3E" alt="AWS Marketplace"></a>
  <p align="center">
</p>

## 目次

- [製品紹介](#製品紹介)
- [Chatermを選ぶ理由](#chatermを選ぶ理由)
- [主な機能](#主な機能)
- [開発ガイド](#開発ガイド)
  - [Electronのインストール](#electronのインストール)
  - [インストール](#インストール)
  - [開発](#開発)
  - [ビルド](#ビルド)
- [Chaterm 参考文献](https://chaterm.ai/docs/)
  - [Achieving Secure and Intelligent Operations for AWS Private Subnets Using Chaterm](https://aws.amazon.com/cn/blogs/china/bastion-using-aws-eice-ec2-instance-connect-endpoint-chaterm-implement-subnet-security-intelligent-en/)
  - [How Chaterm’s Security Architecture Ensures Data Security and Reliability](https://aws.amazon.com/cn/blogs/china/chaterm-aws-kms-envelope-encryption-for-zero-trust-security-en/)
  - [Enhancing DevOps Intelligence with Chaterm Skills and Qwen Models](https://chaterm.ai/blog/posts/agent-skills)
- [Gold Sponsors](#gold-sponsors)
- [謝辞](#謝辞)
- [Contributors](#contributors)

# 製品紹介

Chatermは、インフラストラクチャおよびクラウドのリソース管理向けに構築されたAIネイティブターミナルです。エンジニアは自然言語を使用して、サービスのデプロイ、トラブルシューティング、問題解決といった複雑なタスクを実行できます。

Chatermは、組み込みのエキスパートレベルの知識ベースと強力なプロキシ推論機能により、お客様のビジネストポロジーと運用目標を理解します。複雑なコマンド、構文、パラメータを記憶する必要はありません。タスクの目的を自然言語で記述するだけで、Chatermはコード構築、サービスデプロイ、障害診断、自動ロールバックといった主要プロセスを含む、複数のホストまたはクラスタにわたる複雑な操作を自律的に計画および実行できます。

長期記憶とチームの知識ベースを活用することで、Chatermはチームの知識とユーザーの習慣を学習します。Chatermの目標は、再利用可能なエージェントスキルを通じてエンジニアが日々のタスクをより効率的に完了できるよう支援する、インテリジェントなDevOpsコパイロットとなることです。Chatermは、さまざまなテクノロジースタックに関連する認知障壁を低減し、すべての開発者がシニアSREの運用経験と実行能力を迅速に習得できるようにすることを目指しています。

![Preview image](resources/hero.webp)

![Preview image](resources/hero2.webp)

## Chatermを選ぶ理由

Chatermは単なるスマートなターミナルではなく、インフラストラクチャエージェントです。
すべてのエージェントは常に失敗するという言葉がありますが、Chatermはそれを修正する手助けをします。

- 🤖 コマンドから実行へ - タスクを記述し、AIに計画と実行を任せる

- 🌐 実際のインフラストラクチャ向けに構築 - サーバー、Kubernetes、マルチクラスターワークフロー

- 🔁 再利用可能なエージェントスキル - 経験を自動化に変換

- 🧠 コンテキスト認識インテリジェンス - コマンドだけでなく、システムを理解

- 🛡️ 安全で制御可能 - 監査可能、レビュー可能、ロールバック対応

## 主な機能

- 🤖 **AIインテリジェントエージェント**

  エージェントはターゲットを理解し、自律的に計画を立て、複数のホストにまたがる問題分析と根本原因の特定を行い、ループを自動的に閉じて複雑なプロセス処理を完了します。

  すべての操作は監査および追跡可能であり、迅速なログロールバックをサポートしているため、本番環境におけるAIオートメーションの安全性と信頼性が向上します。

- 🧠 **インテリジェントコマンド推奨**

  エージェントは、ユーザーの習慣、ローカルメモリ、現在のサーバーコンテキストを組み合わせて、最適なコマンドを推奨し、端末入力をよりスマートかつ効率的にします。

  デバイス間のセッション同期をサポートし、クイックコマンドと音声対話によりモバイル入力コストを削減し、リモートメンテナンスをよりスムーズにします。

- 🧩 **ユーザーナレッジベース**

  技術マニュアル、社内文書、スクリプト、ホワイトペーパーをインポートして、個人のメンテナンスナレッジシステムを構築できます。

  Chatermは現在のインフラストラクチャコンテキストを理解し、関連するナレッジを正確に取得することで、タスクの意思決定と実行を支援します。

- ⚡ **エージェントスキル**

  複雑なメンテナンスプロセスを再利用可能なAIスキルにカプセル化し、構造化された信頼性の高い自動実行を実現します。

  チームの運用経験を蓄積し、AIを実際の本番環境に安全かつ安定的に適用できるようにします。

- 🔌 **プラグインシステム**

  プラグイン拡張機能を通じて、パブリッククラウドサーバーとKubernetesの統合認証、動的認可、安全な暗号化接続を実現します。

  より効率的なリソースアクセスエクスペリエンスを提供し、インフラストラクチャの集中管理を促進します。

- 🗄️ **データベースワークスペース**

  MySQL、PostgreSQL、SQLite、Oracle に接続して、スキーマの参照、データのクエリ、DDL の確認、テーブル行の編集、データベースを理解した AI アシスタンスの利用ができます。

- ⚙️ **モデルごとの上限設定**

  設定 → モデルで、カスタムモデルごとにコンテキストウィンドウと最大出力トークンを設定できます。これらの上限はコンテキスト管理と API リクエストの両方に適用されます。

![Preview image](resources/features.webp)

## 開発ガイド

### Electronのインストール

```sh
npm i electron -D
```

### インストール

```bash
node scripts/patch-package-lock.js
npm install
```

### 開発

```bash
npm run dev
```

### ビルド

```bash
# Windows向け
npm run build:win

# macOS向け
npm run build:mac

# Linux向け
npm run build:linux
```

## Gold Sponsors

![Preview image](resources/aws.webp) ![Preview image](resources/aliyun.webp)

## 謝辞

Chaterm は優れたオープンソースプロジェクトの上に成り立っています。以下のプロジェクトに感謝します：

- **[Cline](https://github.com/cline/cline)** — AI Agent システムの一部は Cline を参考に改編しています。
- **[RTK](https://github.com/rtk-ai/rtk)** — Agent ワークフローでの token 消費を削減するコマンド出力フィルタリングに使用しています。

## Contributors

Chatermへの貢献ありがとうございます！
詳細については<a href="./CONTRIBUTING.md">貢献ガイド</a>をご参照ください。

<div align=center style="margin-top: 30px;">
  <a href="https://github.com/chaterm/Chaterm/graphs/contributors">
    <img src="https://contrib.rocks/image?repo=chaterm/Chaterm&refresh=true" />
  </a>
</div>
