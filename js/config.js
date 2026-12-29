/* 可調整的設定。一般情況不用改。 */
window.MJ = window.MJ || {};

MJ.CONFIG = {
  // 配對用的識別字首。複製這個專案架設自己的站時，改成別的字串，
  // 就不會和其他站的玩家配在一起。
  prefix: 'twmj16-open',

  // 通訊格式版本。改了訊息格式就要加一，避免新舊版本互連。
  protocol: 1,

  // 隨機配對使用的大廳格數。
  lobbySlots: 4,

  // 底、台的分數。
  base: 100,
  tai: 20,

  // 思考時間（秒）。
  turnSeconds: 25,
  claimSeconds: 10,

  // 傳給 PeerJS 的連線設定。留空會使用 PeerJS 官方的免費配對伺服器。
  // 自己架 PeerServer 或 TURN 時填在這裡，例如：
  // peer: { host: 'my-peer.example.com', port: 443, path: '/', secure: true }
  peer: {}
};
