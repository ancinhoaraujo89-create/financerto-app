// FinanCerto na nuvem: conta, convite e caderno compartilhado (Firebase)
(function(){
const CFG={apiKey:"AIzaSyA-Jp7kYhAD7xlwACJGIFunbz_wCgdnSyM",authDomain:"financerto-8b423.firebaseapp.com",projectId:"financerto-8b423",storageBucket:"financerto-8b423.firebasestorage.app",messagingSenderId:"532166959788",appId:"1:532166959788:web:b11d9459d07ffd5c20f509"};
const K2="financerto_sync";
const CHAVE_AVISOS="BE_vX_jKyOm-2g7fYi9D9BBBdjq6hgAoQPBUu14UbB2Rg0wNOsCSAuYLNNgNGa6Kxv4rtPkhOTdumgtZUtKiKTA";
const COFRE_PADRAO={nome:"Reserva de emergência",alvo:2000,pct:10,dia:30};
let auth=null,db=null,user=null,parar=null,visto=null,estado="",ocupado=false;
let sync=ler();
let convite=(new URLSearchParams(location.search).get("convite")||"").toUpperCase();

function ler(){try{return JSON.parse(localStorage.getItem(K2))||{}}catch(e){return{}}}
function grava(){try{localStorage.setItem(K2,JSON.stringify(sync))}catch(e){}}
const limpa=v=>JSON.parse(JSON.stringify(v));
// texto estável: o banco não garante a ordem das chaves
const s=v=>v===undefined?"":JSON.stringify(v,(k,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.keys(x).sort().reduce((o,i)=>(o[i]=x[i],o),{}):x);

// caderno -> lista plana de campos, para enviar só o que mudou
function plano(d){
  const o={};
  if(d.modo)o.cfg={modo:d.modo,empresa:d.empresa||"",pessoas:d.pessoas};
  if(d.cofre){const c={nome:d.cofre.nome,alvo:d.cofre.alvo,pct:d.cofre.pct,dia:d.cofre.dia};if(s(c)!==s(COFRE_PADRAO))o.cofre=c;(d.cofre.dep||[]).forEach(x=>o["dep."+x.id]=x)}
  (d.tx||[]).forEach(t=>o["tx."+t.id]=t);
  return limpa(o);
}
function planoDoc(doc){
  const o={};if(doc.cfg)o.cfg=doc.cfg;if(doc.cofre)o.cofre=doc.cofre;
  Object.entries(doc.tx||{}).forEach(([i,t])=>o["tx."+i]=t);
  Object.entries(doc.dep||{}).forEach(([i,t])=>o["dep."+i]=t);
  return o;
}
function monta(m){
  const porId=p=>Object.keys(m).filter(k=>k.startsWith(p)).sort().map(k=>limpa(m[k]));
  const c=m.cfg||{modo:null,empresa:"",pessoas:["",""]};
  const n={modo:c.modo,empresa:c.empresa,pessoas:c.pessoas.slice(),tx:porId("tx."),cofre:Object.assign({},COFRE_PADRAO,m.cofre,{dep:porId("dep.").sort((a,b)=>a.data.localeCompare(b.data))})};
  if(D.foto)n.foto=D.foto;if(D.tema)n.tema=D.tema;
  return n;
}
function vazio(){const n={pessoas:["",""],tx:[],modo:null,empresa:""};if(D.foto)n.foto=D.foto;if(D.tema)n.tema=D.tema;return n}
function pendente(){return !!sync.cad&&s(plano(D))!==s(sync.base||{})}

function envia(){
  if(!user||!sync.cad||!visto)return;
  const cur=plano(D),u={};let n=0;
  new Set([...Object.keys(cur),...Object.keys(visto)]).forEach(k=>{
    if(s(cur[k])===s(visto[k]))return;
    if(cur[k]===undefined&&(k==="cfg"||k==="cofre"))return;
    u[k]=cur[k]===undefined?firebase.firestore.FieldValue.delete():cur[k];n++;
  });
  if(n)db.collection("cadernos").doc(sync.cad).update(u).catch(e=>falha(e));
}

function escuta(){
  if(parar)parar();visto=null;
  parar=db.collection("cadernos").doc(sync.cad).onSnapshot({includeMetadataChanges:true},snap=>{
    if(!snap.exists)return;
    const remoto=planoDoc(snap.data()),base=sync.base||{},cur=plano(D),m={};
    // mantém o que mudou neste aparelho e ainda não chegou no servidor
    new Set([...Object.keys(cur),...Object.keys(remoto)]).forEach(k=>{const v=s(cur[k])!==s(base[k])?cur[k]:remoto[k];if(v!==undefined)m[k]=v});
    const confirmado=!snap.metadata.hasPendingWrites&&!snap.metadata.fromCache;
    visto=remoto;
    const antes=s(plano(D)),novo=monta(m);
    const mudou=antes!==s(plano(novo));
    D=novo;
    if(confirmado){sync.base=remoto;estado="ok"}else estado="enviando";
    sync.membros=(snap.data().membros||[]).length;sync.dono=snap.data().dono===user.uid;grava();
    try{localStorage.setItem(KEY,JSON.stringify(D))}catch(e){}
    if(D.modo&&document.getElementById("box").dataset.quiz){delete document.getElementById("box").dataset.quiz;fechar()}
    if(mudou||S.tab==="perfil"&&!digitando())render();
    envia();
  },e=>falha(e));
}
function digitando(){const a=document.activeElement;return a&&/INPUT|SELECT/.test(a.tagName)}
function falha(e){
  console.error(e);
  if(e&&e.code==="permission-denied"){if(parar)parar();parar=null;visto=null;estado="semacesso"}else estado="erro";
  if(!digitando())render();
}

async function prepara(){
  if(!user||ocupado)return;ocupado=true;
  try{
    const uref=db.collection("usuarios").doc(user.uid),u=await uref.get({source:"server"});
    if(sync.uid&&sync.uid!==user.uid){D=vazio();sync={};save()}
    sync.uid=user.uid;
    if(u.exists){
      const d=u.data();
      if(sync.cad!==d.caderno){
        if(D.tx.length&&!confirm("Esta conta já tem um caderno. Os lançamentos que estão neste aparelho serão trocados pelos da conta. Continuar?")){sync={};await auth.signOut();ocupado=false;return}
        D=vazio();sync.cad=d.caderno;sync.base={};
      }
      sync.eu=d.eu;grava();
    }else if(!convite){
      const ref=db.collection("cadernos").doc(),p=plano(D),doc={dono:user.uid,membros:[user.uid],tx:{},dep:{}};
      Object.entries(p).forEach(([k,v])=>{const i=k.indexOf(".");if(i<0)doc[k]=v;else doc[k.slice(0,i)][k.slice(i+1)]=v});
      const lote=db.batch();lote.set(ref,doc);lote.set(uref,{caderno:ref.id,eu:"p0"});await lote.commit();
      sync.cad=ref.id;sync.eu="p0";sync.base=p;grava();
    }
    if(convite){
      const c=convite;convite="";
      try{await entrarCaderno(c)}catch(e){console.error(e);alert("Não consegui entrar com esse código.")}
      if(!sync.cad){ocupado=false;return prepara()}
    }
    if(sync.cad){escuta();if(sync.aviso&&temAvisos()&&Notification.permission==="granted")registraAvisos().catch(e=>console.error(e))}
  }catch(e){falha(e)}
  ocupado=false;render();
}

async function entrarCaderno(codigo){
  const cref=db.collection("convites").doc(codigo),c=await cref.get({source:"server"});
  if(!c.exists||c.data().expira.toDate()<new Date()){alert("Esse código de convite não vale mais. Peça um novo.");return}
  const cad=c.data().caderno;
  if(cad===sync.cad){alert("Você já está neste caderno.");return}
  if(D.tx.length&&!confirm("Ao entrar no caderno do convite, você deixa de ver os lançamentos que estão aqui agora. Continuar?"))return;
  await db.collection("cadernos").doc(cad).update({membros:firebase.firestore.FieldValue.arrayUnion(user.uid),entrou:codigo});
  if(parar)parar();parar=null;visto=null;
  await db.collection("usuarios").doc(user.uid).set({caderno:cad,eu:"p1"});
  D=vazio();sync={uid:user.uid,cad,eu:"p1",base:{}};grava();save();S.pessoa="casal";
  fechar();
  cref.delete().catch(()=>{});
  alert("Pronto! Agora vocês veem o mesmo caderno.");
}

function sheet(h){const b=document.getElementById("box");delete b.dataset.quiz;b.innerHTML=h;document.getElementById("sheet").classList.add("on")}
const val=i=>document.getElementById(i).value.trim();
function voltaInicio(){fechar();if(!D.modo)quiz(1)}

function telaConta(modo){
  if(!auth){alert("Sem internet. Conecte e abra o app de novo.");return}
  const novo=modo==="criar";
  sheet(`<h3>${novo?"Criar minha conta":"Entrar"}</h3>
  <form onsubmit="nuvem.${novo?"criar":"entrar"}();return false">
  <label>E-mail</label><input id="ae" type="email" autocomplete="email" autocapitalize="none">
  <label>Senha${novo?" (mínimo 6 letras ou números)":""}</label><input id="as" type="password" autocomplete="${novo?"new-password":"current-password"}">
  <label>Código do convite (só se você foi convidado)</label><input id="ac" autocapitalize="characters" value="${esc(convite)}">
  <button class="btn" type="submit">${novo?"Criar conta":"Entrar"}</button></form>
  <button class="btn g" onclick="nuvem.tela('${novo?"entrar":"criar"}')">${novo?"Já tenho conta":"Quero criar uma conta"}</button>
  ${novo?"":'<button class="btn g" onclick="nuvem.esqueci()">Esqueci a senha</button>'}
  <button class="btn g" onclick="nuvem.voltar()">Voltar</button>`);
}
const ERROS={"auth/invalid-email":"Esse e-mail não parece certo.","auth/missing-password":"Escreva a senha.","auth/weak-password":"A senha precisa ter pelo menos 6 caracteres.","auth/email-already-in-use":"Esse e-mail já tem conta. Toque em \"Já tenho conta\".","auth/invalid-credential":"E-mail ou senha errados.","auth/wrong-password":"E-mail ou senha errados.","auth/user-not-found":"E-mail ou senha errados.","auth/too-many-requests":"Muitas tentativas. Espere alguns minutos.","auth/network-request-failed":"Sem internet. Tente de novo."};
const erro=e=>alert(ERROS[e.code]||"Não deu certo. Tente de novo.");
async function acessa(fn){
  const e=val("ae"),p=document.getElementById("as").value;convite=val("ac").toUpperCase().replace(/\s/g,"");
  if(!e||!p){alert("Escreva o e-mail e a senha.");return}
  try{await auth[fn](e,p);voltaInicio()}catch(x){erro(x)}
}

async function convidar(){
  try{
    const A="ABCDEFGHJKLMNPQRSTUVWXYZ23456789",r=crypto.getRandomValues(new Uint8Array(10));
    const codigo=[...r].map(x=>A[x%32]).join("");
    await db.collection("convites").doc(codigo).set({caderno:sync.cad,criadoPor:user.uid,expira:firebase.firestore.Timestamp.fromDate(new Date(Date.now()+7*864e5))});
    const link=location.origin+location.pathname+"?convite="+codigo;
    window.nuvemTexto=`Entre no meu caderno do FinanCerto.\n1) Abra: ${link}\n2) Crie sua conta\n3) Código do convite: ${codigo}`;
    sheet(`<h3>Convite pronto</h3><p class="mut">Vale por 7 dias e só funciona uma vez.</p><div class="sug"><b style="letter-spacing:3px">${codigo}</b></div>
    <button class="btn" onclick="nuvem.compartilhar()">Enviar convite</button><button class="btn g" onclick="fechar()">Fechar</button>`);
  }catch(e){console.error(e);alert("Não consegui criar o convite. Confira a internet.")}
}
async function compartilhar(){
  try{if(navigator.share)await navigator.share({text:window.nuvemTexto});else{await navigator.clipboard.writeText(window.nuvemTexto);alert("Convite copiado. Cole no WhatsApp.")}}catch(e){}
}
function digitarCodigo(){sheet(`<h3>Tenho um convite</h3><label>Código do convite</label><input id="ac" autocapitalize="characters"><button class="btn" onclick="nuvem.usarCodigo()">Entrar no caderno</button><button class="btn g" onclick="fechar()">Cancelar</button>`)}
async function usarCodigo(){const c=val("ac").toUpperCase().replace(/\s/g,"");if(!c)return;try{await entrarCaderno(c);if(sync.cad){fechar();escuta();render()}}catch(e){console.error(e);alert("Não consegui entrar com esse código.")}}
async function removerConvidados(){
  if(!confirm("Tirar o acesso de todas as pessoas convidadas? Elas deixam de ver este caderno."))return;
  try{await db.collection("cadernos").doc(sync.cad).update({membros:[user.uid]});alert("Acesso removido.")}catch(e){console.error(e);alert("Não consegui remover.")}
}
// avisos no celular: guarda o "endereço" deste aparelho na conta
const temAvisos=()=>"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;
async function aparelho(){
  const reg=await navigator.serviceWorker.ready;
  let a=await reg.pushManager.getSubscription();
  if(!a){const b=atob(CHAVE_AVISOS.replace(/-/g,"+").replace(/_/g,"/")+"=");a=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(b,c=>c.charCodeAt(0))})}
  const h=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(a.endpoint));
  return{a,id:[...new Uint8Array(h)].slice(0,10).map(x=>x.toString(16).padStart(2,"0")).join("")};
}
async function registraAvisos(){
  const {a,id}=await aparelho();
  await db.collection("usuarios").doc(user.uid).update({["avisos."+id]:limpa(a.toJSON())});
  sync.aviso=true;grava();
}
async function ativarAvisos(){
  try{
    const p=await Notification.requestPermission();
    if(p!=="granted"){alert("Os avisos estão bloqueados. No iPhone, abra Ajustes > Notificações > FinanCerto e permita.");return}
    await registraAvisos();render();alert("Pronto! Este celular vai receber os avisos.");
  }catch(e){console.error(e);alert("Não consegui ativar os avisos. Confira a internet e tente de novo.")}
}
async function desligaAvisos(){
  try{if(!temAvisos()||!sync.aviso)return;const {a,id}=await aparelho();
    await db.collection("usuarios").doc(user.uid).update({["avisos."+id]:firebase.firestore.FieldValue.delete()});await a.unsubscribe()}catch(e){console.error(e)}
}
function cardAvisos(){
  const t='<div class="card"><h3>Avisos no celular</h3><p class="mut" style="margin:0">Contas a pagar: avisa 5 dias antes, 3 dias antes e no dia, por volta das 8h.</p>';
  if(!temAvisos())return t+'<div class="warn" style="margin:12px 0 0">No iPhone, abra o app pelo <b>ícone da tela inicial</b> para ativar.</div></div>';
  if(Notification.permission==="granted"&&sync.aviso)return t+'<p style="margin:12px 0 0;font-weight:700">✅ Avisos ativados neste celular</p></div>';
  return t+'<button class="btn" onclick="nuvem.avisos()">Ativar avisos</button></div>';
}
async function sair(){
  if(estado!=="semacesso"&&pendente()){alert("Ainda há mudanças sem enviar. Conecte na internet, espere aparecer \"Tudo salvo\" e tente de novo.");return}
  if(!confirm("Sair da conta? Os lançamentos continuam guardados na sua conta e somem deste aparelho até você entrar de novo."))return;
  await desligaAvisos();
  if(parar)parar();parar=null;visto=null;
  D=vazio();sync={};grava();save();await auth.signOut();S.pessoa="casal";render();quiz(1);
}
// quem perdeu o acesso começa um caderno próprio e vazio
async function recomecar(){
  try{await db.collection("usuarios").doc(user.uid).delete();D=vazio();sync={uid:user.uid};grava();save();estado="";ocupado=false;await prepara();if(!D.modo)quiz(1)}catch(e){console.error(e);alert("Não consegui. Confira a internet.")}
}

window.nuvemEu=()=>sync.eu==="p1"&&D.modo==="casal"?1:0;
window.nuvemLogado=()=>!!sync.cad;
window.nuvemEnvia=envia;
window.nuvemCard=function(){
  if(!user)return`<div class="card"><h3>Minha conta</h3><p class="mut" style="margin:0">Entre para guardar seus dados na conta e dividir o caderno com outra pessoa.</p><button class="btn" onclick="nuvem.tela('criar')">Criar minha conta</button><button class="btn g" onclick="nuvem.tela('entrar')">Já tenho conta</button></div>`;
  if(estado==="semacesso")return`<div class="card"><h3>Minha conta</h3><div class="warn">Você não tem mais acesso a este caderno.</div><button class="btn" onclick="nuvem.recomecar()">Começar meu caderno</button><button class="btn g" onclick="nuvem.codigo()">Tenho um convite</button><button class="btn g" onclick="nuvem.sair()">Sair da conta</button></div>`;
  const st=estado==="ok"?"✅ Tudo salvo":estado==="erro"?"⚠️ Sem conexão com a conta":"⏳ Sincronizando...";
  return`<div class="card"><h3>Minha conta</h3><b style="word-break:break-all">${esc(user.email)}</b><p class="mut">${st}${sync.membros>1?" · caderno com "+sync.membros+" pessoas":""}</p>
  <button class="btn" onclick="nuvem.convidar()">Convidar pessoa</button><button class="btn g" onclick="nuvem.codigo()">Tenho um convite</button>
  ${sync.dono&&sync.membros>1?'<button class="btn r" onclick="nuvem.remover()">Remover convidados</button>':""}<button class="btn g" onclick="nuvem.sair()">Sair da conta</button></div>${cardAvisos()}`;
};
window.nuvem={tela:telaConta,voltar:voltaInicio,criar:()=>acessa("createUserWithEmailAndPassword"),entrar:()=>acessa("signInWithEmailAndPassword"),
  esqueci:async()=>{const e=val("ae");if(!e){alert("Escreva o seu e-mail e toque de novo em \"Esqueci a senha\".");return}try{await auth.sendPasswordResetEmail(e);alert("Se esse e-mail tiver conta, chega uma mensagem para criar outra senha. Olhe também o spam.")}catch(x){erro(x)}},
  convidar,compartilhar,codigo:digitarCodigo,usarCodigo,remover:removerConvidados,sair,recomecar,avisos:ativarAvisos};

if(window.firebase){
  firebase.initializeApp(CFG);auth=firebase.auth();db=firebase.firestore();auth.languageCode="pt-BR";
  auth.onAuthStateChanged(u=>{user=u;ocupado=false;if(u){estado="";prepara()}else{if(parar)parar();parar=null;visto=null}render()});
  window.addEventListener("online",()=>{if(user&&!parar){ocupado=false;prepara()}});
  if(convite&&!sync.cad)telaConta("criar");
}
})();
