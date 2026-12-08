// .env があれば読み込む(Node 22 の標準機能)
try {
  process.loadEnvFile('.env');
} catch {
  /* .env が無ければ環境変数をそのまま使う */
}
