# わが家の在庫管理 — iPhone撮影とMac Apple Vision

iPhoneで撮影したレシートを同じWi-Fi上のMacで認識し、iPhoneの画面で明細を確認・訂正してから在庫と購入履歴に登録する試験版です。体験用の保存はページ内のメモリに限られ、ページを再読み込みすると消えます。

**架空レシート専用です。** iPhoneからMacへの接続はLAN内のHTTPです。画像はMacへ送られ、認識中だけ一時ファイルとして使用します。iPhoneが信頼するHTTPSは未設定なので、実レシートは使用しないでください。起動時に表示される接続URLには試験用のアクセス情報が含まれるため、投稿や公開スクリーンショットには載せないでください。

## 起動手順

1. MacとiPhoneを同じ信頼できるWi-Fiに接続します。MacでZIPを展開し、ターミナルでこのREADMEがあるフォルダーを開きます。
2. MacにPython 3.13がある状態で、試験用の仮想環境を作ります。既存の検証環境はPython 3.13.3とPyObjC 13.0です。PyObjCは各自のMacにのみインストールし、配布ZIPには含めていません。

   ```sh
   python3.13 -m venv .venv
   .venv/bin/python -m pip install 'pyobjc-framework-Cocoa==13.0' 'pyobjc-framework-Vision==13.0'
   ```

3. 下のコマンドで自分のMacのWi-Fiアドレスを確認し、`<MacのWi-Fiアドレス>/24` を実際の値に置き換えて起動します。`en0` で表示されない場合はシステム設定のWi-Fi詳細でIPアドレスを確認してください。`/24` はサブネットマスクが `255.255.255.0` の場合です。異なる場合は実際のネットマスクを指定してください。

   ```sh
   ipconfig getifaddr en0
   PYTHONDONTWRITEBYTECODE=1 PYTHONPATH="$PWD/bridge-reference" \
     .venv/bin/python apple-vision-lan-demo/server.py '<MacのWi-Fiアドレス>/24' \
     --warmup samples/01-groceries.jpg
   ```

   すでに `~/Downloads/receipt_iphone_mac_bridge/` に橋渡し環境があるMacでは、既存サーバーの仕様によりそちらのソースが優先されます。提出版と同じ試験条件にするには、既存ファイルと `bridge-reference/` の対応ファイルが同一であることを確認してください。

4. ターミナルに `READY` と表示されたら、その行のURLをiPhoneのSafariで開きます。Macのプレビューで `samples/01-groceries.jpg` を開き、iPhoneで「レシート登録」→「撮影する」の順に操作し、Mac画面に表示したレシートを撮影します。
5. 明細が出たら、牛乳200円、食パン130円、支払合計330円を照合して登録します。体験後はMacのターミナルで `Control-C` を押して終了します。

## ファイルと架空レシート

- `apple-vision-lan-demo/` — 実機で動作したサーバーと画面のソース。
- `bridge-reference/` — 既存のMac橋渡し・Apple Visionのソース。試験版はApple Visionの経路を使います。
- `samples/` — 架空の食料品、値引き、店内飲食の3種類。税込支払合計は順に330円、360円、1,200円です。
- [週報](週報.md) — 実機結果、確認範囲、残課題。

ZIPには実データ、認証情報、現在の接続URL、ログ、仮想環境、第三者ライブラリ、OCRモデルを入れていません。
