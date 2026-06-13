const express = require('express');
const fetch = require('node-fetch');
const app = express();
app.use(express.json());

const state = {
  tokens: [],
  messages: [],
  chatId: '',
  running: false,
  logs: [],
  delay: 1000,
  typingDelay: 2000,
  stats: { sent: 0, errors: 0, loops: 0 }
};

function addLog(msg, type) {
  type = type || 'info';
  state.logs.unshift({ msg: msg, type: type, time: new Date().toLocaleTimeString('tr-TR') });
  if (state.logs.length > 300) state.logs.pop();
}

function sleep(ms) {
  return new Promise(function(r) { setTimeout(r, ms); });
}

async function sendTyping(token, chatId) {
  try {
    await fetch('https://api.telegram.org/bot' + token + '/sendChatAction', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, action: 'typing' })
    });
  } catch (e) {}
}

async function sendMessage(token, chatId, text) {
  try {
    var res = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text })
    });
    var json = await res.json();
    return { ok: res.ok, json: json };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function runSpam() {
  while (state.running) {
    if (!state.tokens.length || !state.messages.length || !state.chatId) {
      addLog('Token, mesaj veya Chat ID eksik — 3sn bekliyor...', 'warn');
      await sleep(3000);
      continue;
    }
    state.stats.loops++;
    for (var i = 0; i < state.messages.length; i++) {
      if (!state.running) return;
      var msg = state.messages[i];
      for (var t = 0; t < state.tokens.length; t++) {
        if (!state.running) return;
        var token = state.tokens[t];
        try {
          await sendTyping(token, state.chatId);
          addLog('Bot ' + (t+1) + ' yaziyor...', 'info');
          if (state.typingDelay > 0) await sleep(state.typingDelay);
          if (!state.running) return;
          var result = await sendMessage(token, state.chatId, msg);
          if (result.ok) {
            state.stats.sent++;
            addLog('✓ Bot ' + (t+1) + ' -> "' + msg.substring(0, 35) + (msg.length > 35 ? '...' : '') + '"', 'success');
          } else {
            state.stats.errors++;
            var errMsg = (result.json && result.json.description) ? result.json.description : (result.error || 'Hata');
            addLog('✗ Bot ' + (t+1) + ' -> ' + errMsg, 'error');
          }
        } catch (e) {
          state.stats.errors++;
          addLog('✗ Bot ' + (t+1) + ' -> ' + e.message, 'error');
        }
        if (state.delay > 0 && state.running) await sleep(state.delay);
      }
    }
    addLog('Dongu ' + state.stats.loops + ' tamamlandi — yeniden basliyor...', 'info');
  }
}

app.get('/api/state', function(req, res) {
  res.json({
    tokens: state.tokens.map(function(t, i) { return { id: i, preview: t.substring(0, 10) + '...' + t.slice(-5) }; }),
    messages: state.messages,
    chatId: state.chatId,
    running: state.running,
    logs: state.logs.slice(0, 60),
    delay: state.delay,
    typingDelay: state.typingDelay,
    stats: state.stats
  });
});

app.post('/api/tokens/add', function(req, res) {
  var token = req.body.token;
  if (!token || token.indexOf(':') === -1) return res.json({ ok: false, error: 'Gecersiz token (123456:ABC...)' });
  if (state.tokens.indexOf(token) !== -1) return res.json({ ok: false, error: 'Token zaten ekli' });
  state.tokens.push(token.trim());
  addLog('Token eklendi: ...' + token.slice(-8), 'info');
  res.json({ ok: true });
});

app.post('/api/tokens/remove', function(req, res) {
  state.tokens.splice(req.body.index, 1);
  addLog('Token silindi', 'info');
  res.json({ ok: true });
});

app.post('/api/messages/set', function(req, res) {
  state.messages = req.body.messages.filter(function(m) { return m.trim() !== ''; });
  addLog(state.messages.length + ' mesaj guncellendi', 'info');
  res.json({ ok: true });
});

app.post('/api/chatid/set', function(req, res) {
  state.chatId = req.body.chatId.trim();
  addLog('Chat ID: ' + state.chatId, 'info');
  res.json({ ok: true });
});

app.post('/api/delay/set', function(req, res) {
  state.delay = Math.max(0, parseInt(req.body.delay) || 0);
  state.typingDelay = Math.max(0, parseInt(req.body.typingDelay) || 0);
  addLog('Gecikme: ' + state.delay + 'ms | Typing: ' + state.typingDelay + 'ms', 'info');
  res.json({ ok: true });
});

app.post('/api/start', function(req, res) {
  if (state.running) return res.json({ ok: false, error: 'Zaten calisiyor' });
  if (!state.tokens.length) return res.json({ ok: false, error: 'En az 1 token ekleyin' });
  if (!state.messages.length) return res.json({ ok: false, error: 'En az 1 mesaj girin' });
  if (!state.chatId) return res.json({ ok: false, error: 'Chat ID girin' });
  state.running = true;
  state.stats = { sent: 0, errors: 0, loops: 0 };
  addLog('Spam basladi! Hic durmayacak.', 'success');
  runSpam();
  res.json({ ok: true });
});

app.post('/api/stop', function(req, res) {
  state.running = false;
  addLog('Spam durduruldu', 'warn');
  res.json({ ok: true });
});

var HTML = '<!DOCTYPE html>' +
'<html lang="tr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Wazer Spammer Lux</title>' +
'<style>@import url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap");' +
':root{--bg:#050508;--s:#0d0d14;--s2:#12121e;--b:#1e1e30;--a:#7c3aed;--a2:#a855f7;--g2:#fbbf24;--ok:#10b981;--er:#ef4444;--wa:#f59e0b;--t:#e2e8f0;--t2:#94a3b8;--t3:#64748b;}' +
'*{margin:0;padding:0;box-sizing:border-box;}body{font-family:"Inter",sans-serif;background:var(--bg);color:var(--t);min-height:100vh;background-image:radial-gradient(ellipse 80% 50% at 50% -20%,rgba(124,58,237,.12) 0%,transparent 70%);}' +
'.hdr{text-align:center;padding:48px 20px 32px;}.badge{display:inline-flex;align-items:center;gap:6px;background:linear-gradient(135deg,rgba(124,58,237,.2),rgba(168,85,247,.1));border:1px solid rgba(124,58,237,.3);border-radius:100px;padding:6px 16px;font-size:11px;font-weight:600;letter-spacing:2px;text-transform:uppercase;color:var(--a2);margin-bottom:20px;}' +
'h1{font-size:clamp(36px,6vw,70px);font-weight:900;letter-spacing:-2px;background:linear-gradient(135deg,#fff 0%,var(--a2) 40%,var(--g2) 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;margin-bottom:12px;}' +
'.sub{color:var(--t3);font-size:14px;}.sb{display:flex;justify-content:center;gap:24px;margin-top:24px;flex-wrap:wrap;}' +
'.st{text-align:center;min-width:70px;}.sv{font-size:26px;font-weight:800;background:linear-gradient(135deg,var(--a2),var(--g2));-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;}.sl{font-size:10px;color:var(--t3);text-transform:uppercase;letter-spacing:1px;margin-top:2px;}' +
'.w{max-width:1200px;margin:0 auto;padding:0 20px 60px;display:grid;grid-template-columns:1fr 1fr;gap:20px;}@media(max-width:768px){.w{grid-template-columns:1fr;}}' +
'.c{background:var(--s);border:1px solid var(--b);border-radius:20px;padding:24px;position:relative;overflow:hidden;}.c::before{content:"";position:absolute;top:0;left:0;right:0;height:1px;background:linear-gradient(90deg,transparent,rgba(124,58,237,.4),transparent);}.f{grid-column:1/-1;}' +
'.ct{font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:2px;color:var(--t3);margin-bottom:20px;display:flex;align-items:center;gap:8px;}.ic{width:28px;height:28px;border-radius:8px;background:linear-gradient(135deg,rgba(124,58,237,.3),rgba(168,85,247,.2));display:flex;align-items:center;justify-content:center;font-size:14px;}' +
'input,textarea{width:100%;background:var(--s2);border:1px solid var(--b);border-radius:12px;padding:12px 16px;color:var(--t);font-size:14px;font-family:"Inter",sans-serif;outline:none;transition:border-color .2s,box-shadow .2s;}' +
'input:focus,textarea:focus{border-color:var(--a);box-shadow:0 0 0 3px rgba(124,58,237,.15);}input::placeholder,textarea::placeholder{color:var(--t3);}textarea{resize:vertical;min-height:180px;line-height:1.8;font-size:13px;}' +
'.ir{display:flex;gap:8px;margin-bottom:12px;}.ir input{flex:1;}.g2{display:grid;grid-template-columns:1fr 1fr;gap:8px;}' +
'button{border:none;border-radius:12px;padding:12px 20px;font-size:13px;font-weight:600;cursor:pointer;transition:all .2s;font-family:"Inter",sans-serif;}' +
'.bp{background:linear-gradient(135deg,var(--a),var(--a2));color:#fff;box-shadow:0 4px 20px rgba(124,58,237,.3);}.bp:hover{transform:translateY(-1px);}' +
'.bd{background:rgba(239,68,68,.15);color:var(--er);border:1px solid rgba(239,68,68,.2);padding:6px 12px;font-size:12px;border-radius:8px;}' +
'.bgo{width:100%;padding:18px;font-size:16px;font-weight:800;letter-spacing:1px;text-transform:uppercase;border-radius:16px;background:linear-gradient(135deg,var(--ok),#059669);color:#fff;box-shadow:0 4px 30px rgba(16,185,129,.3);}' +
'.bgo:hover{transform:translateY(-2px);}.bsp{width:100%;padding:18px;font-size:16px;font-weight:800;letter-spacing:1px;text-transform:uppercase;border-radius:16px;background:linear-gradient(135deg,var(--er),#dc2626);color:#fff;box-shadow:0 4px 30px rgba(239,68,68,.3);}.bsp:hover{transform:translateY(-2px);}' +
'.tl{margin-top:12px;display:flex;flex-direction:column;gap:8px;}.ti{display:flex;align-items:center;justify-content:space-between;background:var(--s2);border:1px solid var(--b);border-radius:10px;padding:10px 14px;font-size:13px;font-family:monospace;color:var(--t2);}' +
'.tn{font-size:10px;font-weight:700;background:linear-gradient(135deg,var(--a),var(--a2));-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;margin-right:8px;}' +
'.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:8px;animation:pulse 2s infinite;}.dr{background:var(--ok);box-shadow:0 0 10px var(--ok);}.ds{background:var(--t3);animation:none;}@keyframes pulse{0%,100%{opacity:1;transform:scale(1);}50%{opacity:.6;transform:scale(.9);}}' +
'.sbar{display:flex;align-items:center;gap:12px;padding:16px 20px;border-radius:14px;margin-bottom:16px;border:1px solid var(--b);}.sbr{background:linear-gradient(135deg,rgba(16,185,129,.1),rgba(5,150,105,.05));border-color:rgba(16,185,129,.2);}.sbs{background:var(--s2);}.stx{font-size:13px;font-weight:600;}' +
'.lg{background:var(--s2);border:1px solid var(--b);border-radius:14px;height:300px;overflow-y:auto;padding:12px;font-family:"Courier New",monospace;font-size:12px;display:flex;flex-direction:column;gap:4px;}.lg::-webkit-scrollbar{width:4px;}.lg::-webkit-scrollbar-thumb{background:var(--b);border-radius:2px;}' +
'.le{display:flex;gap:8px;padding:4px 8px;border-radius:6px;align-items:flex-start;line-height:1.4;}.lt{color:var(--t3);font-size:10px;white-space:nowrap;padding-top:1px;}' +
'.ls{color:var(--ok);background:rgba(16,185,129,.05);}.ler{color:var(--er);background:rgba(239,68,68,.05);}.lw{color:var(--wa);background:rgba(245,158,11,.05);}.li{color:var(--t2);}' +
'.dv{height:1px;background:var(--b);margin:16px 0;}.lb{font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:1.5px;color:var(--t3);margin-bottom:8px;display:block;}.ht{font-size:11px;color:var(--t3);margin-top:6px;}' +
'.mc{display:inline-flex;align-items:center;background:rgba(124,58,237,.15);border:1px solid rgba(124,58,237,.2);border-radius:100px;padding:2px 10px;font-size:11px;color:var(--a2);margin-left:auto;}' +
'.tb{display:inline-flex;align-items:center;gap:4px;background:rgba(16,185,129,.1);border:1px solid rgba(16,185,129,.2);border-radius:6px;padding:3px 8px;font-size:11px;color:var(--ok);margin-top:8px;}' +
'</style></head><body>' +
'<div class="hdr"><div class="badge">&#9113; Lux Edition v3.0</div><h1>Wazer Spammer</h1><p class="sub">Telegram Coklu Bot Spam &middot; Typing + Sonsuz Dongu</p>' +
'<div class="sb">' +
'<div class="st"><div class="sv" id="stS">0</div><div class="sl">Gonderildi</div></div>' +
'<div class="st"><div class="sv" id="stE">0</div><div class="sl">Hata</div></div>' +
'<div class="st"><div class="sv" id="stL">0</div><div class="sl">Dongu</div></div>' +
'<div class="st"><div class="sv" id="stT">0</div><div class="sl">Bot</div></div>' +
'<div class="st"><div class="sv" id="stM">0</div><div class="sl">Mesaj</div></div>' +
'</div></div>' +
'<div class="w">' +
'<div class="c"><div class="ct"><div class="ic">&#x1F916;</div>Bot Tokenlari</div>' +
'<div class="ir"><input type="password" id="tkIn" placeholder="123456:ABCdef..." /><button class="bp" onclick="addToken()">Ekle</button></div>' +
'<div class="tl" id="tkList"><div style="color:var(--t3);font-size:12px;text-align:center;padding:20px 0;">Henuz token eklenmedi</div></div></div>' +
'<div class="c"><div class="ct"><div class="ic">&#x2699;</div>Ayarlar</div>' +
'<label class="lb">Chat ID / Grup ID</label><input type="text" id="cId" placeholder="-100xxxxxxxxxx veya @username" /><div class="ht">Sayisal ID veya @username</div>' +
'<div class="dv"></div><div class="g2">' +
'<div><label class="lb">Mesaj Gecikme (ms)</label><input type="number" id="dly" value="1000" min="0" /><div class="ht">0 = max hiz</div></div>' +
'<div><label class="lb">Typing Suresi (ms)</label><input type="number" id="tdly" value="2000" min="0" /><div class="ht">Yaziyor suresi</div></div>' +
'</div><div class="tb">&#x2328; Typing efekti aktif</div>' +
'<div class="dv"></div><button class="bp" style="width:100%" onclick="saveSettings()">Ayarlari Kaydet</button></div>' +
'<div class="c f"><div class="ct"><div class="ic">&#x1F4AC;</div>Mesaj Listesi<div class="mc" id="mc">0 mesaj</div></div>' +
'<label class="lb">Her satir bir mesaj &middot; Sonsuz dongu &middot; Hata olsa bile devam eder</label>' +
'<textarea id="msgs" placeholder="Ornek mesaj 1&#10;Ornek mesaj 2&#10;Ornek mesaj 3"></textarea>' +
'<div style="margin-top:8px;display:flex;gap:8px;align-items:center;"><button class="bp" onclick="saveMsgs()">Mesajlari Kaydet</button><span class="ht">Baslatmadan once kaydedin</span></div></div>' +
'<div class="c"><div class="ct"><div class="ic">&#x1F680;</div>Kontrol</div>' +
'<div class="sbar sbs" id="sbar"><div class="dot ds" id="sdot"></div><span class="stx" id="stxt">Durdu</span></div>' +
'<div style="display:flex;flex-direction:column;gap:10px;">' +
'<button class="bgo" id="btnGo" onclick="startSpam()">&#x25B6; BASLAT</button>' +
'<button class="bsp" id="btnSp" onclick="stopSpam()" style="display:none">&#x23F9; DURDUR</button>' +
'</div></div>' +
'<div class="c"><div class="ct"><div class="ic">&#x1F4CB;</div>Canli Loglar</div>' +
'<div class="lg" id="logBox"><div class="le li"><span class="lt">--:--:--</span><span>Panel hazir.</span></div></div></div>' +
'</div>' +
'<script>' +
'async function req(p,b){try{var o=b!==undefined?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}:{};var r=await fetch(p,o);return await r.json();}catch(e){return{ok:false,error:e.message};}}' +
'async function addToken(){var v=document.getElementById("tkIn").value.trim();if(!v)return alert("Token girin!");var r=await req("/api/tokens/add",{token:v});if(r.ok){document.getElementById("tkIn").value="";refresh();}else alert("Hata: "+r.error);}' +
'async function rmToken(i){await req("/api/tokens/remove",{index:i});refresh();}' +
'async function saveSettings(){var c=document.getElementById("cId").value.trim();if(!c)return alert("Chat ID girin!");var r1=await req("/api/chatid/set",{chatId:c});var r2=await req("/api/delay/set",{delay:parseInt(document.getElementById("dly").value)||0,typingDelay:parseInt(document.getElementById("tdly").value)||0});if(r1.ok&&r2.ok)alert("Ayarlar kaydedildi!");else alert("Hata olustu!");}' +
'async function saveMsgs(){var raw=document.getElementById("msgs").value;var msgs=raw.split("\\n").filter(function(m){return m.trim()!=="";});if(!msgs.length)return alert("En az 1 mesaj girin!");var r=await req("/api/messages/set",{messages:msgs});if(r.ok){document.getElementById("mc").textContent=msgs.length+" mesaj";alert(msgs.length+" mesaj kaydedildi!");}else alert("Hata: "+r.error);}' +
'async function startSpam(){var r=await req("/api/start",{});if(!r.ok)alert("Hata: "+r.error);refresh();}' +
'async function stopSpam(){await req("/api/stop",{});refresh();}' +
'function renderTokens(tokens){var el=document.getElementById("tkList");if(!tokens.length){el.innerHTML="<div style=\\"color:var(--t3);font-size:12px;text-align:center;padding:20px 0;\\">Henuz token eklenmedi</div>";return;}var h="";for(var i=0;i<tokens.length;i++){h+="<div class=\\"ti\\"><span><span class=\\"tn\\">BOT "+(i+1)+" </span>"+tokens[i].preview+"</span><button class=\\"bd\\" onclick=\\"rmToken("+i+")\\">Sil</button></div>";}el.innerHTML=h;}' +
'function renderLogs(logs){var el=document.getElementById("logBox");if(!logs.length)return;var map={success:"ls",error:"ler",warn:"lw",info:"li"};var h="";for(var i=0;i<logs.length;i++){var l=logs[i];h+="<div class=\\"le "+(map[l.type]||"li")+"\\"><span class=\\"lt\\">"+l.time+"</span><span>"+l.msg+"</span></div>";}el.innerHTML=h;}' +
'async function refresh(){try{var d=await req("/api/state");document.getElementById("stS").textContent=d.stats.sent.toLocaleString();document.getElementById("stE").textContent=d.stats.errors;document.getElementById("stL").textContent=d.stats.loops;document.getElementById("stT").textContent=d.tokens.length;document.getElementById("stM").textContent=d.messages.length;document.getElementById("mc").textContent=d.messages.length+" mesaj";renderTokens(d.tokens);renderLogs(d.logs);var run=d.running;document.getElementById("sdot").className="dot "+(run?"dr":"ds");document.getElementById("stxt").textContent=run?"Calisiyor — Typing + Sonsuz Dongu":"Durdu";document.getElementById("sbar").className="sbar "+(run?"sbr":"sbs");document.getElementById("btnGo").style.display=run?"none":"block";document.getElementById("btnSp").style.display=run?"block":"none";}catch(e){}}' +
'setInterval(refresh,2000);refresh();' +
'document.getElementById("msgs").addEventListener("input",function(){document.getElementById("mc").textContent=this.value.split("\\n").filter(function(m){return m.trim();}).length+" mesaj";});' +
'document.getElementById("tkIn").addEventListener("keydown",function(e){if(e.key==="Enter")addToken();});' +
'<\/script></body></html>';

app.get('/', function(req, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(HTML);
});

var PORT = process.env.PORT || 3000;
app.listen(PORT, function() {
  console.log('Wazer Spammer Lux -> port ' + PORT);
});