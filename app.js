(() => {
const CFG = window.SOL_CONFIG || {};
const PLANES = [["3 veces por semana","precio_3"],["4 veces por semana","precio_4"],["5 veces por semana","precio_5"]];
const GYM = CFG.GYM_NOMBRE || "Sol Trainer";
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2,"0");
const iso = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parse = s => { const [y,m,d] = s.split("-").map(Number); return new Date(y, m-1, d); };
let TODAY = iso(new Date());
const addMonths = (s, n) => { const d = parse(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth()+n); const last = new Date(d.getFullYear(), d.getMonth()+1, 0).getDate(); d.setDate(Math.min(day,last)); return iso(d); };
// Los "created_at" vienen en hora universal: a la noche ya marcan el día siguiente. Se pasan al día de Argentina.
const diaAR = ts => new Intl.DateTimeFormat("en-CA", { timeZone:"America/Argentina/Buenos_Aires", year:"numeric", month:"2-digit", day:"2-digit" }).format(new Date(ts));
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
const money = n => new Intl.NumberFormat("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:0}).format(n||0);
const fdate = s => s ? parse(s).toLocaleDateString("es-AR",{day:"numeric",month:"short"}) : "—";
const fdateLong = s => s ? parse(s).toLocaleDateString("es-AR",{weekday:"long",day:"numeric",month:"long"}) : "";
const initials = n => (n||"?").split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join("");
const fotoPerfil = id => `${id}/perfil/foto.jpg`;
const avatar = (a, grande) => `<div class="avatar${grande?" grande":""}">${esc(initials(a.nombre))}${a.id?`<img data-foto="${esc(fotoPerfil(a.id))}" alt="">`:""}</div>`;
const LINK_ERROR = /[#&?]error(_code|_description)?=/.test(location.hash + location.search);
const RECOVERY = /type=recovery/.test(location.hash);
const APP_URL = location.origin + location.pathname.replace(/index\.html$/, "");
$("#today").textContent = fdateLong(TODAY);

if (!window.supabase || !CFG.SUPABASE_URL || CFG.SUPABASE_URL.includes("TU-PROYECTO")) {
  $("#view").innerHTML = `<div class="notice err">Falta configurar la conexión con la base de datos (archivo config.js).</div>`;
  return;
}
// El permiso de entrada (token) dura una hora y supabase-js lo renueva mirando el reloj del celular. Si el reloj está
// atrasado lo cree vigente y el servidor lo rechaza: en ese caso se renueva igual y se repite el pedido una sola vez.
let renovando = null, ultimoToken = null;
function renovarToken(){
  if (!renovando) renovando = sb.auth.refreshSession()
    .then(({ data }) => (ultimoToken = (data.session && data.session.access_token) || null), () => null)
    .finally(() => { renovando = null; });
  return renovando;
}
async function tokenVencido(r){
  if (r.status === 401) return true;
  if (r.status !== 400 && r.status !== 403) return false; // Storage avisa el vencimiento con 400 o 403
  return /jwt expired|"?exp\\?"? claim/i.test(await r.clone().text().catch(() => ""));
}
async function fetchConSesion(url, opts){
  const r = await fetch(url, opts);
  const h = new Headers(opts && opts.headers), usado = (h.get("Authorization") || "").replace(/^Bearer /, "");
  if (String(url).includes("/auth/v1/") || usado.split(".").length !== 3 || !(await tokenVencido(r))) return r;
  const nuevo = ultimoToken && ultimoToken !== usado ? ultimoToken : await renovarToken();
  if (!nuevo) return r;
  h.set("Authorization", `Bearer ${nuevo}`);
  return fetch(url, { ...opts, headers: h });
}
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { global: { fetch: fetchConSesion } });

const S = { medic:[], cargas:[], biblio:[], fotos:[], modelos:[], avisos:[], fotoUrl:{}, progEj:{}, progMed:{}, progPose:{}, config:{}, role:null, alumnos:new Map(), pagos:[], asist:new Map(), filter:"todos", q:"", draft:null, editRutina:false, asistFecha:null, ficha:null };

function estado(a){
  if (a.activo === false) return {k:"off", t: a.inactivo_deuda ? "Inactivo por falta de pago" : "Inactivo", d:null};
  if (!a.vence) return {k:"bad", t:"Sin pagos", d:null};
  const d = daysBetween(TODAY, a.vence);
  if (d < 0) return {k:"bad", t:`Vencido hace ${-d} d`, d};
  if (d <= 5) return {k:"warn", t: d===0 ? "Vence hoy" : `Vence en ${d} d`, d};
  return {k:"ok", t:"Al día", d};
}
const pendientes = () => [...S.alumnos.values()].filter(a => a.pendiente).sort((x,y)=>(x.created_at||"").localeCompare(y.created_at||""));
const activos = () => [...S.alumnos.values()].filter(a => a.activo !== false && !a.pendiente).sort((x,y)=>x.nombre.localeCompare(y.nombre,"es"));

const fraseHoy = () => { const t = window.SOL_FRASE_DEL_DIA && window.SOL_FRASE_DEL_DIA(TODAY); return t ? `<div class="frase"><small>Frase del día</small><p>${esc(t)}</p></div>` : ""; };
const TIPO_TIP = { t: ["🏋️", "Técnica"], n: ["🥗", "Nutrición"], h: ["💡", "Hábitos"] };
const tipHoy = () => { const x = window.SOL_TIP_DEL_DIA && window.SOL_TIP_DEL_DIA(TODAY); if (!x) return ""; const [ic, nom] = TIPO_TIP[x[0]] || TIPO_TIP.h;
  return `<div class="tip"><span class="tip-ic" aria-hidden="true">${ic}</span><div><small>Tip del día · ${nom}</small><p>${esc(x[1])}</p></div></div>`; };
function toast(msg){ const t = document.createElement("div"); t.className="toast"; t.textContent=msg; document.body.appendChild(t); setTimeout(()=>t.remove(),2600); }
async function copy(text){ try{ await navigator.clipboard.writeText(text); toast("Copiado"); }catch{ openSheet("Copiá el texto", `<textarea id="cp" style="min-height:180px">${esc(text)}</textarea>`); setTimeout(()=>{const c=$("#cp"); c&&c.select();},50); } }
// Celular argentino como lo pide WhatsApp: 549 + característica + número (sin 0 ni 15).
function telAR(tel){
  let d = (tel||"").replace(/\D/g,"").replace(/^00/,""); if (!d) return "";
  if (d.startsWith("54") && d.length >= 12) d = d.slice(2);
  else if (/^\s*(\+|00)/.test(tel)) return d; // número de otro país
  d = d.replace(/^0/,""); if (d.length === 11 && d[0] === "9") d = d.slice(1); d = d.replace(/^0/,"");
  if (d.length === 12) d = d.replace(/^(11|[23]\d{2}|[23]\d{3})15/, "$1");
  return "549" + d;
}
function waLink(tel, text){ const d = telAR(tel); if (!d) return null; return `https://wa.me/${d}?text=${encodeURIComponent(text)}`; }
const errMsg = e => (e && (e.message || e.error_description)) || "error desconocido";

// Pantalla de error con salida: explica qué revisar y deja volver a intentar.
function errorCarga(donde, e, reintentar){
  const m = errMsg(e), vencida = /jwt|token|claim/i.test(m), red = /fetch|network|load failed/i.test(m);
  const txt = vencida ? "No pudimos renovar tu sesión. Fijate que la fecha y la hora del celular estén en automático y que tengas internet, y volvé a intentar."
    : red ? "No pudimos conectar. Revisá tu conexión a internet y volvé a intentar."
    : `No pudimos cargar los datos: ${esc(m)}`;
  $(donde).innerHTML = `<div class="notice err" style="margin-top:16px"><span>${txt}</span><button class="btn" id="reintentar">Reintentar</button></div>`;
  $("#reintentar").onclick = async ev => { ev.target.disabled = true; ev.target.textContent = "Conectando…"; try { await reintentar(); } catch (x) { errorCarga(donde, x, reintentar); } };
}

const recargar = () => S.role==="admin" ? cargarAdmin() : cargarAlumno();
let guardando = false; // evita que un doble toque registre dos veces lo mismo (por ejemplo, un pago)
async function run(fn, okMsg){
  if (guardando) return false;
  guardando = true;
  try { const r = await fn(); if (r && r.error) throw r.error; if (okMsg) toast(okMsg); await recargar(); return true; }
  catch(e){ toast("No se pudo guardar: " + errMsg(e)); return false; }
  finally { guardando = false; }
}

/* ---------- Sheet ---------- */
function openSheet(title, body, onMount){
  $("#sheet-root").innerHTML = `<div class="sheet-bg" id="sbg"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="sheet-head"><h3>${esc(title)}</h3><button class="btn sm" id="sclose">Cerrar</button></div>${body}</div></div>`;
  $("#sclose").onclick = closeSheet;
  $("#sbg").addEventListener("click", e => { if (e.target.id==="sbg") closeSheet(); });
  onMount && onMount();
}
function closeSheet(){ $("#sheet-root").innerHTML=""; }
document.addEventListener("keydown", e => { if (e.key==="Escape") closeSheet(); });

/* =================== Archivos =================== */
const TIPOS = { dieta:"Dieta", rutina:"Rutina", otro:"Otro" };
const kb = n => n > 1048576 ? (n/1048576).toFixed(1)+" MB" : Math.max(1,Math.round(n/1024))+" KB";
function archivosLista(lista, admin){
  if (!lista.length) return `<div class="empty">${admin ? "Todavía no subiste archivos para este alumno." : "Tu profe todavía no te subió archivos."}</div>`;
  return lista.map(f => `<div class="row"><div class="avatar" style="font-size:12px">${f.tipo==="dieta"?"DIE":f.tipo==="rutina"?"RUT":"DOC"}</div><div class="main"><div class="name">${esc(f.nombre)}</div><div class="muted small">${!admin && daysBetween(diaAR(f.created_at), TODAY) <= 7 ? '<span class="pill ok">Nuevo</span> ' : ""}${esc(TIPOS[f.tipo]||"Otro")} · ${fdate(diaAR(f.created_at))}${f.tamano?` · ${kb(f.tamano)}`:""}</div></div><div class="actions"><button class="btn sm" data-abrir="${esc(f.path)}">Abrir</button>${admin?`<button class="btn sm danger" data-act="arch-del" data-id="${esc(f.id)}" aria-label="Borrar archivo">✕</button>`:""}</div></div>`).join("");
}
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-abrir]"); if (!b) return;
  const w = window.open("", "_blank");
  const { data, error } = await sb.storage.from("archivos").createSignedUrl(b.dataset.abrir, 3600);
  if (error || !data) { if (w) w.close(); return toast("No se pudo abrir el archivo"); }
  if (w) w.location.href = data.signedUrl; else location.href = data.signedUrl;
});
async function subirArchivo(alumnoId){
  const input = $("#arch-file"), tipo = $("#arch-tipo").value;
  const files = [...(input.files||[])]; if (!files.length) return toast("Elegí un archivo primero");
  const btn = $("#arch-subir"); btn.disabled = true; btn.textContent = "Subiendo…";
  let ok = 0;
  for (const f of files) {
    if (f.size > 20*1048576) { toast(`${f.name} pesa más de 20 MB`); continue; }
    const limpio = f.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^A-Za-z0-9._-]+/g,"_");
    const path = `${alumnoId}/${Date.now()}-${limpio}`;
    const up = await sb.storage.from("archivos").upload(path, f, { contentType: f.type || undefined });
    if (up.error) { toast("No se pudo subir: " + errMsg(up.error)); continue; }
    const ins = await sb.from("archivos").insert({ alumno_id:alumnoId, tipo, nombre:f.name, path, tamano:f.size }).select("id").single();
    if (!ins.error) sb.functions.invoke("avisos-cuota", { body:{ archivo_id: ins.data.id } }).catch(() => {}); // notificación al alumno
    if (ins.error) { await sb.storage.from("archivos").remove([path]); toast("No se pudo guardar: " + errMsg(ins.error)); continue; }
    ok++;
  }
  if (ok) toast((ok===1 ? "Archivo subido" : `${ok} archivos subidos`) + ". Le avisamos al alumno.");
  eligiendoArchivo = 0;
  await cargarAdmin();
}

/* =================== Cuestionario de salud =================== */
// Cada respuesta: false = No; texto (puede ser "") = Sí, con el detalle que escribió.
const SALUD = [
  ["lesiones","Lesión","¿Tenés o tuviste alguna lesión o dolor? (rodilla, espalda, hombro…)","¿Cuál y dónde?"],
  ["cirugias","Cirugía","¿Te operaron de algo?","¿De qué y cuándo?"],
  ["corazon","Corazón","¿Tenés algún problema del corazón?","¿Cuál?"],
  ["presion","Presión","¿Tenés presión alta o baja?","¿Alta o baja? ¿Tomás algo?"],
  ["respira","Respiratorio","¿Tenés asma u otro problema respiratorio?","Contanos"],
  ["diabetes","Diabetes","¿Tenés diabetes?","¿De qué tipo? ¿Usás insulina?"],
  ["mareos","Mareos o desmayos","¿Alguna vez te mareaste, desmayaste o te faltó mucho el aire haciendo ejercicio?","¿Cuándo pasó?"],
  ["medicacion","Medicación","¿Tomás alguna medicación de forma habitual?","¿Cuál?"],
  ["embarazo","Embarazo","¿Estás embarazada o tuviste un parto hace poco?","¿De cuántos meses o hace cuánto?"],
  ["otra","Otra condición","¿Hay alguna otra condición de salud que el profe tenga que saber?","Contanos"]
];
function saludCampos(prev){
  const r = (prev && prev.r) || {};
  return `<div class="sq-list">${SALUD.map(([k,,preg,ph])=>{ const v = r[k]; const si = typeof v==="string", no = v===false;
    return `<div class="sq"><div class="sq-q">${esc(preg)}</div>
      <div class="sq-op"><label><input type="radio" name="sq-${k}" value="no" required ${no?"checked":""}> No</label><label><input type="radio" name="sq-${k}" value="si" ${si?"checked":""}> Sí</label></div>
      <input class="sq-det" id="sq-d-${k}" placeholder="${esc(ph)}" maxlength="200" value="${si?esc(v):""}" ${si?"":"hidden"}></div>`; }).join("")}</div>`;
}
function leerSalud(root){
  const r = {};
  for (const [k] of SALUD) {
    const v = root.querySelector(`input[name="sq-${k}"]:checked`);
    if (!v) return null;
    r[k] = v.value==="si" ? (root.querySelector(`#sq-d-${k}`).value.trim()) : false;
  }
  return { fecha:TODAY, r };
}
document.addEventListener("change", e => {
  const t = e.target; if (!t.name || !t.name.startsWith("sq-")) return;
  const d = document.getElementById("sq-d-" + t.name.slice(3)); if (!d) return;
  d.hidden = t.value !== "si"; if (!d.hidden) d.focus();
});
const saludMarcas = a => (a && a.salud && a.salud.r) ? SALUD.filter(([k])=>typeof a.salud.r[k]==="string").map(([k,corto])=>[corto, a.salud.r[k]]) : [];
// Cartelito rojo para listas: solo si declaró algo.
function saludPill(a){
  const m = saludMarcas(a); if (!m.length) return "";
  return `<span class="pill bad salud-pill" title="${esc(m.map(([c,d])=>d?`${c}: ${d}`:c).join(" · "))}">⚠️ Salud: ${esc(m.map(x=>x[0]).join(", "))}</span>`;
}
function saludCard(a, admin){
  const m = saludMarcas(a);
  const btn = admin ? `<button class="linkbtn small" data-act="salud-editar" data-id="${esc(a.id)}">${a.salud?"Editar":"Completar acá"}</button>` : "";
  if (!a.salud) return `<div class="card small salud-card"><b>Cuestionario de salud</b> ${btn}<div class="muted" style="margin-top:4px">Todavía no lo completó. ${a.email?"Se lo pedimos la próxima vez que abra la app.":"Como no usa la app, podés completarlo vos con lo que te cuente."}</div></div>`;
  if (!m.length) return `<div class="card small salud-card"><b>Cuestionario de salud</b> ${btn}<div style="margin-top:4px">✅ No declaró ninguna condición.<span class="muted"> Respondido el ${fdate(a.salud.fecha)}.</span></div></div>`;
  return `<div class="card small salud-card alerta"><b>⚠️ A tener en cuenta (salud)</b> ${btn}
    <ul>${m.map(([c,d])=>`<li><b>${esc(c)}</b>${d?`: ${esc(d)}`:""}</li>`).join("")}</ul><div class="muted">Respondido el ${fdate(a.salud.fecha)}.</div></div>`;
}
function saludFormAdmin(a){
  openSheet("Cuestionario de salud", `<form id="fsq" class="stack"><p class="small muted" style="margin:0">De ${esc(a.nombre)}. Marcá lo que te contó.</p>${saludCampos(a.salud)}<button class="btn primary" type="submit" style="justify-content:center">Guardar</button></form>`, () => {
    $("#fsq").onsubmit = async e => { e.preventDefault(); const salud = leerSalud(e.target); if (!salud) return toast("Respondé todas las preguntas");
      if (await guardar("alumnos", { salud }, a.id)) { closeSheet(); await cargarAdmin(); } };
  });
}
async function guardarSaludAlumno(form, btn){
  const salud = leerSalud(form); if (!salud) return toast("Respondé todas las preguntas");
  btn.disabled = true;
  const { error } = await sb.rpc("guardar_salud", { p: salud });
  btn.disabled = false;
  if (error) return toast("No se pudo guardar: " + errMsg(error));
  closeSheet(); toast("¡Gracias! Se lo pasamos al profe."); cargarAlumno();
}
const SALUD_INTRO = `Es para que el profe pueda cuidarte y armar tu rutina según cómo estás. Las respuestas las ve solo el profe.`;

/* =================== LOGIN =================== */
function vLogin(modo = "entrar", aviso = ""){
  if (window.Crono) Crono.mostrar(false);
  $("#top").hidden = true; $("#tabs").hidden = true;
  const titulos = { entrar:"Ingresar", crear:"Crear cuenta", olvido:"Recuperar contraseña", nueva:"Elegí una contraseña nueva" };
  $("#view").innerHTML = `<form class="login card" id="flog">
    <div class="brand"><img src="icons/logo.png" alt="Logo Sol Trainer"><div>Sol <span>Trainer</span></div></div>
    <div class="sub">${esc(titulos[modo])}</div>
    ${aviso ? `<div class="notice">${aviso}</div>` : ""}
    ${modo==="crear" ? `<label class="f">Nombre y apellido<input id="l-nombre" autocomplete="name" required></label>
    <label class="f">Teléfono (WhatsApp)<input id="l-tel" inputmode="tel" autocomplete="tel" placeholder="11 2345 6789" required></label>
    <label class="f">Objetivo<input id="l-obj" placeholder="Hipertrofia, bajar peso…"></label>
    <label class="f">Fecha de nacimiento<input id="l-nac" type="date"></label>
    <label class="f">Plan<select id="l-plan">${PLANES.map(x=>`<option>${esc(x[0])}</option>`).join("")}</select></label>
    <div class="small muted" id="l-cuota"></div>
    <label class="f">¿Cómo vas a pagar la cuota?<select id="l-medio"><option>Efectivo</option><option>Transferencia</option></select></label>
    <div class="sq-box"><b>Cuestionario de salud</b><p class="small muted" style="margin:2px 0 8px">${SALUD_INTRO}</p>${saludCampos()}</div>` : ""}
    ${modo!=="nueva" ? `<label class="f">Email<input id="l-email" type="email" autocomplete="email" required></label>` : ""}
    ${modo!=="olvido" ? `<label class="f">Contraseña<input id="l-pass" type="password" minlength="6" autocomplete="${modo==="entrar"?"current-password":"new-password"}" required></label>` : ""}
    <button class="btn primary" type="submit" style="justify-content:center">${esc(titulos[modo])}</button>
    <div class="small muted" style="text-align:center;display:flex;flex-direction:column;gap:6px">
      ${modo==="entrar" ? `<span>¿Primera vez? <button type="button" class="linkbtn" data-m="crear">Crear cuenta</button></span><button type="button" class="linkbtn" data-m="olvido">Me olvidé la contraseña</button>` : modo!=="nueva" ? `<button type="button" class="linkbtn" data-m="entrar">Volver a ingresar</button>` : ""}
    </div>
    ${modo==="crear" ? `<p class="small muted" style="margin:0">Con estos datos queda hecha tu ficha. El profe confirma tu registro y tu primer pago, y ya ves tu rutina y tu cuota.</p>` : ""}
  </form>`;
  document.querySelectorAll("[data-m]").forEach(b => b.onclick = () => vLogin(b.dataset.m));
  if (modo==="crear") {
    let precios = null;
    const verCuota = () => { const x = PLANES.find(x=>x[0]===$("#l-plan").value); const v = precios && x && precios[x[1]]; $("#l-cuota").innerHTML = v ? `Cuota mensual: <b>${money(v)}</b>` : ""; };
    $("#l-plan").onchange = verCuota;
    sb.rpc("precios").then(({ data }) => { precios = data; verCuota(); }, () => {});
  }
  $("#flog").onsubmit = async e => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
    const email = $("#l-email")?.value.trim(), password = $("#l-pass")?.value;
    let r;
    if (modo==="entrar") r = await sb.auth.signInWithPassword({ email, password });
    else if (modo==="crear") r = await sb.auth.signUp({ email, password, options:{ emailRedirectTo: APP_URL, data:{ nombre:$("#l-nombre").value.trim(), telefono:$("#l-tel").value.trim(), plan:$("#l-plan").value, nacimiento:$("#l-nac").value||null, objetivo:$("#l-obj").value.trim(), salud:leerSalud($("#flog")), medio:$("#l-medio").value } } });
    else if (modo==="olvido") r = await sb.auth.resetPasswordForEmail(email, { redirectTo: APP_URL });
    else r = await sb.auth.updateUser({ password });
    btn.disabled = false;
    if (r.error) {
      if (/not confirmed/i.test(r.error.message)) { vLogin("entrar", `Todavía no confirmaste tu email. Buscá el mail de Sol Trainer (también en spam o promociones) y tocá el link.<br><button type="button" class="linkbtn" id="reenviar">Mandarme el mail de nuevo</button>`); return reenvioListo(email); }
      // Se muestra arriba del formulario sin borrar lo que ya escribió (datos y cuestionario).
      const f = $("#flog"), sub = f.querySelector(".sub"); let n = f.querySelector(".notice"); if (!n) { n = document.createElement("div"); sub.after(n); }
      n.className = "notice err"; n.textContent = errorAuth(r.error.message); n.scrollIntoView({ block:"center" }); return;
    }
    // Si el email ya tenía cuenta, Supabase responde "ok" pero no manda ningún mail.
    if (modo==="crear" && r.data.user && Array.isArray(r.data.user.identities) && !r.data.user.identities.length) { vLogin("entrar", "Ese email ya tiene una cuenta. Ingresá con tu contraseña o tocá <b>Me olvidé la contraseña</b>."); $("#l-email").value = email; return; }
    if (modo==="crear" && !r.data.session) { vLogin("entrar", `Te mandamos un email para confirmar la cuenta. Tocá el link y después ingresá acá. Si no te llega, mirá en spam.<br><button type="button" class="linkbtn" id="reenviar">No me llegó, mandarlo de nuevo</button>`); return reenvioListo(email); }
    if (modo==="olvido") return vLogin("entrar", "Si ese email tiene cuenta, te llegó un link para elegir una contraseña nueva.");
    if (modo==="nueva") toast("Contraseña actualizada");
    iniciar();
  };
}

// Mensajes de Supabase en castellano.
function errorAuth(m){
  m = String(m||"");
  if (/Invalid login/i.test(m)) return "Email o contraseña incorrectos.";
  if (/already registered|already been registered/i.test(m)) return "Ese email ya tiene una cuenta. Ingresá o tocá \"Me olvidé la contraseña\".";
  if (/rate limit|only request this after|too many/i.test(m)) return "Hiciste muchos intentos seguidos. Esperá un minuto y probá de nuevo.";
  if (/at least 6|password should/i.test(m)) return "La contraseña tiene que tener al menos 6 caracteres.";
  if (/should be different/i.test(m)) return "La contraseña nueva tiene que ser distinta de la anterior.";
  if (/invalid format|valid email|Unable to validate email/i.test(m)) return "Revisá el email, parece que está mal escrito.";
  if (/expired|invalid.*(link|token)|otp/i.test(m)) return "El link ya venció. Pedí uno nuevo.";
  if (/fetch|network/i.test(m)) return "No hay conexión. Revisá internet y probá de nuevo.";
  return m;
}
function reenvioListo(email){
  const b = $("#reenviar"); if ($("#l-email")) $("#l-email").value = email || ""; if (!b) return;
  b.onclick = async () => {
    const em = ($("#l-email") && $("#l-email").value.trim()) || email; if (!em) return toast("Escribí tu email");
    b.disabled = true;
    const { error } = await sb.auth.resend({ type:"signup", email:em, options:{ emailRedirectTo: APP_URL } });
    b.disabled = false;
    toast(error ? errorAuth(error.message) : "Listo, te lo mandamos de nuevo. Mirá también en spam.");
  };
}

/* =================== Datos para transferir =================== */
async function cargarConfig(){ const { data } = await sb.from("config").select("*").eq("id",1).maybeSingle(); S.config = data || {}; }
function comoPagar(f){
  const c = S.config || {};
  if (!c.alias && !c.cvu) return "";
  const aviso = c.whatsapp ? waLink(c.whatsapp, `Hola! Soy ${f.nombre}. Te transferí la cuota, te adjunto el comprobante. Cuota de ${GYM}.`) : null;
  return `<div class="card stack" style="margin-top:10px"><b>Cómo pagar tu cuota</b>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><div style="min-width:0"><div class="small muted">Alias para transferir</div><div style="font-family:var(--font-display);font-size:24px;font-weight:700;word-break:break-all">${esc(c.alias||"")}</div>${c.banco?`<div class="small"><b>${esc(c.banco)}</b></div>`:""}${c.titular?`<div class="small muted">A nombre de ${esc(c.titular)}</div>`:""}${c.cvu?`<div class="small muted num">CVU/CBU ${esc(c.cvu)}</div>`:""}</div>
    ${c.alias?`<button class="btn" id="copiar-alias">Copiar alias</button>`:""}</div>
    ${c.nota?`<div class="small">${esc(c.nota)}</div>`:""}
    ${c.whatsapp?`<div class="notice" style="margin-top:0"><span><b>Importante:</b> al pagar, enviá el comprobante por WhatsApp al <b class="num">${esc(c.whatsapp)}</b>.</span></div>`:""}
    ${aviso?`<a class="btn primary" href="${esc(aviso)}" target="_blank" rel="noopener" style="justify-content:center">Enviar comprobante por WhatsApp</a>`:""}
    <span class="small muted">Cuando el profe confirma tu pago, tu cuota se actualiza acá.</span></div>`;
}

/* =================== VISTA DEL ALUMNO =================== */
async function cargarAlumno(){
  const [{ data, error }, arch, ap] = await Promise.all([sb.rpc("mi_ficha"), sb.from("archivos").select("*").order("created_at",{ascending:false}), sb.from("avisos_pago").select("*").order("created_at",{ascending:false}).limit(1), cargarConfig(), cargarExtras()]);
  S.misArchivos = arch.data || []; S.miAvisoPago = (ap.data || [])[0] || null;
  if (error) return errorCarga("#view", error, cargarAlumno);
  S.ficha = data; renderAlumno();
}
function renderAlumno(){
  $("#top").hidden = false; $("#tabs").hidden = true;
  const f = S.ficha;
  if (window.Crono && (!f || f.pendiente)) Crono.mostrar(false);
  if (!f) { $("#view").innerHTML = `<div class="card" style="margin-top:16px"><h3>Tu cuenta está lista</h3><p>Todavía no está asociada a tu ficha del gimnasio. Pedile al profe que cargue este email en tu ficha:</p><p><b>${esc(S.email)}</b></p><button class="btn" id="reint">Ya me agregó, volver a cargar</button></div>`; $("#reint").onclick = cargarAlumno; return; }
  if (!f.salud) {
    if (window.Crono) Crono.mostrar(false);
    $("#view").innerHTML = `<form class="card stack" id="fsq" style="margin-top:16px"><h3 style="margin:0">Antes de seguir, ${esc((f.nombre||"").split(" ")[0])}: tu cuestionario de salud</h3><p class="small muted" style="margin:0">${SALUD_INTRO} Lo completás una sola vez.</p>${saludCampos()}<button class="btn primary" type="submit" style="justify-content:center">Enviar</button></form>`;
    $("#fsq").onsubmit = e => { e.preventDefault(); guardarSaludAlumno(e.target, e.target.querySelector("button[type=submit]")); };
    return;
  }
  if (f.pendiente) {
    $("#view").innerHTML = `<div class="card stack" style="margin-top:16px"><h3 style="margin:0">¡Gracias por registrarte, ${esc((f.nombre||"").split(" ")[0])}!</h3><p style="margin:0">Tu registro está <b>pendiente de confirmación</b>. El profe lo confirma cuando registra tu primer pago, y ahí vas a ver tu rutina y tu cuota.</p>${f.plan?`<div class="small muted">Plan elegido: ${esc(f.plan)}${f.cuota?` · Cuota ${money(f.cuota)}`:""}</div>`:""}<button class="btn" id="reint">Volver a cargar</button></div>${comoPagar(f)}`;
    $("#reint").onclick = cargarAlumno; const ca = $("#copiar-alias"); if (ca) ca.onclick = () => copy(S.config.alias); return;
  }
  // Inactivo por falta de pago (lo pasa avisos-cuota a los DIAS_INACTIVO días de vencida): cartel rojo y rutina en pausa hasta que se registre el pago.
  const inactivoDeuda = f.activo === false && !!f.inactivo_deuda;
  const e = inactivoDeuda ? { ...estado({ ...f, activo:true }), k:"bad", t:"Perfil inactivo" } : estado(f);
  const big = e.d==null ? "—" : e.d<0 ? `${-e.d}` : `${e.d}`;
  const label = e.k==="off" ? "Tu perfil está inactivo. Hablá con tu profe para volver." : e.d==null ? "Todavía no hay pagos registrados" : e.d<0 ? `días de atraso · venció el ${fdate(f.vence)}` : e.d===0 ? "Tu cuota vence hoy" : `días hasta tu próximo pago (${fdate(f.vence)})`;
  const dias = (f.rutina && f.rutina.dias) || [];
  const alerta = inactivoDeuda ? cartelVencida(f, e, true) : e.k==="bad" && e.d!=null ? cartelVencida(f, e)
    : e.k==="warn" ? `<div class="notice"><span><b>${e.d===0 ? "Tu cuota vence hoy." : `Tu cuota vence en ${e.d} ${e.d===1?"día":"días"}.`}</b> Podés abonar en el gym o por transferencia.</span></div>` : "";
  const cumple = esCumple(f.nacimiento) ? `<div class="notice" style="font-size:16px"><span>🎉 <b>¡Feliz cumpleaños, ${esc((f.nombre||"").split(" ")[0])}!</b> Todo el equipo de ${esc(GYM)} te desea un gran día.</span></div>` : "";
  const avisos = avisosVigentes().map(v=>`<div class="notice aviso-gral"><span><b>📢 Aviso de ${esc(GYM)}</b><span class="msg">${esc(v.mensaje)}</span></span><span class="small muted">${fdate(diaAR(v.created_at))}</span></div>`).join("");
  $("#view").innerHTML = `${avisos}${cumple}${alerta}<div id="push-box" style="margin-top:10px"></div>
  <div class="hola">${f.id?`<button class="avatar-btn" data-pact="perfil-foto" data-id="${esc(f.id)}" aria-label="Cambiar mi foto de perfil">${avatar(f,true)}<span class="avatar-cam" aria-hidden="true">📷</span></button>`:""}<div><h2>Hola, ${esc((f.nombre||"").split(" ")[0])}</h2>${f.id?`<button class="linkbtn small" data-pact="perfil-foto" data-id="${esc(f.id)}">Tu foto de perfil</button>`:""}</div></div>
  ${fraseHoy()}${tipHoy()}
  <div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
    <div><div class="hero-days ${e.k}">${big}</div><div class="muted">${esc(label)}</div></div>
    <div style="text-align:right"><span class="pill ${e.k}">${esc(e.t)}</span><div class="small muted" style="margin-top:6px">${esc(f.plan||"")}<br>Cuota ${money(f.cuota)}</div></div>
  </div>
  ${comoPagar(f)}
  <div class="band"><div class="cell"><small>Viniste en los últimos 30 días</small><b>${f.asistencias_30 ?? 0} veces</b></div></div>
  <h2>Tu rutina</h2>
  ${inactivoDeuda && OCULTAR_RUTINA_INACTIVO ? `<div class="empty card">🔒 Tu rutina está en pausa mientras tu perfil esté inactivo. Vuelve a aparecer apenas se registre tu pago.</div>` : dias.length ? rutinaView({rutina:f.rutina}, true) + `<p class="small muted" style="margin:6px 2px 0">Al terminar cada serie tocá <b>⏱</b> en el ejercicio: arranca el descanso y lleva la cuenta de tus series.</p>` + (f.rutina_actualizada ? `<p class="small muted">Actualizada el ${fdate(f.rutina_actualizada)}</p>` : "") : `<div class="empty card">Tu profe todavía no cargó tu rutina.</div>`}
  <h2>Tu progreso</h2>
  ${f.id ? progresoView(f.id, false) : ""}
  <h2>Tus archivos</h2>
  <div class="list">${archivosLista(S.misArchivos||[], false)}</div>
  ${(f.ultimos_pagos||[]).length ? `<h2>Tus pagos</h2><div class="list">${f.ultimos_pagos.map(p=>`<div class="row"><div class="main"><div class="name num">${money(p.monto)}</div><div class="muted small">${fdate(p.fecha)} · cubre hasta ${fdate(p.hasta)}</div></div></div>`).join("")}</div>` : ""}
  <p class="small" style="text-align:center;margin:18px 0 0"><button class="linkbtn" id="sq-editar">🩺 Actualizar mi cuestionario de salud</button></p>`;
  $("#sq-editar").onclick = () => openSheet("Tu cuestionario de salud", `<form id="fsq" class="stack"><p class="small muted" style="margin:0">Si cambió algo (una lesión nueva, una medicación), actualizalo acá. ${SALUD_INTRO}</p>${saludCampos(f.salud)}<button class="btn primary" type="submit" style="justify-content:center">Guardar</button></form>`, () => {
    $("#fsq").onsubmit = e => { e.preventDefault(); guardarSaludAlumno(e.target, e.target.querySelector("button[type=submit]")); };
  });
  pintarPush(); pintarFotos(); if (window.Crono) Crono.mostrar(!(inactivoDeuda && OCULTAR_RUTINA_INACTIVO));
  const ca = $("#copiar-alias"); if (ca) ca.onclick = () => copy(S.config.alias);
  const yp = $("#ya-pague"); if (yp) yp.onclick = () => yaPague(f);
  // Le avisamos a la profe que el alumno vio el cartel rojo (una vez por vencimiento).
  if ($(".venc") && S.cartelMarcado !== f.vence) { S.cartelMarcado = f.vence; sb.rpc("marcar_cartel_visto").then(()=>{}, ()=>{}); }
}

/* ----- Cuota vencida: cartel rojo fijo + "Ya pagué" ----- */
// Aviso de pago del alumno para el vencimiento actual (si pagó y la profe lo registra, cambia "vence" y deja de contar).
const avisoPagoActual = f => { const x = S.miAvisoPago; return x && x.vence === f.vence ? x : null; };
// Si el alumno quedó inactivo por falta de pago, ¿se le oculta la rutina hasta que pague?
const OCULTAR_RUTINA_INACTIVO = true;
// Días de cuota vencida sin pagar para pasar a inactivo (tiene que coincidir con DIAS_INACTIVO de avisos-cuota).
const DIAS_INACTIVO = 15;
function cartelVencida(f, e, inactivo = false){
  const x = avisoPagoActual(f), nom = esc((f.nombre||"").split(" ")[0]);
  if (x && x.estado === "pendiente") return `<div class="okbox" style="margin-top:12px"><b>👍 ¡Gracias, ${nom}! Le avisamos a la profe que pagaste.</b><br>Tu pago queda <b class="warn-t">pendiente de confirmar</b>. Cuando lo registre, este cartel desaparece solo.
    <div style="margin-top:8px"><button class="linkbtn small" id="ya-pague">Corregir o adjuntar el comprobante</button></div></div>`;
  const c = S.config || {};
  const wa = c.whatsapp ? waLink(c.whatsapp, `Hola! Soy ${f.nombre}. Te transferí la cuota, te adjunto el comprobante. Cuota de ${GYM}.`) : null;
  const dias = -e.d;
  return `<div class="venc" role="alert">
    ${inactivo ? `<div class="venc-t"><span class="venc-ic" aria-hidden="true">🔒</span><h3>Tu perfil quedó inactivo</h3></div>
    <p>${nom}, tu cuota venció el <b>${esc(fdate(f.vence))}</b> (hace ${dias} días) y todavía no registramos tu pago.${OCULTAR_RUTINA_INACTIVO ? " Tu rutina queda en pausa." : ""} <b>Renová tu cuota y tu perfil se reactiva apenas se registre el pago.</b></p>`
    : `<div class="venc-t"><span class="venc-ic" aria-hidden="true">⚠️</span><h3>${dias===0?"Tu cuota vence hoy":`Tu cuota venció ${dias===1?"ayer":`hace ${dias} días`}`}</h3></div>`}
    ${x && x.estado === "rechazado" ? `<p><b>La profe todavía no encontró tu pago.</b> Si ya pagaste, mandale el comprobante por WhatsApp.</p>` : inactivo ? `<p>Si ya pagaste, avisanos con un toque.</p>` : `<p>${nom}, para seguir recibiendo tu entrenamiento personalizado renová tu cuota. Si ya pagaste, avisanos con un toque.</p>`}
    <div class="venc-b">
      <button class="btn venc-pague" id="ya-pague">✅ Ya pagué · Avisar pago</button>
      ${wa?`<a class="btn venc-wa" href="${esc(wa)}" target="_blank" rel="noopener">💬 Mandar comprobante por WhatsApp</a>`:""}
    </div>
    <div class="venc-nota">🔒 Este cartel queda hasta que se registre tu pago.</div>
  </div>`;
}
function yaPague(f){
  const x = avisoPagoActual(f);
  openSheet("Avisar que ya pagué", `<form id="fyp" class="stack">
    <div class="small muted">¿Cómo pagaste?</div>
    <div class="chips" id="yp-medio">${["Transferencia","Efectivo"].map((m,i)=>`<button type="button" class="chip" data-m="${m}" aria-pressed="${x ? x.medio===m : i===0}">${m==="Efectivo"?"Efectivo en el gym":m}</button>`).join("")}</div>
    <label class="f">Foto del comprobante (opcional)<input id="yp-file" type="file" accept="image/*,.pdf"></label>
    <p class="small muted" style="margin:0">La profe recibe el aviso y confirma tu pago. Mientras tanto, el cartel rojo se va.</p>
    <button class="btn primary" type="submit" style="justify-content:center">Avisar a la profe</button>
  </form>`, () => {
    $("#yp-medio").onclick = ev => { const b = ev.target.closest("[data-m]"); if (!b) return; document.querySelectorAll("#yp-medio .chip").forEach(c=>c.setAttribute("aria-pressed", c===b)); };
    $("#fyp").onsubmit = async ev => {
      ev.preventDefault();
      const btn = ev.target.querySelector("button[type=submit]"); btn.disabled = true; btn.textContent = "Enviando…";
      const medio = (document.querySelector('#yp-medio [aria-pressed="true"]')||{}).dataset?.m || "Transferencia";
      try {
        let path = null, sinFoto = false; const file = $("#yp-file").files[0];
        if (file) {
          const pdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf";
          if (file.size > 15*1048576) throw new Error("el archivo es muy grande (máximo 15 MB)");
          const blob = pdf ? file : await achicarFoto(file, 1600);
          path = `${f.id}/comprobantes/${Date.now()}.${pdf ? "pdf" : "jpg"}`;
          const up = await sb.storage.from("archivos").upload(path, blob, { contentType: pdf ? "application/pdf" : "image/jpeg" });
          if (up.error) { path = null; sinFoto = true; } // que el aviso salga igual aunque no se pueda subir la foto
        }
        const r = await sb.rpc("avisar_pago", { p_medio: medio, p_comprobante: path });
        if (r.error) throw r.error;
        closeSheet(); toast(sinFoto ? "Le avisamos a la profe, pero la foto no se pudo subir. Mandásela por WhatsApp." : "¡Listo! Le avisamos a la profe"); await cargarAlumno();
      } catch(e2) { toast("No se pudo enviar: " + errMsg(e2)); btn.disabled = false; btn.textContent = "Avisar a la profe"; }
    };
  });
}

/* =================== ADMIN: datos =================== */
async function cargarExtras(){
  const [m, c, b, ft, av, rm] = await Promise.all([
    sb.from("mediciones").select("*").order("fecha"),
    sb.from("cargas").select("*").order("fecha"),
    sb.from("ejercicios").select("*"),
    sb.from("fotos_progreso").select("*").order("fecha"),
    sb.from("avisos_generales").select("*").order("created_at",{ascending:false}).limit(50),
    S.role==="admin" ? sb.from("rutinas_modelo").select("*").order("nombre") : Promise.resolve({ data: [] })
  ]);
  S.medic = m.data || []; S.cargas = c.data || []; S.biblio = b.data || []; S.fotos = ft.data || [];
  S.avisos = av.data || []; S.modelos = rm.data || [];
}
// Mails de cuota ya enviados (48 hs antes o cuota vencida) para el vencimiento actual de cada alumno.
async function cargarAvisados(){
  const { data } = await sb.rpc("avisos_deuda");
  S.avisados = new Map();
  (data||[]).forEach(x => { const prev = S.avisados.get(x.alumno_id); if (!prev || x.enviado_at > prev.enviado_at) S.avisados.set(x.alumno_id, x); });
}
// "Ya pagué" pendientes de confirmar y carteles rojos que vio cada alumno.
async function cargarAvisosPago(){
  const [ap, cv] = await Promise.all([
    sb.from("avisos_pago").select("*").eq("estado","pendiente").order("created_at"),
    sb.from("carteles_vistos").select("*")
  ]);
  S.avisosPago = ap.data || [];
  S.carteles = new Map((cv.data||[]).map(x=>[x.alumno_id+":"+x.vence, x.visto_at]));
}
const avisoPagoDe = id => (S.avisosPago||[]).find(x=>x.alumno_id===id);
// Los mails mandados antes de esta fecha (UTC) no traían la marca de "abierto": de esos no se puede saber si los abrió.
const MARCA_MAIL_DESDE = "2026-12-08T19:31";
const fechaAviso = ts => new Date(ts).toLocaleDateString("es-AR",{day:"numeric",month:"short",timeZone:"America/Argentina/Buenos_Aires"});
// Muchos correos cargan solos las imágenes apenas llega el mail: si se "abrió" a los pocos segundos no fue el alumno, no se puede saber.
const mailAutomatico = x => !!x.abierto_at && Date.parse(x.abierto_at) - Date.parse(x.enviado_at) < 2*60000;
function avisado(a){
  const x = S.avisados && S.avisados.get(a.id);
  if (!x || x.vence !== a.vence) return "";
  return `<span class="pill avisado" title="${x.tipo==="vencida"?"Se le mandó el mail de cuota vencida":"Se le mandó el mail de que vence en 2 días"}">✉️ Avisado de la deuda · ${esc(fechaAviso(x.enviado_at))}</span>`
    + (mailAutomatico(x) ? "" : x.abierto_at ? ` <span class="pill visto si" title="Abrió el mail (dato aproximado: algunos correos no lo informan)">👁 Abrió el mail · ${esc(fechaAviso(x.abierto_at))}</span>` : x.enviado_at < MARCA_MAIL_DESDE ? "" : ` <span class="pill visto no" title="Todavía no abrió el mail (dato aproximado: algunos correos no lo informan)">👁 No abrió el mail</span>`);
}
// Marcas de "vio el cartel rojo en la app" y "avisó que pagó", para la cuota vencida actual.
function vistos(a){
  const out = [];
  const ap = avisoPagoDe(a.id);
  if (ap) out.push(`<span class="pill warn">💰 Avisó que pagó · ${esc(fechaAviso(ap.created_at))}</span>`);
  const e = estado(a);
  if (e.k==="bad" && e.d!=null) { const v = S.carteles && S.carteles.get(a.id+":"+a.vence);
    out.push(v ? `<span class="pill visto si">📱 Vio el cartel · ${esc(fechaAviso(v))}</span>` : `<span class="pill visto no">📱 No vio el cartel</span>`); }
  return out.join(" ");
}
function pagosAvisadosInicio(){
  const l = (S.avisosPago||[]).filter(x=>S.alumnos.has(x.alumno_id)); if (!l.length) return "";
  const hora = ts => new Date(ts).toLocaleString("es-AR",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"America/Argentina/Buenos_Aires"});
  return `<h2>💰 Avisaron que pagaron <span class="pill warn">${l.length}</span></h2>
  <p class="small muted" style="margin:-4px 0 8px">Revisá que te haya llegado y tocá Confirmar para registrar el pago. Si no lo encontrás, tocá No llegó y al alumno le vuelve a aparecer el cartel.</p>
  <div class="list">${l.map(x=>{ const a = S.alumnos.get(x.alumno_id);
    return `<div class="row" style="flex-wrap:wrap">${avatar(a)}<div class="main"><div class="name">${esc(a.nombre)}</div><div class="muted small">${esc(x.medio)} · ${esc(hora(x.created_at))}${x.comprobante?` · <button class="linkbtn" data-act="ap-ver" data-id="${esc(x.id)}">📎 Ver comprobante</button>`:""}</div></div>
    <div class="actions" style="width:100%;justify-content:flex-end"><button class="btn sm danger" data-act="ap-rechazar" data-id="${esc(x.id)}">No llegó</button><button class="btn sm primary" data-act="ap-confirmar" data-id="${esc(x.id)}">Confirmar</button></div></div>`; }).join("")}</div>`;
}
async function verComprobante(x){
  const { data, error } = await sb.storage.from("archivos").createSignedUrl(x.comprobante, 600);
  if (error || !data) return toast("No se pudo abrir el comprobante");
  const a = S.alumnos.get(x.alumno_id) || {};
  const pdf = /\.pdf$/i.test(x.comprobante);
  openSheet(`Comprobante de ${a.nombre||"alumno"}`, pdf ? `<a class="btn primary" href="${esc(data.signedUrl)}" target="_blank" rel="noopener" style="justify-content:center">Abrir PDF</a>` : `<img src="${esc(data.signedUrl)}" alt="Comprobante" style="width:100%;border-radius:10px"><a class="btn" href="${esc(data.signedUrl)}" target="_blank" rel="noopener" style="justify-content:center;margin-top:10px">Abrir en grande</a>`);
}
function rechazarAvisoPago(x){
  const a = S.alumnos.get(x.alumno_id) || {};
  openSheet("No llegó el pago", `<p>¿Marcar que no encontraste el pago de <b>${esc(a.nombre||"")}</b>? Le vuelve a aparecer el cartel rojo, con un mensaje para que te mande el comprobante.</p><div class="actions"><button class="btn danger" id="ap-no">Sí, no llegó</button></div>`, () => {
    $("#ap-no").onclick = async () => { if (await run(() => sb.from("avisos_pago").update({ estado:"rechazado", resuelto_at:new Date().toISOString() }).eq("id", x.id), "Listo, le avisamos en la app")) closeSheet(); };
  });
}

async function cargarAdmin(){
  const desde = iso(new Date(Date.now()-120*86400000));
  const [a, p, s, f] = await Promise.all([
    sb.from("alumnos").select("*"),
    sb.from("pagos").select("*").order("fecha",{ascending:false}).order("created_at",{ascending:false}).limit(1000),
    sb.from("asistencias").select("*").gte("fecha", desde),
    sb.from("archivos").select("*").order("created_at",{ascending:false}),
    cargarConfig(), cargarExtras(), cargarAvisados(), cargarAvisosPago()
  ]);
  const err = a.error || p.error || s.error || f.error;
  S.archivos = f.data || [];
  if (err) return errorCarga("#status", err, cargarAdmin);
  $("#status").innerHTML = "";
  S.alumnos = new Map(a.data.map(x=>[x.id,x]));
  const nom = id => (S.alumnos.get(id)||{}).nombre || "Alumno borrado";
  S.pagos = p.data.map(x=>({...x, nombre:nom(x.alumno_id)}));
  S.asist = new Map(); s.data.forEach(r => { if(!S.asist.has(r.fecha)) S.asist.set(r.fecha,{fecha:r.fecha,ids:[]}); S.asist.get(r.fecha).ids.push(r.alumno_id); });
  render();
}

/* =================== ADMIN: formularios =================== */
function alumnoForm(a){
  const n = !a; a = a || {nombre:"",email:"",telefono:"",plan:"3 veces por semana",cuota:"",notas:"",activo:true,objetivo:""};
  openSheet(n ? "Nuevo alumno" : "Editar alumno", `
  <form id="fa" class="stack">
    <label class="f">Nombre y apellido<input id="fa-nombre" required value="${esc(a.nombre)}" autocomplete="off"></label>
    <label class="f">Email del alumno (con este entra a la app)<input id="fa-email" type="email" value="${esc(a.email)}" autocomplete="off"></label>
    <div class="grid2">
      <label class="f">Teléfono (WhatsApp)<input id="fa-tel" inputmode="tel" value="${esc(a.telefono)}" placeholder="11 2345 6789"></label>
      <label class="f">Objetivo<input id="fa-obj" value="${esc(a.objetivo)}" placeholder="Hipertrofia, bajar peso…"></label>
      <label class="f">Fecha de nacimiento<input id="fa-nac" type="date" value="${esc(a.nacimiento||"")}"></label>
      <label class="f">Plan<select id="fa-plan">${[...PLANES.map(x=>x[0]), ...(a.plan && !PLANES.some(x=>x[0]===a.plan) ? [a.plan] : [])].map(pl=>`<option ${pl===a.plan?"selected":""}>${esc(pl)}</option>`).join("")}</select></label>
      <label class="f">Cuota mensual ($)<input id="fa-cuota" inputmode="numeric" value="${esc(a.cuota||"")}" placeholder="25000" required></label>
    </div>
    <span class="small muted" id="fa-cuota-aviso" style="margin-top:-4px">La cuota es obligatoria.</span>
    ${n ? `<div class="card stack small"><label style="display:flex;gap:8px;align-items:center;font-size:15px"><input type="checkbox" id="fa-pago" style="width:auto" checked> Ya pagó la primera cuota</label>
      <div class="grid2"><label class="f">Medio de pago<select id="fa-medio"><option>Efectivo</option><option>Transferencia</option></select></label>
      <label class="f">Si no pagó, la cuota vence el<input id="fa-vence" type="date" value="${TODAY}"></label></div>
      <span class="muted">Se registra el pago de hoy y la cuota vence en un mes. Si no pagó todavía, destildá la casilla.</span></div>` : ""}
    <label class="f">Notas privadas. El alumno no las ve.<textarea id="fa-notas">${esc(a.notas)}</textarea></label>
    ${n ? "" : `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="fa-activo" style="width:auto" ${a.activo!==false?"checked":""}> Alumno activo</label>${a.inactivo_deuda ? `<span class="small muted">Está inactivo por falta de pago. Si registrás su pago se reactiva solo. Si lo activás acá sin corregir "Pagado hasta", mañana vuelve a quedar inactivo.</span>` : ""}`}
    <div class="actions"><button class="btn primary" type="submit">${n?"Agregar alumno":"Guardar cambios"}</button>${n?"":`<button class="btn danger" type="button" id="fa-del">Borrar alumno</button>`}</div>
  </form>`, () => {
    const precioPlan = () => { const x = PLANES.find(x=>x[0]===$("#fa-plan").value); const v = x && S.config && S.config[x[1]]; if (v) $("#fa-cuota").value = v; };
    $("#fa-plan").onchange = precioPlan;
    if (n) precioPlan();
    $("#fa").onsubmit = async e => {
      e.preventDefault();
      const data = { nombre:$("#fa-nombre").value.trim(), email:$("#fa-email").value.trim().toLowerCase()||null, telefono:$("#fa-tel").value.trim(), objetivo:$("#fa-obj").value.trim(), nacimiento:$("#fa-nac").value||null, plan:$("#fa-plan").value.trim(), cuota:Number($("#fa-cuota").value.replace(/\D/g,""))||0, notas:$("#fa-notas").value.trim() };
      if (!data.nombre) return;
      if (!(data.cuota > 0)) {
        const av = $("#fa-cuota-aviso"); av.className = "notice err small"; av.style.marginTop = "0";
        av.innerHTML = "<span><b>Falta el valor de la cuota.</b> No puede quedar en $0.</span>";
        $("#fa-cuota").focus(); return toast("Cargá el valor de la cuota");
      }
      if (n) {
        const btn = e.target.querySelector("button[type=submit]"); if (btn.disabled) return; btn.disabled = true;
        const pagoYa = $("#fa-pago").checked;
        data.vence = pagoYa ? null : ($("#fa-vence").value || null);
        const { data: ins, error } = await sb.from("alumnos").insert(data).select("id").single();
        if (!error && pagoYa) {
          const r = await sb.rpc("registrar_pago", { p_alumno:ins.id, p_monto:data.cuota, p_fecha:TODAY, p_medio:$("#fa-medio").value, p_meses:1 });
          if (r.error) toast("El alumno se guardó, pero no se pudo registrar el pago: " + errMsg(r.error));
        }
        if (error) btn.disabled = false;
        if (error) return toast("No se pudo guardar: " + (/duplicate/i.test(error.message) ? "ese email ya lo tiene otro alumno" : error.message));
        toast("Alumno agregado"); closeSheet(); await cargarAdmin(); location.hash = "alumno-" + ins.id;
      } else {
        data.activo = $("#fa-activo").checked;
        if (await run(() => sb.from("alumnos").update(data).eq("id", a.id), "Cambios guardados")) closeSheet();
      }
    };
    if (!n) $("#fa-del").onclick = () => {
      const np = S.pagos.filter(p=>p.alumno_id===a.id).length;
      const cobrado = S.pagos.filter(p=>p.alumno_id===a.id).reduce((s,p)=>s+(p.monto||0),0);
      const txt = np
        ? `<div class="notice err" style="margin-top:0"><span><b>${esc(a.nombre)} tiene ${np} ${np===1?"pago registrado":"pagos registrados"} (${money(cobrado)}).</b> Si lo borrás, esos pagos desaparecen también de tus reportes de ingresos.</span></div><p>Si dejó de venir, lo mejor es <b>marcarlo como inactivo</b>: deja de aparecer en las listas y en los avisos, pero sus pagos quedan guardados. Si vuelve, lo reactivás.</p>`
        : `<p>Se borra <b>${esc(a.nombre)}</b> con su asistencia y su progreso. No se puede deshacer. Si solo dejó de venir, mejor marcalo como inactivo.</p>`;
      openSheet("Borrar alumno", `${txt}<div class="actions">${a.activo!==false?`<button class="btn primary" id="del-inactivo">Marcar inactivo</button>`:""}<button class="btn danger" id="del-ok">Borrar definitivamente</button></div>`, () => {
        const bi = $("#del-inactivo"); if (bi) bi.onclick = async () => { if (await run(() => sb.from("alumnos").update({ activo:false }).eq("id", a.id), `${a.nombre} quedó inactivo`)) closeSheet(); };
        $("#del-ok").onclick = async () => { if (await run(() => sb.from("alumnos").delete().eq("id", a.id), "Alumno borrado")) { closeSheet(); location.hash = "alumnos"; } };
      });
    };
  });
}

function pagoForm(alumnoId, medio){
  // También los que quedaron inactivos por falta de pago (al registrar el pago se reactivan solos) y el alumno elegido.
  const lista = [...activos(), ...[...S.alumnos.values()].filter(a => !a.pendiente && a.activo === false && (a.inactivo_deuda || a.id === alumnoId)).sort((x,y)=>x.nombre.localeCompare(y.nombre,"es"))];
  if (!lista.length) { toast("Primero agregá un alumno"); return; }
  const sel = alumnoId || lista[0].id;
  openSheet("Registrar pago", `
  <form id="fp" class="stack">
    <label class="f">Alumno<select id="fp-al">${lista.map(a=>`<option value="${esc(a.id)}" ${a.id===sel?"selected":""}>${esc(a.nombre)}${a.activo===false?" (inactivo)":""}</option>`).join("")}</select></label>
    <div class="grid2">
      <label class="f">Meses que paga<select id="fp-meses"><option value="1">1 mes</option><option value="2">2 meses</option><option value="3">3 meses</option><option value="6">6 meses</option></select></label>
      <label class="f">Monto ($)<input id="fp-monto" inputmode="numeric"></label>
      <label class="f">Fecha de pago<input id="fp-fecha" type="date" value="${TODAY}"></label>
      <label class="f">Medio<select id="fp-medio">${["Efectivo","Transferencia","Mercado Pago","Tarjeta"].map(m=>`<option ${m===medio?"selected":""}>${m}</option>`).join("")}</select></label>
    </div>
    <div class="card small" id="fp-info"></div>
    <div class="actions"><button class="btn primary" type="submit">Registrar pago</button></div>
  </form>`, () => {
    const upd = (resetMonto) => {
      const a = S.alumnos.get($("#fp-al").value); const m = Number($("#fp-meses").value); const f = $("#fp-fecha").value || TODAY;
      if (resetMonto) $("#fp-monto").value = (a.cuota||0) * m || "";
      const base = a.vence && a.vence >= f ? a.vence : f;
      $("#fp-info").innerHTML = `Cubre desde <b>${fdate(base)}</b> hasta <b>${fdate(addMonths(base,m))}</b>. ${a.vence ? `Antes estaba pago hasta ${fdate(a.vence)}.` : "Es su primer pago."}`;
    };
    $("#fp-al").onchange = () => upd(true); $("#fp-meses").onchange = () => upd(true); $("#fp-fecha").onchange = () => upd(false);
    upd(true);
    $("#fp").onsubmit = async e => {
      e.preventDefault();
      const a = S.alumnos.get($("#fp-al").value);
      const monto = Number($("#fp-monto").value.replace(/\D/g,""))||0;
      if (!monto) { $("#fp-monto").focus(); return toast("Cargá el monto que pagó"); }
      const ok = await run(() => sb.rpc("registrar_pago", { p_alumno:a.id, p_monto:monto, p_fecha:$("#fp-fecha").value||TODAY, p_medio:$("#fp-medio").value, p_meses:Number($("#fp-meses").value) }), `Pago de ${a.nombre} registrado`);
      if (ok) closeSheet();
    };
  });
}

function corregirVence(a){
  openSheet("Corregir fecha de pago", `
  <form id="fv" class="stack">
    <p style="margin:0">¿Hasta qué fecha tiene pagado <b>${esc(a.nombre)}</b>?</p>
    <label class="f">Pagado hasta<input id="fv-fecha" type="date" value="${esc(a.vence||addMonths(TODAY,1))}" required></label>
    <span class="muted small">Esto solo cambia la fecha. No registra ni borra pagos. Si cargaste un pago de más, también podés tocar <b>Anular</b> en su historial de pagos.</span>
    <div class="actions"><button class="btn primary" type="submit">Guardar fecha</button></div>
  </form>`, () => {
    $("#fv").onsubmit = async e => {
      e.preventDefault();
      const f = $("#fv-fecha").value; if (!f) return;
      if (await run(() => sb.from("alumnos").update({ vence:f }).eq("id", a.id), `Ahora figura pagado hasta el ${fdate(f)}`)) closeSheet();
    };
  });
}

function anularPago(p){
  openSheet("Anular pago", `<p>¿Anular el pago de <b>${esc(p.nombre)}</b> por ${money(p.monto)} del ${fdate(p.fecha)}?</p><p class="muted small">Si fue su último pago, su vencimiento vuelve al ${p.vence_anterior ? fdate(p.vence_anterior) : "estado sin pagos"}.</p><div class="actions"><button class="btn danger" id="an-ok">Anular pago</button></div>`, () => {
    $("#an-ok").onclick = async () => { if (await run(() => sb.rpc("anular_pago", { p_pago:p.id }), "Pago anulado")) closeSheet(); };
  });
}

function recordatorio(a){
  const e = estado(a);
  return `Hola ${a.nombre.split(" ")[0]}! Te escribo de ${GYM}. ${e.d!=null && e.d>=0 ? `Tu cuota vence el ${fdate(a.vence)}.` : `Tu cuota está vencida${a.vence?` desde el ${fdate(a.vence)}`:""}.`} ${a.cuota ? `El valor es ${money(a.cuota)}. ` : ""}Podés abonar en el gym${S.config && S.config.alias ? ` o transferir al alias ${S.config.alias}` : " o por transferencia"}. ¡Gracias!`;
}
function invitacion(a){
  return `Hola ${a.nombre.split(" ")[0]}! Ya podés ver tu rutina y tu cuota en la app de ${GYM}: ${APP_URL}\nTocá "Crear cuenta" con este email: ${a.email}\nTip: en el celular, abrí el menú del navegador y elegí "Agregar a pantalla de inicio" para tenerla como app.`;
}

/* =================== ADMIN: alumnos nuevos (se registraron solos) =================== */
function nuevosInicio(){
  const p = pendientes(); if (!p.length) return "";
  return `<h2>Alumnos nuevos <span class="pill warn">${p.length}</span></h2>
  <p class="small muted" style="margin:-4px 0 8px">Se registraron desde la app. Confirmá su alta y su primer pago.</p>
  <div class="list">${p.map(a=>{ const wa = waLink(a.telefono, `Hola ${a.nombre.split(" ")[0]}! Te escribo de ${GYM}. Recibí tu registro en la app.`);
    return `<div class="row" style="flex-wrap:wrap">${avatar(a)}<div class="main"><div class="name">${esc(a.nombre)}</div><div class="muted small">${esc(a.plan||"Sin plan")}${a.telefono?` · ${esc(a.telefono)}`:""}${a.created_at?` · se registró el ${fdate(diaAR(a.created_at))}`:""}</div>${saludPill(a)}</div>
    <div class="actions" style="width:100%;justify-content:flex-end">${wa?`<a class="btn sm" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>`:""}<button class="btn sm danger" data-act="nuevo-rechazar" data-id="${esc(a.id)}">Rechazar</button><button class="btn sm primary" data-act="nuevo-confirmar" data-id="${esc(a.id)}">Confirmar</button></div></div>`; }).join("")}</div>`;
}
function confirmarNuevo(a){
  openSheet("Confirmar alumno nuevo", `
  <form id="fn" class="stack">
    ${saludCard(a, false)}<div class="card small"><b>${esc(a.nombre)}</b><br>${esc(a.email||"")}${a.telefono?` · ${esc(a.telefono)}`:""}${a.nacimiento?`<br>Nació el ${fdate(a.nacimiento)}`:""}${a.objetivo?`<br>Objetivo: ${esc(a.objetivo)}`:""}${a.notas?`<br>Notas: ${esc(a.notas)}`:""}${a.medio_pago?`<br>Va a pagar en <b>${esc(a.medio_pago.toLowerCase())}</b>`:""}</div>
    <div class="grid2">
      <label class="f">Plan<select id="fn-plan">${[...PLANES.map(x=>x[0]), ...(a.plan && !PLANES.some(x=>x[0]===a.plan) ? [a.plan] : [])].map(pl=>`<option ${pl===a.plan?"selected":""}>${esc(pl)}</option>`).join("")}</select></label>
      <label class="f">Cuota mensual ($)<input id="fn-cuota" inputmode="numeric" value="${esc(a.cuota||"")}" placeholder="25000" required></label>
    </div>
    <span class="small muted" id="fn-cuota-aviso" style="margin-top:-4px">Para confirmar el alta tenés que cargar el valor de la cuota.</span>
    <div class="card stack small"><label style="display:flex;gap:8px;align-items:center;font-size:15px"><input type="checkbox" id="fn-pago" style="width:auto" checked> Ya pagó la primera cuota</label>
      <div class="grid2"><label class="f">Medio de pago<select id="fn-medio">${["Efectivo","Transferencia"].map(m=>`<option ${m===a.medio_pago?"selected":""}>${m}</option>`).join("")}</select></label>
      <label class="f">Si no pagó, la cuota vence el<input id="fn-vence" type="date" value="${TODAY}"></label></div>
      <span class="muted">Se registra el pago de hoy y la cuota vence en un mes.</span></div>
    <div class="actions"><button class="btn primary" type="submit">Confirmar alta</button></div>
  </form>`, () => {
    const precioPlan = () => { const x = PLANES.find(x=>x[0]===$("#fn-plan").value); const v = x && S.config && S.config[x[1]]; if (v) $("#fn-cuota").value = v; };
    $("#fn-plan").onchange = precioPlan;
    if (!a.cuota) precioPlan();
    $("#fn").onsubmit = async e => {
      e.preventDefault();
      const cuota = Number($("#fn-cuota").value.replace(/\D/g,""))||0;
      if (!cuota) {
        const av = $("#fn-cuota-aviso"); av.className = "notice err small"; av.style.marginTop = "0";
        av.innerHTML = "<span><b>Falta el valor de la cuota.</b> Cargalo para poder confirmar el alta.</span>";
        $("#fn-cuota").focus(); return toast("Cargá el valor de la cuota para confirmar");
      }
      const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
      const pagoYa = $("#fn-pago").checked;
      const { error } = await sb.from("alumnos").update({ pendiente:false, activo:true, alta:TODAY, plan:$("#fn-plan").value, cuota, vence: pagoYa ? null : ($("#fn-vence").value||null) }).eq("id", a.id);
      if (error) { btn.disabled = false; return toast("No se pudo confirmar: " + errMsg(error)); }
      if (pagoYa) {
        const r = await sb.rpc("registrar_pago", { p_alumno:a.id, p_monto:cuota, p_fecha:TODAY, p_medio:$("#fn-medio").value, p_meses:1 });
        if (r.error) toast("Quedó confirmado, pero no se pudo registrar el pago: " + errMsg(r.error));
        else toast(`${a.nombre} confirmado y pago registrado`);
      } else toast(`${a.nombre} confirmado`);
      closeSheet(); await cargarAdmin();
    };
  });
}
function rechazarNuevo(a){
  openSheet("Rechazar registro", `<p>Se borra la ficha de <b>${esc(a.nombre)}</b> (${esc(a.email||"")}). Si fue un error, puede volver a cargarlo con <b>Nuevo alumno</b>.</p><div class="actions"><button class="btn danger" id="rz-ok">Rechazar</button></div>`, () => {
    $("#rz-ok").onclick = async () => { if (await run(() => sb.from("alumnos").delete().eq("id", a.id), "Registro rechazado")) closeSheet(); };
  });
}

/* =================== ADMIN: vistas =================== */
function vInicio(){
  const al = activos(); const est = al.map(a=>[a,estado(a)]);
  const c = k => est.filter(([,e])=>e.k===k).length;
  const mes = TODAY.slice(0,7);
  const cobradoMes = S.pagos.filter(p=>p.fecha.startsWith(mes)).reduce((s,p)=>s+(p.monto||0),0);
  const hoy = (S.asist.get(TODAY)||{ids:[]}).ids.length;
  const cobrar = est.filter(([,e])=>e.k!=="ok").sort((x,y)=>(x[1].d??-999)-(y[1].d??-999));
  const pronto = est.filter(([,e])=>e.k==="warn").length, venc = est.filter(([,e])=>e.k==="bad").length;
  const alerta = (pronto||venc) ? `<div class="notice ${venc?"err":""}" style="cursor:pointer" data-go="alumnos" data-f="${venc?"bad":"warn"}"><span><b>Atención:</b> ${[pronto?`${pronto} ${pronto===1?"cuota vence":"cuotas vencen"} en los próximos 5 días`:"", venc?`${venc} ${venc===1?"está vencida":"están vencidas"}`:""].filter(Boolean).join(" y ")}.</span><span class="small">Ver →</span></div>` : "";
  return `${fraseHoy()}${tipHoy()}${pagosAvisadosInicio()}${nuevosInicio()}${alerta}<div id="push-box" style="margin-top:10px"></div>
  <h2>Resumen</h2>
  <div class="kpis">
    <button class="kpi" data-go="alumnos" data-f="todos"><small>Alumnos activos</small><b>${al.length}</b></button>
    <button class="kpi ok" data-go="alumnos" data-f="ok"><small>Al día</small><b>${c("ok")}</b></button>
    <button class="kpi warn" data-go="alumnos" data-f="warn"><small>Por vencer</small><b>${c("warn")}</b></button>
    <button class="kpi bad" data-go="alumnos" data-f="bad"><small>Vencidos</small><b>${c("bad")}</b></button>
  </div>
  <div class="band">
    <div class="cell"><small>Cobrado en ${parse(TODAY).toLocaleDateString("es-AR",{month:"long"})}</small><b>${money(cobradoMes)}</b></div>
    <div class="cell"><small>Vinieron hoy</small><b>${hoy} <span style="font-size:16px;opacity:.75">de ${al.length}</span></b></div>
  </div>
  <div class="actions" style="margin-top:12px"><button class="btn primary" data-act="pago">Registrar pago</button><button class="btn" data-act="nuevo">Nuevo alumno</button><a class="btn" href="#asistencia">Tomar asistencia</a><a class="btn" href="#avisos">📢 Aviso a todos</a></div>
  ${avisosVigentes().map(v=>`<div class="notice aviso-gral" style="cursor:pointer" data-go="avisos"><span><b>📢 Aviso vigente</b> (hasta ${fdate(v.hasta)}): ${esc(v.mensaje)}</span></div>`).join("")}
  <h2>Para cobrar</h2>
  <div class="list">${cobrar.length ? cobrar.map(([a,e])=>{
    const wa = waLink(a.telefono, recordatorio(a));
    return `<div class="row">${avatar(a)}<div class="main"><div class="name">${esc(a.nombre)}</div><span class="pill ${e.k}">${esc(e.t)}</span> <span class="muted small num">${money(a.cuota)}</span>${avisado(a)||vistos(a)?`<div>${avisado(a)} ${vistos(a)}</div>`:""}</div>
    <div class="actions">${wa?`<a class="btn sm" href="${esc(wa)}" target="_blank" rel="noopener">Avisar</a>`:`<button class="btn sm" data-act="copiar-rec" data-id="${esc(a.id)}">Aviso</button>`}<button class="btn sm primary" data-act="pago" data-id="${esc(a.id)}">Cobrar</button></div></div>`}).join("")
    : `<div class="empty">${al.length ? "Nadie debe la cuota. Todos tus alumnos están al día." : "Empezá cargando tus alumnos con <b>Nuevo alumno</b>."}</div>`}</div>
  ${cumplesInicio()}`;
}

function vAlumnos(){
  const q = S.q.toLowerCase();
  const todos = [...S.alumnos.values()].filter(a=>!a.pendiente).sort((x,y)=>x.nombre.localeCompare(y.nombre,"es"));
  const list = todos.filter(a => { const e=estado(a); if (S.filter==="todos" ? e.k==="off" : S.filter!==e.k) return false; return !q || a.nombre.toLowerCase().includes(q) || (a.telefono||"").includes(q) || (a.email||"").includes(q); });
  const chip = (k,t) => `<button class="chip" data-f="${k}" aria-pressed="${S.filter===k}">${t}</button>`;
  return `<h2>Alumnos</h2>
  <div class="toolbar"><input id="buscar" type="search" placeholder="Buscar por nombre, teléfono o email" value="${esc(S.q)}"><button class="btn primary" data-act="nuevo">Nuevo alumno</button></div>
  <div class="chips" style="margin-bottom:10px">${chip("todos","Activos")}${chip("ok","Al día")}${chip("warn","Por vencer")}${chip("bad","Vencidos")}${chip("off","Inactivos")}</div>
  <div class="list" id="al-list">${list.length ? list.map(a=>{const e=estado(a); return `<div class="row link" data-go="alumno-${esc(a.id)}" tabindex="0">${avatar(a)}<div class="main"><div class="name">${esc(a.nombre)}</div><div class="muted small">${esc(a.plan||"")}${a.vence?` · pagado hasta ${fdate(a.vence)}`:""}</div>${avisado(a)} ${vistos(a)}${saludPill(a)}</div><span class="pill ${e.k}">${esc(e.t)}</span></div>`}).join("")
   : `<div class="empty">${S.alumnos.size ? "Ningún alumno coincide con el filtro." : "Todavía no cargaste alumnos. Tocá <b>Nuevo alumno</b> para empezar."}</div>`}</div>`;
}

function rutinaView(a, alumno = false){
  const dias = (a.rutina && a.rutina.dias) || [];
  if (!dias.length) return `<div class="empty">Sin rutina cargada. Tocá <b>Editar rutina</b> para armarla.</div>`;
  return `<div class="stack rt-view">${dias.map((d,di)=>`<div class="day"><div class="day-head"><h3>${esc(d.nombre||"Día")}</h3><span class="small muted" style="margin-left:auto">${(d.ejercicios||[]).length} ejercicios</span></div>${(d.ejercicios||[]).map((x,j)=>{
    const e = ejDe(x.nombre), sr = [x.series, x.reps].map(v=>String(v??"").trim()).filter(Boolean).join(" x ");
    const thumb = e && e.foto_path ? `<button class="ej-thumb" data-abrir="${esc(e.foto_path)}" aria-label="Ver foto de ${esc(x.nombre)}"><img data-foto="${esc(e.foto_path)}" alt=""></button>` : `<div class="ej-thumb vacia" aria-hidden="true">${esc(initials(x.nombre))}</div>`;
    const desc = !alumno && String(x.descanso??"").trim() ? `${x.carga?" · ":""}Descanso ${esc(window.Crono && Crono.aSegundos(x.descanso) ? Crono.corto(Crono.aSegundos(x.descanso)) : x.descanso)}` : "";
    const crono = alumno && window.Crono ? Crono.boton(x, `${di}-${j}-${x.nombre}`) : "";
    return `<div class="rt-ex${crono?" con-crono":""}">${thumb}<div class="main"><div class="name">${esc(x.nombre)}</div><div class="muted small">${x.carga?esc(x.carga):""}${desc}${videoDe(x.nombre)}</div></div>${sr||crono?`<div class="rt-der">${sr?`<div class="sr num">${esc(sr)}</div>`:""}${crono}</div>`:""}</div>`; }).join("")}</div>`).join("")}</div>`;
}
function rutinaEditor(){
  const d = S.draft;
  return `${datalistEjercicios()}<div class="stack">${d.dias.map((dia,i)=>`<div class="day"><div class="day-head"><input data-r="dia" data-i="${i}" value="${esc(dia.nombre)}" placeholder="Día ${i+1}" aria-label="Nombre del día"><button class="btn sm danger" data-act="rt-deldia" data-i="${i}">Quitar día</button></div>
    <div class="ex-labels"><span class="exn">Ejercicio</span><span>Series</span><span>Reps</span><span>Carga</span><span title="Descanso entre series">Desc.</span><span></span></div>
    ${dia.ejercicios.map((x,j)=>`<div class="ex"><input class="exn" data-r="nombre" data-i="${i}" data-j="${j}" value="${esc(x.nombre)}" placeholder="Ejercicio" aria-label="Ejercicio" list="ej-lib"><input data-r="series" data-i="${i}" data-j="${j}" value="${esc(x.series)}" placeholder="4" aria-label="Series"><input data-r="reps" data-i="${i}" data-j="${j}" value="${esc(x.reps)}" placeholder="10" aria-label="Repeticiones"><input data-r="carga" data-i="${i}" data-j="${j}" value="${esc(x.carga)}" placeholder="20 kg" aria-label="Carga"><input data-r="descanso" data-i="${i}" data-j="${j}" value="${esc(x.descanso??"")}" placeholder="auto" aria-label="Descanso entre series (vacío = automático)" inputmode="text"><button class="btn sm" data-act="rt-delex" data-i="${i}" data-j="${j}" aria-label="Quitar ejercicio">✕</button></div>`).join("")}
    <div style="padding:8px 10px"><button class="btn sm" data-act="rt-addex" data-i="${i}">+ Ejercicio</button></div></div>`).join("")}
    <div class="actions"><button class="btn" data-act="rt-adddia">+ Agregar día</button><button class="btn primary" data-act="rt-save">Guardar rutina</button><button class="btn" data-act="rt-cancel">Cancelar</button></div></div>`;
}
function rutinaTexto(a){
  const dias = (a.rutina&&a.rutina.dias)||[]; const e = estado(a);
  const cuota = e.d==null ? "Cuota: sin pagos registrados." : e.d<0 ? `Cuota: vencida desde el ${fdate(a.vence)}.` : `Cuota: al día hasta el ${fdate(a.vence)} (te quedan ${e.d} días).`;
  return `Rutina de ${a.nombre} – ${GYM}\n${cuota}\n` + dias.map(d=>`\n*${d.nombre}*\n`+(d.ejercicios||[]).map(x=>`• ${x.nombre}: ${x.series}x${x.reps}${x.carga?` (${x.carga})`:""}${String(x.descanso??"").trim()?` · descanso ${x.descanso}`:""}`).join("\n")).join("\n");
}

function vAlumno(id){
  const a = S.alumnos.get(id);
  if (!a) return `<div class="empty">No encontré ese alumno. <a href="#alumnos">Volver a la lista</a></div>`;
  const e = estado(a);
  const pagos = S.pagos.filter(p=>p.alumno_id===id);
  const desde30 = iso(new Date(Date.now()-30*86400000));
  const vino = [...S.asist.values()].filter(x=>x.fecha>=desde30 && x.ids.includes(id)).length;
  const wa = waLink(a.telefono, recordatorio(a));
  const waInv = a.email ? waLink(a.telefono, invitacion(a)) : null;
  const pend = a.pendiente ? `<div class="notice"><span><b>Registro pendiente.</b> Se anotó desde la app y falta confirmar su alta.</span><button class="btn sm primary" data-act="nuevo-confirmar" data-id="${esc(id)}">Confirmar</button></div>` : "";
  const inact = a.activo === false && a.inactivo_deuda ? `<div class="notice err"><span><b>Pasó a inactivo el ${esc(fdate(a.inactivo_deuda))}</b> por llevar ${DIAS_INACTIVO} días con la cuota vencida. Ya le avisamos por mail y en la app. Cuando registres su pago, se reactiva solo.</span></div>` : "";
  return `<p style="margin:10px 0 0"><a href="#alumnos" class="muted small">← Alumnos</a></p>${pend}${inact}
  <div style="display:flex;gap:12px;align-items:center;margin-top:8px">${avatar(a,true)}<div style="min-width:0"><h2 style="margin:0">${esc(a.nombre)}</h2><span class="pill ${e.k}">${esc(e.t)}</span> ${avisado(a)} ${vistos(a)} <button class="linkbtn small" data-pact="perfil-foto" data-id="${esc(id)}">Cambiar foto</button></div></div>
  <div class="card" style="margin-top:12px"><div class="grid2 small">
    <div><span class="muted">Plan</span><br>${esc(a.plan||"—")}</div><div><span class="muted">Cuota</span><br><span class="num">${money(a.cuota)}</span></div>
    <div><span class="muted">Pagado hasta</span><br>${a.vence?fdate(a.vence):"Sin pagos"} <button class="linkbtn" data-act="vence" data-id="${esc(id)}">Corregir</button></div><div><span class="muted">Asistencias (30 días)</span><br><span class="num">${vino}</span></div>
    <div><span class="muted">Teléfono</span><br>${esc(a.telefono||"—")}</div><div><span class="muted">Objetivo</span><br>${esc(a.objetivo||"—")}</div>
    <div><span class="muted">Cumpleaños</span><br>${a.nacimiento?`${fdate(a.nacimiento)} · ${edad(a.nacimiento)} años${esCumple(a.nacimiento)?" 🎂 ¡hoy!":""}`:"—"}</div>
  </div>${a.notas?`<p class="small" style="margin:10px 0 0"><span class="muted">Notas privadas:</span> ${esc(a.notas)}</p>`:""}
  <div class="actions" style="margin-top:12px"><button class="btn primary" data-act="pago" data-id="${esc(id)}">Registrar pago</button>${wa?`<a class="btn" href="${esc(wa)}" target="_blank" rel="noopener">Recordar cuota</a>`:""}<button class="btn" data-act="editar" data-id="${esc(id)}">Editar datos</button></div></div>
  ${saludCard(a, true)}
  <div class="card small" style="margin-top:10px">${a.email
    ? `<b>Acceso a la app:</b> ${esc(a.email)}. Con ese email el alumno crea su cuenta y ve su rutina y sus días de cuota.<div class="actions" style="margin-top:8px">${waInv?`<a class="btn sm" href="${esc(waInv)}" target="_blank" rel="noopener">Invitar por WhatsApp</a>`:""}<button class="btn sm" data-act="copiar-inv" data-id="${esc(id)}">Copiar invitación</button></div>`
    : `<b>Sin acceso a la app.</b> Cargale un email en <button class="linkbtn" data-act="editar" data-id="${esc(id)}">Editar datos</button> para que pueda ver su rutina desde el celular.`}</div>
  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h2>Rutina</h2>${S.editRutina?"":`<div class="actions"><button class="btn sm" data-act="rm-usar" data-id="${esc(id)}">Usar rutina modelo</button>${(a.rutina&&a.rutina.dias&&a.rutina.dias.length)?`<button class="btn sm" data-act="rm-desde" data-id="${esc(id)}">Guardar como modelo</button><button class="btn sm" data-act="rt-copy" data-id="${esc(id)}">Copiar para WhatsApp</button>`:""}<button class="btn sm primary" data-act="rt-edit" data-id="${esc(id)}">Editar rutina</button></div>`}</div>
  ${!S.editRutina && a.rutina && a.rutina.modelo ? `<p class="small muted" style="margin:6px 0 8px">Rutina modelo: <b>${esc(a.rutina.modelo)}</b></p>` : ""}
  <div id="rt">${S.editRutina ? rutinaEditor() : rutinaView(a)}</div>
  <h2>Progreso</h2>
  ${progresoView(id, true)}
  <h2>Archivos (dietas y rutinas)</h2>
  <div class="card stack" style="margin-bottom:10px">
    <div class="grid2"><label class="f">Tipo<select id="arch-tipo"><option value="dieta">Dieta</option><option value="rutina">Rutina</option><option value="otro">Otro</option></select></label>
    <label class="f">Archivo (PDF, foto, Word, Excel · hasta 20 MB)<input id="arch-file" type="file" multiple accept=".pdf,image/*,.doc,.docx,.xls,.xlsx,.txt"></label></div>
    <div class="actions"><button class="btn primary" id="arch-subir" data-act="arch-subir" data-id="${esc(id)}">Subir archivo</button></div>
  </div>
  <div class="list">${archivosLista((S.archivos||[]).filter(x=>x.alumno_id===id), true)}</div>
  <h2>Historial de pagos</h2>
  <div class="list">${pagos.length?pagos.map(p=>`<div class="row"><div class="main"><div class="name num">${money(p.monto)} <span class="muted small" style="font-weight:400">· ${esc(p.medio)}</span></div><div class="muted small">${fdate(p.fecha)} · cubre hasta ${fdate(p.hasta)}</div></div><button class="btn sm danger" data-act="anular" data-id="${esc(p.id)}">Anular</button></div>`).join(""):`<div class="empty">Todavía no registraste pagos de ${esc(a.nombre.split(" ")[0])}.</div>`}</div>`;
}

function vPagos(){
  const mes = TODAY.slice(0,7);
  const delMes = S.pagos.filter(p=>p.fecha.startsWith(mes));
  const porMedio = {}; delMes.forEach(p=>porMedio[p.medio]=(porMedio[p.medio]||0)+(p.monto||0));
  const esperado = activos().reduce((s,a)=>s+(a.cuota||0),0);
  return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h2>Pagos</h2><button class="btn primary" data-act="pago">Registrar pago</button></div>
  <div class="band" style="margin-top:0"><div class="cell"><small>Cobrado este mes</small><b>${money(delMes.reduce((s,p)=>s+(p.monto||0),0))}</b></div><div class="cell"><small>Cuotas activas por mes</small><b>${money(esperado)}</b></div></div>
  ${Object.keys(porMedio).length?`<p class="small muted">${Object.entries(porMedio).map(([m,v])=>`${esc(m)}: <span class="num">${money(v)}</span>`).join(" · ")}</p>`:""}
  <h2>Datos para transferir y precios</h2>
  <form class="card stack" id="fcfg">
    <p class="small muted" style="margin:0">Tus alumnos ven estos datos en su pantalla para pagarte.</p>
    <div class="grid2">
      <label class="f">Alias<input id="cfg-alias" value="${esc(S.config.alias)}" placeholder="sol.trainer.mp" autocomplete="off"></label>
      <label class="f">Banco<input id="cfg-banco" value="${esc(S.config.banco)}" placeholder="Banco Provincia" autocomplete="off"></label>
      <label class="f">Titular de la cuenta<input id="cfg-titular" value="${esc(S.config.titular)}" autocomplete="off"></label>
      <label class="f">CVU / CBU (opcional)<input id="cfg-cvu" inputmode="numeric" value="${esc(S.config.cvu)}" autocomplete="off"></label>
      <label class="f">Tu WhatsApp (para que te avisen)<input id="cfg-wa" inputmode="tel" value="${esc(S.config.whatsapp)}" autocomplete="off"></label>
    </div>
    <b style="margin-top:6px">Precio de cada plan</b>
    <div class="grid2">${PLANES.map(([pl,k])=>`<label class="f">${pl} ($)<input id="cfg-${k}" inputmode="numeric" value="${esc(S.config[k]||"")}" placeholder="25000"></label>`).join("")}</div>
    <span class="small muted" style="margin-top:-4px">Al cargar un alumno nuevo, la cuota se completa sola según el plan.</span>
    <label class="f">Nota para los alumnos (opcional)<input id="cfg-nota" value="${esc(S.config.nota)}" placeholder="Pagá antes del día 10 de cada mes"></label>
    <div class="actions"><button class="btn primary" type="submit">Guardar datos</button></div>
  </form>
  <h2>Últimos pagos</h2>
  <div class="list">${S.pagos.length?S.pagos.slice(0,100).map(p=>`<div class="row link" data-go="alumno-${esc(p.alumno_id)}" tabindex="0"><div class="main"><div class="name">${esc(p.nombre)}</div><div class="muted small">${fdate(p.fecha)} · ${esc(p.medio)} · ${p.meses>1?p.meses+" meses":"1 mes"}</div></div><b class="num">${money(p.monto)}</b></div>`).join(""):`<div class="empty">Todavía no hay pagos registrados.</div>`}</div>`;
}

function vAsistencia(){
  const fecha = S.asistFecha || TODAY;
  const ids = (S.asist.get(fecha)||{ids:[]}).ids;
  const todos = activos(); const q = (S.qAs||"").toLowerCase().trim();
  const al = q ? todos.filter(a => a.nombre.toLowerCase().includes(q)) : todos;
  return `<h2>Asistencia</h2>
  <div class="toolbar"><input type="date" id="as-fecha" value="${fecha}" style="max-width:190px"><span class="muted"><b class="num">${ids.length}</b> presentes de ${todos.length}</span></div>
  ${todos.length > 8 ? `<input id="buscar-as" type="search" placeholder="Buscar alumno" value="${esc(S.qAs||"")}" style="margin-bottom:10px" autocomplete="off">` : ""}
  <div class="list" id="as-list">${al.length?al.map(a=>{const on=ids.includes(a.id); const e=estado(a); return `<div class="row link" data-act="as-toggle" data-id="${esc(a.id)}" role="checkbox" aria-checked="${on}" tabindex="0"><div class="check ${on?"on":""}">✓</div><div class="main"><div class="name">${esc(a.nombre)}</div></div>${e.k!=="ok"?`<span class="pill ${e.k}">${esc(e.t)}</span>`:""}</div>`}).join(""):`<div class="empty">${todos.length ? "Ningún alumno coincide con la búsqueda." : "Cargá alumnos para tomar asistencia."}</div>`}</div>
  <p class="small muted">Tocá un alumno para marcarlo presente. Si aparece con la cuota vencida, es buen momento para cobrarle.</p>`;
}

/* =================== Progreso, reportes, ejercicios y cumpleaños =================== */
const fmtN = n => Number(n).toLocaleString("es-AR",{maximumFractionDigits:1});
const compact = n => new Intl.NumberFormat("es-AR",{notation:"compact",maximumFractionDigits:1}).format(n||0);
const aidOf = x => x.alumno_id || x.alumnoId;
const mesNombre = m => parse(m+"-01").toLocaleDateString("es-AR",{month:"long",year:"numeric"});
const mesCorto = m => parse(m+"-01").toLocaleDateString("es-AR",{month:"short"}).replace(".","");
const mesMenos = (m, n) => addMonths(m+"-01", -n).slice(0,7);
const GRUPOS = ["Piernas","Glúteos","Pecho","Espalda","Hombros","Brazos","Core","Cardio","Movilidad"];
const CAMPOS = [["peso","Peso","kg"],["abdomen","Abdomen","cm"],["cintura","Cintura","cm"],["pecho","Pecho","cm"],["brazo","Brazo","cm"],["pierna","Pierna","cm"],["cadera","Cadera","cm"],["grasa","Grasa corporal","%"]];
const POSES = [["frente","Frente"],["perfil","Perfil"],["espalda","Espalda"]];

function lineChart(pts, unit, nombre){
  if (pts.length < 2) return `<div class="empty small">${pts.length ? `Hay un solo registro (${fmtN(pts[0].y)} ${unit}). Con el próximo ya se ve la evolución.` : "Todavía no hay registros."}</div>`;
  const W=320, H=160, L=38, R=16, T=16, B=26;
  const xs = pts.map(p=>parse(p.x).getTime()), ys = pts.map(p=>p.y);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  let y0 = lo, y1 = hi; if (y0===y1){ y0-=1; y1+=1; } const pad=(y1-y0)*.18; y0-=pad; y1+=pad;
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const X = t => L + (x1===x0 ? .5 : (t-x0)/(x1-x0)) * (W-L-R);
  const Y = v => T + (1-(v-y0)/(y1-y0)) * (H-T-B);
  const P = pts.map((p,i)=>[X(xs[i]), Y(p.y)]);
  const line = P.map(([x,y])=>`${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `M${P[0][0].toFixed(1)},${H-B} L${P.map(([x,y])=>`${x.toFixed(1)},${y.toFixed(1)}`).join(" L")} L${P[P.length-1][0].toFixed(1)},${H-B} Z`;
  const ticks = [...new Set([lo, (lo+hi)/2, hi].map(v=>Math.round(v*10)/10))];
  const last = P[P.length-1], dif = ys[ys.length-1] - ys[0];
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(nombre||"Evolución")}: de ${fmtN(ys[0])} a ${fmtN(ys[ys.length-1])} ${unit}">
    ${ticks.map(v=>`<line x1="${L}" x2="${W-R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="grid"/><text x="${L-6}" y="${(Y(v)+4).toFixed(1)}" text-anchor="end">${fmtN(v)}</text>`).join("")}
    <path d="${area}" class="area"/><polyline points="${line}" class="ln"/>
    ${P.map(([x,y],i)=>`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i===P.length-1?4.5:2.5}" class="${i===P.length-1?"dot-end":"dot"}"/>`).join("")}
    <text x="${Math.min(last[0], W-R-2).toFixed(1)}" y="${(last[1]-9).toFixed(1)}" text-anchor="end" class="val">${fmtN(ys[ys.length-1])} ${unit}</text>
    <text x="${L}" y="${H-6}" text-anchor="start">${fdate(pts[0].x)}</text><text x="${W-R}" y="${H-6}" text-anchor="end">${fdate(pts[pts.length-1].x)}</text>
  </svg><div class="small muted">Desde el ${fdate(pts[0].x)}: <b class="num" style="color:var(--ink)">${dif>0?"+":""}${fmtN(dif)} ${unit}</b></div></div>`;
}

function barChart(items){
  const W=320, H=160, L=8, R=8, T=22, B=24, n=items.length, gap=10;
  const max = Math.max(1, ...items.map(i=>i.value)); const bw = (W-L-R-gap*(n-1))/n;
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cobrado por mes: ${items.map(i=>`${i.label} ${money(i.value)}`).join(", ")}">
    <line x1="${L}" x2="${W-R}" y1="${H-B}" y2="${H-B}" class="grid"/>
    ${items.map((it,k)=>{ const h=(H-T-B)*it.value/max, x=L+k*(bw+gap), y=H-B-h; return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(h,1).toFixed(1)}" rx="3" class="${it.sel?"bar-sel":"bar"}"/><text x="${(x+bw/2).toFixed(1)}" y="${(y-6).toFixed(1)}" text-anchor="middle" class="${it.sel?"val":""}">${it.value?"$"+compact(it.value):"0"}</text><text x="${(x+bw/2).toFixed(1)}" y="${H-7}" text-anchor="middle">${esc(it.label)}</text>`; }).join("")}
  </svg></div>`;
}

const ejDe = nombre => (S.biblio||[]).find(x => x.nombre.trim().toLowerCase() === String(nombre||"").trim().toLowerCase());
function videoDe(nombre){
  const e = ejDe(nombre);
  if (!e) return "";
  if (e.video_url) return ` <a class="vid" href="${esc(e.video_url)}" target="_blank" rel="noopener" aria-label="Ver video de ${esc(e.nombre)}">▶ Video</a>`;
  if (e.video_path) return ` <button class="vid" data-abrir="${esc(e.video_path)}" aria-label="Ver video de ${esc(e.nombre)}">▶ Video</button>`;
  return "";
}
function datalistEjercicios(){
  const nombres = new Set((S.biblio||[]).map(e=>e.nombre));
  (S.cargas||[]).forEach(c=>nombres.add(c.ejercicio));
  return `<datalist id="ej-lib">${[...nombres].sort((a,b)=>a.localeCompare(b,"es")).map(n=>`<option value="${esc(n)}">`).join("")}</datalist>`;
}

/* ----- Progreso ----- */
function progresoView(id, admin){
  const med = (S.medic||[]).filter(m=>m.alumno_id===id).sort((a,b)=>a.fecha.localeCompare(b.fecha));
  const car = (S.cargas||[]).filter(c=>c.alumno_id===id).sort((a,b)=>a.fecha.localeCompare(b.fecha));
  const ejs = [...new Set(car.map(c=>c.ejercicio))].sort((a,b)=>a.localeCompare(b,"es"));
  const sel = ejs.includes(S.progEj[id]) ? S.progEj[id] : ejs[0];
  const has = (m,k) => m[k]!=null && m[k]!=="";
  const conDatos = CAMPOS.filter(([k]) => med.some(m=>has(m,k)));
  const medSel = conDatos.find(([k])=>k===S.progMed[id]) || conDatos[0] || CAMPOS[0];
  const medPts = med.filter(m=>has(m,medSel[0])).map(m=>({x:m.fecha, y:Number(m[medSel[0]])}));
  const carPts = car.filter(c=>c.ejercicio===sel).map(c=>({x:c.fecha, y:Number(c.kg)}));
  const filas = conDatos.map(([k,t,u]) => { const v = med.filter(m=>has(m,k)); const a=Number(v[0][k]), b=Number(v[v.length-1][k]), d=b-a;
    return `<tr><td>${t}</td><td class="num">${fmtN(a)} ${u}</td><td class="num"><b>${fmtN(b)} ${u}</b></td><td class="num ${d===0?"":"muted"}">${v.length>1?`${d>0?"+":""}${fmtN(d)}`:"—"}</td></tr>`; }).join("");
  const quien = admin ? "" : "tus ";
  return `<div class="stack">
  <div class="card stack"><div class="sec-head"><b>Peso y medidas</b><button class="btn sm primary" data-pact="med-nueva" data-id="${esc(id)}">+ Medición</button></div>
    ${conDatos.length > 1 ? `<div class="chips">${conDatos.map(([k,t])=>`<button class="chip" data-prog-med="${k}" data-prog-id="${esc(id)}" aria-pressed="${k===medSel[0]}">${t}</button>`).join("")}</div>` : ""}
    ${med.length ? lineChart(medPts, medSel[2], medSel[1]) : `<div class="empty small">${admin ? "Cargá peso y medidas para ver cómo evoluciona." : "Anotá tu peso y tus medidas (abdomen, cintura, pecho, brazos, piernas) cada 2 o 4 semanas y mirá cómo cambiás."}</div>`}
    ${filas ? `<div style="overflow-x:auto"><table class="tbl"><thead><tr><th>Medida</th><th>Primera</th><th>Última</th><th>Cambio</th></tr></thead><tbody>${filas}</tbody></table></div>` : ""}
    ${med.length ? `<details><summary class="small">Ver mediciones cargadas (${med.length})</summary><div class="list" style="margin-top:8px">${med.slice().reverse().map(m=>`<div class="row"><div class="main"><div class="name">${fdate(m.fecha)}</div><div class="muted small">${CAMPOS.filter(([k])=>has(m,k)).map(([k,t,u])=>`${t} ${fmtN(m[k])} ${u}`).join(" · ")||"Sin valores"}${m.notas?` · ${esc(m.notas)}`:""}</div></div><button class="btn sm danger" data-pact="prog-del" data-tabla="mediciones" data-id="${esc(m.id)}" aria-label="Borrar medición">✕</button></div>`).join("")}</div></details>` : ""}
  </div>
  <div class="card stack"><div class="sec-head"><b>Fuerza por ejercicio</b><button class="btn sm primary" data-pact="carga-nueva" data-id="${esc(id)}">+ Carga</button></div>
    ${ejs.length ? `<div class="chips">${ejs.map(e=>`<button class="chip" data-prog-ej="${esc(e)}" data-prog-id="${esc(id)}" aria-pressed="${e===sel}">${esc(e)}</button>`).join("")}</div>` : ""}
    ${ejs.length ? lineChart(carPts, "kg", sel) : `<div class="empty small">${admin ? "Registrá cuánto levanta en cada ejercicio para ver cómo progresa." : "Anotá cuánto levantás en tus ejercicios principales y mirá cómo subís."}</div>`}
    ${carPts.length ? `<details><summary class="small">Ver registros de ${esc(sel)} (${carPts.length})</summary><div class="list" style="margin-top:8px">${car.filter(c=>c.ejercicio===sel).reverse().map(c=>`<div class="row"><div class="main"><div class="name num">${fmtN(c.kg)} kg${c.reps?` · ${esc(c.reps)} reps`:""}</div><div class="muted small">${fdate(c.fecha)}</div></div><button class="btn sm danger" data-pact="prog-del" data-tabla="cargas" data-id="${esc(c.id)}" aria-label="Borrar registro">✕</button></div>`).join("")}</div></details>` : ""}
  </div>
  ${fotosView(id, admin)}</div>`;
}
function fotosView(id, admin){
  const fotos = (S.fotos||[]).filter(f=>f.alumno_id===id);
  const fechas = [...new Set(fotos.map(f=>f.fecha))].sort();
  const pose = S.progPose[id] || "frente";
  const de = (fecha, p) => fotos.find(f=>f.fecha===fecha && f.pose===p);
  const conPose = fechas.filter(f=>de(f,pose));
  const img = (f, cls="") => f ? `<button class="foto ${cls}" data-abrir="${esc(f.path)}" aria-label="Ver foto ${esc(f.pose)} del ${fdate(f.fecha)}"><img data-foto="${esc(f.path)}" alt=""></button>` : `<div class="foto vacia ${cls}">Sin foto</div>`;
  const comparar = conPose.length >= 2
    ? `<div class="chips">${POSES.map(([k,t])=>`<button class="chip" data-prog-pose="${k}" data-prog-id="${esc(id)}" aria-pressed="${k===pose}">${t}</button>`).join("")}</div>
       <div class="comparar"><figure>${img(de(conPose[0],pose),"grande")}<figcaption>Antes · ${fdate(conPose[0])}</figcaption></figure><figure>${img(de(conPose[conPose.length-1],pose),"grande")}<figcaption>Ahora · ${fdate(conPose[conPose.length-1])}</figcaption></figure></div>` : "";
  return `<div class="card stack"><div class="sec-head"><b>Fotos de evolución</b><button class="btn sm primary" data-pact="foto-nueva" data-id="${esc(id)}">+ Fotos</button></div>
    ${fechas.length ? comparar + (()=>{ const dia = f=>`<div class="foto-dia"><div class="sec-head"><span class="small"><b>${fdate(f)}</b>${f.slice(0,4)!==TODAY.slice(0,4)?" "+f.slice(0,4):""}</span><button class="btn sm danger" data-pact="foto-del" data-id="${esc(id)}" data-fecha="${f}" aria-label="Borrar fotos del ${fdate(f)}">✕</button></div><div class="fotos3">${POSES.map(([k,t])=>`<figure>${img(de(f,k))}<figcaption>${t}</figcaption></figure>`).join("")}</div></div>`; const rev = fechas.slice().reverse();
        return dia(rev[0]) + (rev.length>1 ? `<details><summary class="small">Ver fotos anteriores (${rev.length-1})</summary><div class="stack">${rev.slice(1).map(dia).join("")}</div></details>` : ""); })()
      : `<div class="empty small">${admin ? "Todavía no hay fotos." : "Sacate fotos de frente, perfil y espalda una vez por mes, con la misma luz y ropa, y compará el antes y el ahora."}</div>`}
    <span class="small muted">🔒 Las fotos son privadas: solo ${admin ? "el alumno y los profes las ven" : "vos y tu profe las ven"}.</span></div>`;
}
async function pintarFotos(){
  const imgs = [...document.querySelectorAll("img[data-foto]")]; if (!imgs.length) return;
  const falta = [...new Set(imgs.map(i=>i.dataset.foto))].filter(p => !S.fotoUrl[p] || S.fotoUrl[p].exp < Date.now());
  if (falta.length) {
    const { data } = await sb.storage.from("archivos").createSignedUrls(falta, 3600);
    (data||[]).forEach(d => { if (d.path) S.fotoUrl[d.path] = d.signedUrl ? { url:d.signedUrl, exp:Date.now()+50*60000 } : { url:null, exp:Date.now()+5*60000 }; });
  }
  document.querySelectorAll("img[data-foto]").forEach(i => { const u = S.fotoUrl[i.dataset.foto]; if (u && u.url && i.getAttribute("src") !== u.url) i.src = u.url; });
}
async function achicarFoto(file, max=1280){
  try {
    const bmp = await createImageBitmap(file, { imageOrientation:"from-image" });
    const k = Math.min(1, max/Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width*k); c.height = Math.round(bmp.height*k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(b => r(b || file), "image/jpeg", 0.82));
  } catch { return file; }
}
function fotoForm(id){
  openSheet("Fotos de evolución", `<form id="ff" class="stack">
    <label class="f">Fecha<input id="ff-fecha" type="date" value="${TODAY}"></label>
    ${POSES.map(([k,t])=>`<label class="f">${t}<input id="ff-${k}" type="file" accept="image/*"></label>`).join("")}
    <span class="small muted">Podés subir una, dos o las tres. Consejo: misma luz, misma ropa y a la misma distancia cada vez.</span>
    <div class="actions"><button class="btn primary" type="submit" id="ff-ok">Guardar fotos</button></div></form>`, () => {
    $("#ff").onsubmit = async e => {
      e.preventDefault();
      const fecha = $("#ff-fecha").value || TODAY;
      const sel = POSES.map(([k])=>[k, $("#ff-"+k).files[0]]).filter(([,f])=>f);
      if (!sel.length) return toast("Elegí al menos una foto");
      const btn = $("#ff-ok"); btn.disabled = true; btn.textContent = "Subiendo…";
      let ok = 0;
      for (const [pose, f] of sel) {
        const blob = await achicarFoto(f);
        const path = `${id}/progreso/${fecha}-${pose}-${Date.now()}.jpg`;
        const up = await sb.storage.from("archivos").upload(path, blob, { contentType:"image/jpeg" });
        if (up.error) { toast("No se pudo subir: " + errMsg(up.error)); continue; }
        const viejas = (S.fotos||[]).filter(x=>x.alumno_id===id && x.fecha===fecha && x.pose===pose);
        const ins = await sb.from("fotos_progreso").insert({ alumno_id:id, fecha, pose, path });
        if (ins.error) { await sb.storage.from("archivos").remove([path]); toast("No se pudo guardar: " + errMsg(ins.error)); continue; }
        if (viejas.length) { await sb.from("fotos_progreso").delete().in("id", viejas.map(x=>x.id)); await sb.storage.from("archivos").remove(viejas.map(x=>x.path)); }
        ok++;
      }
      if (ok) { toast(ok===1 ? "Foto guardada" : `${ok} fotos guardadas`); closeSheet(); }
      else { btn.disabled = false; btn.textContent = "Guardar fotos"; }
      await recargar();
    };
  });
}
async function fotoCuadrada(file, lado=400){
  try {
    const bmp = await createImageBitmap(file, { imageOrientation:"from-image" });
    const m = Math.min(bmp.width, bmp.height), k = Math.min(lado, m);
    const c = document.createElement("canvas"); c.width = c.height = k;
    c.getContext("2d").drawImage(bmp, (bmp.width-m)/2, (bmp.height-m)/2, m, m, 0, 0, k, k);
    return await new Promise(r => c.toBlob(b => r(b || file), "image/jpeg", 0.85));
  } catch { return file; }
}
function perfilForm(id){
  const path = fotoPerfil(id), tiene = S.fotoUrl[path] && S.fotoUrl[path].url;
  const a = S.alumnos.get(id) || S.ficha || {};
  openSheet("Foto de perfil", `<form id="fpf" class="stack">
    <div style="display:flex;justify-content:center">${avatar({id, nombre:a.nombre}, true).replace('class="avatar grande"','class="avatar enorme"')}</div>
    <label class="f">Elegí una foto o sacate una<input id="fpf-file" type="file" accept="image/*"></label>
    <span class="small muted">Se recorta en cuadrado, centrada. La ven ${S.role==="admin" ? "el alumno y los profes" : "vos y tu profe"}.</span>
    <div class="actions"><button class="btn primary" type="submit" id="fpf-ok">Guardar foto</button>${tiene?`<button class="btn danger" type="button" id="fpf-del">Quitar foto</button>`:""}</div></form>`, () => {
    pintarFotos();
    const listo = async msg => { delete S.fotoUrl[path]; toast(msg); closeSheet(); await recargar(); };
    $("#fpf").onsubmit = async e => {
      e.preventDefault();
      const f = $("#fpf-file").files[0]; if (!f) return toast("Elegí una foto");
      const btn = $("#fpf-ok"); btn.disabled = true; btn.textContent = "Subiendo…";
      const up = await sb.storage.from("archivos").upload(path, await fotoCuadrada(f), { contentType:"image/jpeg", upsert:true, cacheControl:"60" });
      if (up.error) { btn.disabled = false; btn.textContent = "Guardar foto"; return toast("No se pudo subir: " + errMsg(up.error)); }
      await listo("Foto guardada");
    };
    const del = $("#fpf-del"); if (del) del.onclick = async () => {
      const r = await sb.storage.from("archivos").remove([path]);
      if (r.error) return toast("No se pudo quitar: " + errMsg(r.error));
      await listo("Foto quitada");
    };
  });
}
function borrarFotos(id, fecha){
  const lista = (S.fotos||[]).filter(f=>f.alumno_id===id && f.fecha===fecha);
  openSheet("Borrar fotos", `<p>¿Borrar las fotos del <b>${fdate(fecha)}</b>? No se pueden recuperar.</p><div class="actions"><button class="btn danger" id="bf-ok">Borrar fotos</button></div>`, () => {
    $("#bf-ok").onclick = async () => {
      await sb.storage.from("archivos").remove(lista.map(f=>f.path));
      if (await run(() => sb.from("fotos_progreso").delete().in("id", lista.map(f=>f.id)), "Fotos borradas")) closeSheet();
    };
  });
}
document.addEventListener("click", async e => {
  const c = e.target.closest("[data-prog-ej],[data-prog-med],[data-prog-pose]");
  if (c) { const id = c.dataset.progId;
    if (c.dataset.progEj) S.progEj[id] = c.dataset.progEj;
    if (c.dataset.progMed) S.progMed[id] = c.dataset.progMed;
    if (c.dataset.progPose) S.progPose[id] = c.dataset.progPose;
    return render(); }
  const t = e.target.closest("[data-pact]"); if (!t) return;
  const act = t.dataset.pact, id = t.dataset.id;
  if (act==="med-nueva") medicionForm(id);
  else if (act==="carga-nueva") cargaForm(id);
  else if (act==="foto-nueva") fotoForm(id);
  else if (act==="perfil-foto") perfilForm(id);
  else if (act==="foto-del") borrarFotos(id, t.dataset.fecha);
  else if (act==="prog-del") { if (await borrar(t.dataset.tabla, id)) toast("Registro borrado"); }
});
function medicionForm(id){
  openSheet("Nueva medición", `<form id="fm" class="stack">
    <label class="f">Fecha<input id="fm-fecha" type="date" value="${TODAY}"></label>
    <div class="grid2">${CAMPOS.map(([k,t,u])=>`<label class="f">${t} (${u})<input id="fm-${k}" inputmode="decimal" placeholder="—"></label>`).join("")}</div>
    <label class="f">Notas<input id="fm-notas" placeholder="Opcional"></label>
    <span class="small muted">Completá solo lo que midas. Para comparar bien: a la mañana, en ayunas, y el abdomen a la altura del ombligo.</span>
    <div class="actions"><button class="btn primary" type="submit">Guardar medición</button></div></form>`, () => {
    $("#fm").onsubmit = async e => {
      e.preventDefault();
      const d = { alumno_id:id, fecha:$("#fm-fecha").value||TODAY, notas:$("#fm-notas").value.trim()||null };
      let alguno = false, malo = null;
      CAMPOS.forEach(([k]) => { const v = $("#fm-"+k).value.replace(",",".").trim(); if (v!=="") { d[k] = parseFloat(v); alguno = true; if (!/^\d+(\.\d+)?\s*(kg|cm|%)?$/i.test(v)) malo = malo || k; } });
      if (malo) { $("#fm-"+malo).focus(); return toast("Revisá ese valor: poné solo el número"); }
      if (!alguno) return toast("Cargá al menos un valor");
      if (await guardar("mediciones", d)) closeSheet();
    };
  });
}
function cargaForm(id){
  const a = S.alumnos.get(id) || (S.ficha && S.ficha.id===id ? S.ficha : {});
  const deRutina = ((a.rutina&&a.rutina.dias)||[]).flatMap(d=>(d.ejercicios||[]).map(x=>x.nombre)).filter(Boolean);
  openSheet("Registrar carga", `<form id="fc" class="stack">
    <label class="f">Ejercicio<input id="fc-ej" list="ej-lib" required placeholder="Sentadilla" value="${esc(S.progEj[id]||deRutina[0]||"")}" autocomplete="off"></label>
    ${datalistEjercicios().replace('<datalist id="ej-lib">', `<datalist id="ej-lib">${deRutina.map(n=>`<option value="${esc(n)}">`).join("")}`)}
    <div class="grid2"><label class="f">Peso levantado (kg)<input id="fc-kg" inputmode="decimal" required></label><label class="f">Repeticiones<input id="fc-reps" placeholder="8"></label></div>
    <label class="f">Fecha<input id="fc-fecha" type="date" value="${TODAY}"></label>
    <div class="actions"><button class="btn primary" type="submit">Guardar carga</button></div></form>`, () => {
    $("#fc").onsubmit = async e => {
      e.preventDefault();
      const kgTxt = $("#fc-kg").value.replace(",",".").trim(), kg = /^\d+(\.\d+)?\s*(kg)?$/i.test(kgTxt) ? parseFloat(kgTxt) : 0; const ej = $("#fc-ej").value.trim();
      if (!ej || !kg) return toast("Completá el ejercicio y el peso (solo el número)");
      S.progEj[id] = ej;
      if (await guardar("cargas", { alumno_id:id, ejercicio:ej, kg, reps:$("#fc-reps").value.trim()||null, fecha:$("#fc-fecha").value||TODAY })) closeSheet();
    };
  });
}

/* ----- Reportes ----- */
function masTabs(cual){ return `<div class="chips" style="margin-top:14px">${[["avisos","📢 Avisos"],["rutinas","Rutinas modelo"],["ejercicios","Ejercicios"],["reportes","Reportes"]].map(([k,t])=>`<a class="chip" href="#${k}" aria-pressed="${cual===k}">${t}</a>`).join("")}</div>`; }
function vReportes(){
  const m = S.repMes || TODAY.slice(0,7);
  const delMes = S.pagos.filter(p=>p.fecha.startsWith(m));
  const total = delMes.reduce((s,p)=>s+(p.monto||0),0);
  const prev = S.pagos.filter(p=>p.fecha.startsWith(mesMenos(m,1))).reduce((s,p)=>s+(p.monto||0),0);
  const porMedio = {}; delMes.forEach(p=>porMedio[p.medio||"Otro"]=(porMedio[p.medio||"Otro"]||0)+(p.monto||0));
  const seis = [5,4,3,2,1,0].map(k=>{ const mm=mesMenos(m,k); return {label:mesCorto(mm), value:S.pagos.filter(p=>p.fecha.startsWith(mm)).reduce((s,p)=>s+(p.monto||0),0), sel:k===0}; });
  const al = activos();
  const deud = al.map(a=>[a,estado(a)]).filter(([,e])=>e.k==="bad").sort((x,y)=>(x[1].d??-9999)-(y[1].d??-9999));
  const ultima = id => { let u=null; for (const [f,x] of S.asist) if (x.ids.includes(id) && (!u || f>u)) u=f; return u; };
  const hace14 = iso(new Date(Date.now()-14*86400000));
  const sinAsist = ![...S.asist.values()].some(x=>x.ids.length);
  const ausentes = sinAsist ? [] : al.map(a=>[a, ultima(a.id)]).filter(([a,u]) => (u ? u < hace14 : (a.alta||"") < hace14)).sort((x,y)=>(x[1]||"").localeCompare(y[1]||""));
  const altas = [...S.alumnos.values()].filter(a=>!a.pendiente && (a.alta||"").startsWith(m));
  const asisMes = [...S.asist.values()].filter(x=>x.fecha.startsWith(m) && x.ids.length);
  const visitas = asisMes.reduce((s,x)=>s+x.ids.length,0);
  return `${masTabs("reportes")}
  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h2>Reporte de ${esc(mesNombre(m))}</h2><input type="month" id="rep-mes" value="${m}" max="${TODAY.slice(0,7)}" style="max-width:180px" aria-label="Mes del reporte"></div>
  <div class="band" style="margin-top:0">
    <div class="cell"><small>Cobrado en el mes</small><b>${money(total)}</b><small>${delMes.length} ${delMes.length===1?"pago":"pagos"}${prev?` · ${total>=prev?"+":""}${Math.round((total-prev)/prev*100)}% vs. mes anterior`:""}</small></div>
    <div class="cell"><small>Asistencias en el mes</small><b>${visitas}</b><small>${asisMes.length} días con clase${asisMes.length?` · ${fmtN(visitas/asisMes.length)} por día`:""}</small></div>
  </div>
  <div class="card stack" style="margin-top:10px"><b>Cobrado por mes</b>${barChart(seis)}
    ${Object.keys(porMedio).length?`<div class="small muted">${Object.entries(porMedio).map(([k,v])=>`${esc(k)}: <span class="num">${money(v)}</span>`).join(" · ")}</div>`:""}</div>
  <h2>Deudores hoy <span class="muted small" style="font-family:var(--font-body);text-transform:none;letter-spacing:0">${deud.length} · al menos ${money(deud.reduce((s,[a])=>s+(a.cuota||0),0))}</span></h2>
  <div class="list">${deud.length?deud.map(([a,e])=>{ const wa=waLink(a.telefono, recordatorio(a)); return `<div class="row"><div class="main"><div class="name">${esc(a.nombre)}</div><div class="muted small">${esc(e.t)} · ${money(a.cuota)}</div>${avisado(a)}</div><div class="actions">${wa?`<a class="btn sm" href="${esc(wa)}" target="_blank" rel="noopener">Avisar</a>`:""}<button class="btn sm primary" data-act="pago" data-id="${esc(a.id)}">Cobrar</button></div></div>`; }).join(""):`<div class="empty">No hay deudores. Todos están al día.</div>`}</div>
  <h2>Dejaron de venir <span class="muted small" style="font-family:var(--font-body);text-transform:none;letter-spacing:0">más de 14 días sin asistir</span></h2>
  <div class="list">${ausentes.length?ausentes.map(([a,u])=>{ const wa=waLink(a.telefono, `Hola ${a.nombre.split(" ")[0]}! Te extrañamos en ${GYM}. ¿Cómo andás? ¿Te esperamos esta semana?`); return `<div class="row link" data-go="alumno-${esc(a.id)}" tabindex="0"><div class="main"><div class="name">${esc(a.nombre)}</div><div class="muted small">${u?`Última vez: ${fdate(u)} (hace ${daysBetween(u,TODAY)} días)`:"Nunca registró asistencia"}</div></div>${wa?`<a class="btn sm" href="${esc(wa)}" target="_blank" rel="noopener">Escribirle</a>`:""}</div>`; }).join(""):`<div class="empty">${sinAsist ? "Todavía no tomaste asistencia. Cuando la uses, acá ves quién dejó de venir." : "Todos tus alumnos activos vinieron en las últimas dos semanas."}</div>`}</div>
  <h2>Altas del mes <span class="muted small" style="font-family:var(--font-body);text-transform:none;letter-spacing:0">${altas.length}</span></h2>
  <div class="list">${altas.length?altas.map(a=>`<div class="row link" data-go="alumno-${esc(a.id)}" tabindex="0"><div class="main"><div class="name">${esc(a.nombre)}</div><div class="muted small">Alta el ${fdate(a.alta)} · ${esc(a.plan||"")}</div></div></div>`).join(""):`<div class="empty">No hubo altas en ${esc(mesNombre(m))}.</div>`}</div>`;
}
document.addEventListener("change", e => { if (e.target.id==="rep-mes"){ S.repMes = e.target.value || TODAY.slice(0,7); render(); } });

/* ----- Biblioteca de ejercicios ----- */
function vEjercicios(){
  const q = (S.qEj||"").toLowerCase();
  const lista = (S.biblio||[]).filter(e=>!q || e.nombre.toLowerCase().includes(q) || (e.grupo||"").toLowerCase().includes(q)).sort((a,b)=>a.nombre.localeCompare(b.nombre,"es"));
  const gi = g => { const i = GRUPOS.indexOf(g); return i < 0 ? 99 : i; };
  const grupos = [...new Set(lista.map(e=>e.grupo||"Otros"))].sort((a,b)=>gi(a)-gi(b) || a.localeCompare(b,"es"));
  return `${masTabs("ejercicios")}
  <h2>Biblioteca de ejercicios</h2>
  <p class="small muted" style="margin-top:-4px">Cada ejercicio con foto o video aparece con su miniatura y <b>▶ Video</b> en la rutina de tus alumnos, cuando el nombre coincide.</p>
  <div class="toolbar"><input id="buscar-ej" type="search" placeholder="Buscar ejercicio o grupo" value="${esc(S.qEj||"")}"><button class="btn primary" data-act="ej-nuevo">Nuevo ejercicio</button></div>
  ${lista.length ? grupos.map(g=>`<h3 style="margin:14px 0 6px">${esc(g)}</h3><div class="list">${lista.filter(e=>(e.grupo||"Otros")===g).map(e=>`<div class="row">${e.foto_path?`<span class="ej-thumb"><img data-foto="${esc(e.foto_path)}" alt=""></span>`:""}<div class="main"><div class="name">${esc(e.nombre)}</div>${e.descripcion?`<div class="muted small">${esc(e.descripcion)}</div>`:""}</div><div class="actions">${videoDe(e.nombre)||`<span class="small muted">sin video</span>`}<button class="btn sm" data-act="ej-editar" data-id="${esc(e.id)}">Editar</button></div></div>`).join("")}</div>`).join("")
   : `<div class="empty card">${(S.biblio||[]).length ? "Ningún ejercicio coincide con la búsqueda." : "Todavía no cargaste ejercicios. Tocá <b>Nuevo ejercicio</b> y pegá el link de un video corto."}</div>`}`;
}
document.addEventListener("input", e => { if (e.target.id==="buscar-ej"){ S.qEj = e.target.value; const pos=e.target.selectionStart; render(); const b=$("#buscar-ej"); if(b){ b.focus(); b.setSelectionRange(pos,pos);} } });
function ejercicioForm(ej){
  const n = !ej; ej = ej || {nombre:"",grupo:"",descripcion:"",video_url:""};
  openSheet(n ? "Nuevo ejercicio" : "Editar ejercicio", `<form id="fe" class="stack">
    <label class="f">Nombre (igual que en las rutinas)<input id="fe-nombre" required value="${esc(ej.nombre)}" autocomplete="off"></label>
    <label class="f">Grupo muscular<input id="fe-grupo" list="grupos" value="${esc(ej.grupo)}" placeholder="Piernas"></label>
    <datalist id="grupos">${GRUPOS.map(g=>`<option value="${g}">`).join("")}</datalist>
    <label class="f">Indicaciones (opcional)<textarea id="fe-desc" placeholder="Espalda recta, bajar hasta 90°…">${esc(ej.descripcion)}</textarea></label>
    <label class="f">Link del video (YouTube, Instagram, Drive…)<input id="fe-url" type="url" value="${esc(ej.video_url)}" placeholder="https://youtu.be/..."></label>
    <label class="f">O subí un video corto desde el celular (hasta 20 MB)<input id="fe-file" type="file" accept="video/*"></label>
    ${ej.video_path ? `<span class="small muted">Ya tiene un video subido. Si subís otro, se reemplaza.</span>` : ""}
    <label class="f">Foto del ejercicio (se ve como miniatura en las rutinas)<input id="fe-foto" type="file" accept="image/*"></label>
    ${ej.foto_path ? `<div class="sec-head"><span class="ej-thumb"><img data-foto="${esc(ej.foto_path)}" alt=""></span><span class="small muted" style="flex:1">Ya tiene foto. Si subís otra, se reemplaza.</span><button class="btn sm danger" type="button" id="fe-sinfoto">Quitar foto</button></div>` : ""}
    <div class="actions"><button class="btn primary" type="submit" id="fe-ok">${n?"Agregar ejercicio":"Guardar cambios"}</button>${n?"":`<button class="btn danger" type="button" id="fe-del">Borrar</button>`}</div></form>`, () => {
    $("#fe").onsubmit = async e => {
      e.preventDefault();
      const d = { nombre:$("#fe-nombre").value.trim(), grupo:$("#fe-grupo").value.trim()||null, descripcion:$("#fe-desc").value.trim()||null, video_url:$("#fe-url").value.trim()||null };
      if (!d.nombre) return;
      const f = $("#fe-file").files[0];
      if (f) {
        if (f.size > 20*1048576) return toast("El video pesa más de 20 MB. Probá con uno más corto o pegá un link.");
        const b=$("#fe-ok"); b.disabled=true; b.textContent="Subiendo video…";
        const v = await subirVideo(f); b.disabled=false; b.textContent="Guardar";
        if (!v) return;
        Object.assign(d, { video_url: null, video_path: null }, v);
      }
      const ff = $("#fe-foto").files[0];
      if (ff) {
        const b=$("#fe-ok"); b.disabled=true; b.textContent="Subiendo foto…";
        const blob = await achicarFoto(ff, 600);
        const path = `biblioteca/fotos/${Date.now()}.jpg`;
        const up = await sb.storage.from("archivos").upload(path, blob, { contentType:"image/jpeg" });
        b.disabled=false; b.textContent="Guardar";
        if (up.error) return toast("No se pudo subir la foto: " + errMsg(up.error));
        d.foto_path = path;
      } else if (ej.quitarFoto) d.foto_path = null;
      if (await guardar("ejercicios", d, n ? null : ej.id)) closeSheet();
    };
    if (!n) $("#fe-del").onclick = async () => { if (await borrar("ejercicios", ej.id)) closeSheet(); };
    const sf = $("#fe-sinfoto"); if (sf) sf.onclick = () => { ej.quitarFoto = true; sf.closest(".sec-head").innerHTML = `<span class="small muted">La foto se quita al guardar.</span>`; };
    pintarFotos();
  });
}

/* ----- Rutinas modelo ----- */
const nEj = r => ((r && r.dias) || []).reduce((s,d)=>s+(d.ejercicios||[]).length, 0);
const conModelo = id => [...S.alumnos.values()].filter(a => a.rutina && a.rutina.modelo_id === id);
const plural = (n, uno, varios) => `${n} ${n===1?uno:varios}`;
function vRutinas(){
  if (S.editRutina && S.draft && S.draft.modelo) return `${masTabs("rutinas")}
    <h2>${S.draft.modeloId ? "Editar" : "Nueva"} rutina modelo</h2>
    <div class="card stack" style="margin-bottom:10px"><label class="f">Nombre de la rutina<input id="rm-nombre" value="${esc(S.draft.nombre||"")}" placeholder="Ej: Full Body principiante" autocomplete="off"></label>
    <span class="small muted">Armá los días (por ejemplo "Lunes · Rutina A") y sus ejercicios. Después la asignás a todos los alumnos que quieras de un toque.</span></div>
    <div id="rt">${rutinaEditor()}</div>`;
  const ms = (S.modelos||[]).slice().sort((a,b)=>a.nombre.localeCompare(b.nombre,"es"));
  return `${masTabs("rutinas")}
  <h2>Rutinas modelo</h2>
  <p class="small muted" style="margin-top:-4px">Armá una rutina una sola vez y asignala a varios alumnos juntos. Si después querés ajustarla para uno solo, la editás desde su ficha.</p>
  <div class="actions"><button class="btn primary" data-act="rm-nueva">+ Nueva rutina modelo</button></div>
  ${ms.length ? `<div class="stack" style="margin-top:12px">${ms.map(m=>{ const dias=(m.rutina&&m.rutina.dias)||[]; const n=conModelo(m.id).length;
    return `<div class="card stack"><div><b style="font-size:17px">${esc(m.nombre)}</b><div class="muted small">${plural(dias.length,"día","días")} · ${plural(nEj(m.rutina),"ejercicio","ejercicios")} · ${n ? `<b>la tienen ${plural(n,"alumno","alumnos")}</b>` : "sin asignar"}</div>${dias.length?`<div class="small" style="margin-top:4px">${dias.map(d=>esc(d.nombre)).join(" · ")}</div>`:""}</div>
      <details><summary class="small">Ver ejercicios</summary><div style="margin-top:8px">${rutinaView(m)}</div></details>
      <div class="actions"><button class="btn sm primary" data-act="rm-asignar" data-id="${esc(m.id)}">Asignar a alumnos</button><button class="btn sm" data-act="rm-editar" data-id="${esc(m.id)}">Editar</button><button class="btn sm danger" data-act="rm-borrar" data-id="${esc(m.id)}">Borrar</button></div></div>`; }).join("")}</div>`
   : `<div class="empty card" style="margin-top:12px">Todavía no armaste rutinas modelo. Tocá <b>Nueva rutina modelo</b>, o abrí la ficha de un alumno que ya tenga rutina y tocá <b>Guardar como modelo</b>.</div>`}`;
}
function editarModelo(m){
  const base = m && m.rutina && m.rutina.dias && m.rutina.dias.length ? m.rutina : { dias:[{ nombre:"Lunes · Rutina A", ejercicios:[{nombre:"",series:"",reps:"",carga:"",descanso:""}] }] };
  S.draft = JSON.parse(JSON.stringify({ dias: base.dias }));
  S.draft.modelo = true; S.draft.modeloId = m ? m.id : null; S.draft.nombre = m ? m.nombre : "";
  S.editRutina = true;
  render(); window.scrollTo(0,0);
}
async function guardarModelo(dias){
  const nombre = (S.draft.nombre||"").trim();
  if (!nombre) { toast("Ponele un nombre a la rutina"); $("#rm-nombre")?.focus(); return; }
  if (!dias.length) return toast("Agregá al menos un ejercicio");
  const borrador = S.draft, mid = borrador.modeloId; if (guardando) return; guardando = true;
  const rutina = { dias };
  const r = mid ? await sb.from("rutinas_modelo").update({ nombre, rutina }).eq("id", mid).select().single()
                : await sb.from("rutinas_modelo").insert({ nombre, rutina }).select().single();
  guardando = false;
  if (r.error) return toast("No se pudo guardar, tu rutina sigue acá: " + errMsg(r.error));
  if (S.draft === borrador) { S.editRutina=false; S.draft=null; }
  toast("Rutina modelo guardada");
  await recargar();
  // Si ya la tenían alumnos, ofrecer actualizársela.
  const ya = mid ? conModelo(mid).map(a=>a.id) : [];
  asignarModelo(r.data, ya.length ? ya : null, !!ya.length);
}
function asignarModelo(m, pre, cambio){
  if (!m) return;
  const al = activos();
  const sel = new Set(pre || conModelo(m.id).map(a=>a.id));
  const planes = [...new Set(al.map(a=>a.plan).filter(Boolean))].sort();
  const tiene = a => a.rutina && a.rutina.modelo_id === m.id ? `<span class="pill ok">Ya la tiene</span>` : (a.rutina && a.rutina.dias && a.rutina.dias.length) ? `Tiene: ${esc(a.rutina.modelo || "rutina propia")}` : "Sin rutina";
  openSheet(`Asignar "${m.nombre}"`, `<div class="stack">
    ${cambio ? `<div class="notice"><span>Cambiaste la rutina. ¿Se la actualizamos a los alumnos que ya la tenían? Están marcados abajo.</span></div>` : ""}
    <input id="asg-q" type="search" placeholder="Buscar alumno" autocomplete="off">
    <div class="chips"><button class="chip" type="button" data-asg="todos">Todos</button><button class="chip" type="button" data-asg="ninguno">Ninguno</button>${planes.map(p=>`<button class="chip" type="button" data-asg-plan="${esc(p)}">${esc(p)}</button>`).join("")}</div>
    <div class="list asg-list">${al.length ? al.map(a=>`<label class="row asg-row" data-n="${esc(a.nombre.toLowerCase())}"><input type="checkbox" value="${esc(a.id)}" data-plan="${esc(a.plan||"")}" ${sel.has(a.id)?"checked":""}><div class="main"><div class="name">${esc(a.nombre)}</div><div class="muted small">${tiene(a)}</div></div></label>`).join("") : `<div class="empty">No tenés alumnos activos.</div>`}</div>
    <span class="small muted">La rutina reemplaza la que tenga cada alumno elegido. Les llega un aviso al celular.</span>
    <button class="btn primary" id="asg-ok" style="justify-content:center">Asignar</button></div>`, () => {
    const boxes = () => [...document.querySelectorAll(".asg-row input")];
    const upd = () => { const n = boxes().filter(b=>b.checked).length; const b = $("#asg-ok"); b.textContent = n ? `Asignar a ${plural(n,"alumno","alumnos")}` : "Elegí al menos un alumno"; b.disabled = !n; };
    $("#asg-q").oninput = e => { const q = e.target.value.toLowerCase(); document.querySelectorAll(".asg-row").forEach(r => r.hidden = q && !r.dataset.n.includes(q)); };
    document.querySelectorAll("[data-asg]").forEach(c => c.onclick = () => { boxes().forEach(b => { if (!b.closest(".asg-row").hidden) b.checked = c.dataset.asg==="todos"; }); upd(); });
    document.querySelectorAll("[data-asg-plan]").forEach(c => c.onclick = () => { boxes().forEach(b => { if (b.dataset.plan===c.dataset.asgPlan) b.checked = true; }); upd(); });
    document.querySelector(".asg-list").addEventListener("change", upd);
    upd();
    $("#asg-ok").onclick = async () => {
      const ids = boxes().filter(b=>b.checked).map(b=>b.value); if (!ids.length) return;
      const b = $("#asg-ok"); b.disabled = true; b.textContent = "Asignando…";
      const ok = await run(() => sb.from("alumnos").update({ rutina:{ dias:m.rutina.dias, modelo_id:m.id, modelo:m.nombre }, rutina_actualizada:TODAY }).in("id", ids), `Listo: "${m.nombre}" asignada a ${plural(ids.length,"alumno","alumnos")}`);
      if (ok) { closeSheet(); sb.functions.invoke("avisos-generales", { body:{ rutina_ids:ids, nombre:m.nombre } }).catch(() => {}); }
      else upd();
    };
  });
}
function borrarModelo(m){
  if (!m) return; const n = conModelo(m.id).length;
  openSheet("Borrar rutina modelo", `<p>¿Borrar <b>${esc(m.nombre)}</b>?${n ? ` Los ${plural(n,"alumno","alumnos")} que la tienen <b>la siguen viendo</b>: solo se borra el modelo.` : ""}</p><div class="actions"><button class="btn danger" id="rmb-ok">Borrar</button></div>`, () => {
    $("#rmb-ok").onclick = async () => { if (await borrar("rutinas_modelo", m.id)) closeSheet(); };
  });
}
function usarModelo(a){
  if (!a) return;
  const ms = (S.modelos||[]).slice().sort((x,y)=>x.nombre.localeCompare(y.nombre,"es"));
  const tiene = a.rutina && a.rutina.dias && a.rutina.dias.length;
  openSheet(`Rutina modelo para ${a.nombre.split(" ")[0]}`, ms.length ? `<div class="stack">${tiene?`<span class="small muted">Reemplaza la rutina que tiene ahora.</span>`:""}<div class="list">${ms.map(m=>`<div class="row"><div class="main"><div class="name">${esc(m.nombre)}</div><div class="muted small">${((m.rutina&&m.rutina.dias)||[]).map(d=>esc(d.nombre)).join(" · ")}</div></div><button class="btn sm primary" data-usar="${esc(m.id)}">Usar</button></div>`).join("")}</div></div>`
    : `<p>Todavía no tenés rutinas modelo.</p><div class="actions"><a class="btn primary" href="#rutinas" id="um-ir">Armar una</a></div>`, () => {
    const ir = $("#um-ir"); if (ir) ir.onclick = closeSheet;
    document.querySelectorAll("[data-usar]").forEach(b => b.onclick = async () => {
      const m = ms.find(x=>x.id===b.dataset.usar); b.disabled = true;
      if (await run(() => sb.from("alumnos").update({ rutina:{ dias:m.rutina.dias, modelo_id:m.id, modelo:m.nombre }, rutina_actualizada:TODAY }).eq("id", a.id), "Rutina asignada")) {
        closeSheet(); sb.functions.invoke("avisos-generales", { body:{ rutina_ids:[a.id], nombre:m.nombre } }).catch(() => {});
      }
    });
  });
}
function modeloDesdeAlumno(a){
  if (!a) return;
  openSheet("Guardar como rutina modelo", `<form id="fmd" class="stack"><span class="small">Se guarda una copia de la rutina de <b>${esc(a.nombre)}</b> para asignarla a otros alumnos.</span>
    <label class="f">Nombre<input id="md-nombre" required value="${esc(a.rutina.modelo || "")}" placeholder="Ej: Full Body principiante" autocomplete="off"></label>
    <div class="actions"><button class="btn primary" type="submit">Guardar modelo</button></div></form>`, () => {
    $("#md-nombre").focus();
    $("#fmd").onsubmit = async e => { e.preventDefault(); const nombre = $("#md-nombre").value.trim(); if (!nombre) return;
      if (await run(() => sb.from("rutinas_modelo").insert({ nombre, rutina:{ dias:a.rutina.dias } }), "Rutina modelo guardada")) closeSheet(); };
  });
}

/* ----- Avisos a todos los alumnos ----- */
const avisosVigentes = () => (S.avisos||[]).filter(v => v.hasta ? v.hasta >= TODAY : daysBetween(diaAR(v.created_at), TODAY) <= 7);
function vAvisos(){
  const en7 = iso(new Date(parse(TODAY).getTime()+7*86400000));
  const n = activos().length;
  return `${masTabs("avisos")}
  <h2>Aviso a todos los alumnos</h2>
  <form id="fav" class="card stack">
    <label class="f">Mensaje<textarea id="av-msg" required maxlength="400" placeholder="Ej: El lunes 8 es feriado y el gym está cerrado. ¡Nos vemos el martes!"></textarea></label>
    <label class="f">Que se vea en la app hasta<input id="av-hasta" type="date" value="${en7}" min="${TODAY}"></label>
    <span class="small muted">Lo ven arriba de todo al abrir la app tus ${plural(n,"alumno activo","alumnos activos")}, les llega por mail, y como notificación a los que tienen los avisos activados.</span>
    <button class="btn primary" type="submit" id="av-ok" style="justify-content:center">📢 Enviar a todos</button>
  </form>
  <h2>Avisos enviados</h2>
  <div class="list">${(S.avisos||[]).length ? S.avisos.map(v=>{ const vig = avisosVigentes().includes(v);
    return `<div class="row"><div class="main"><div class="name aviso-txt">${esc(v.mensaje)}</div><div class="muted small">Enviado el ${fdate(diaAR(v.created_at))} · ${vig ? `<span class="pill ok">Visible</span> hasta ${fdate(v.hasta)}` : "ya no se muestra"}</div></div><button class="btn sm danger" data-act="av-del" data-id="${esc(v.id)}" aria-label="Borrar aviso">✕</button></div>`; }).join("")
   : `<div class="empty">Todavía no mandaste avisos.</div>`}</div>`;
}
document.addEventListener("submit", async e => {
  if (e.target.id !== "fav") return;
  e.preventDefault();
  const mensaje = $("#av-msg").value.trim(), hasta = $("#av-hasta").value || TODAY;
  if (!mensaje) return;
  const b = $("#av-ok"); b.disabled = true; b.textContent = "Enviando…";
  const { data, error } = await sb.from("avisos_generales").insert({ mensaje, hasta }).select().single();
  if (error) { b.disabled = false; b.textContent = "📢 Enviar a todos"; return toast("No se pudo enviar: " + errMsg(error)); }
  const r = await sb.functions.invoke("avisos-generales", { body:{ aviso_id:data.id } }).catch(e => ({ error:e }));
  const d = r && !r.error && r.data ? r.data : null;
  const partes = d ? [d.mails ? plural(d.mails,"mail","mails") : "", d.enviados ? plural(d.enviados,"celular","celulares") : ""].filter(Boolean) : [];
  toast(partes.length ? `Aviso enviado: llegó a ${partes.join(" y ")}` : "Aviso publicado en la app");
  await recargar();
});
function borrarAviso(v){
  if (!v) return;
  openSheet("Borrar aviso", `<p>¿Borrar este aviso? Los alumnos dejan de verlo en la app.</p><p class="small muted">${esc(v.mensaje)}</p><div class="actions"><button class="btn danger" id="avb-ok">Borrar aviso</button></div>`, () => {
    $("#avb-ok").onclick = async () => { if (await borrar("avisos_generales", v.id)) closeSheet(); };
  });
}

/* ----- Cumpleaños ----- */
const esCumple = (nac, dia=TODAY) => !!nac && nac.slice(5) === dia.slice(5);
const edad = nac => { if (!nac) return null; const [y,m,d] = nac.split("-").map(Number); const h = parse(TODAY); let e = h.getFullYear()-y; if (h.getMonth()+1<m || (h.getMonth()+1===m && h.getDate()<d)) e--; return e; };
function proximosCumples(dias){
  return activos().filter(a=>a.nacimiento).map(a=>{ let k=0; for (; k<=dias; k++){ if (esCumple(a.nacimiento, iso(new Date(parse(TODAY).getTime()+k*86400000)))) break; } return [a,k]; }).filter(([,k])=>k<=dias).sort((x,y)=>x[1]-y[1]);
}
function cumplesInicio(){
  const prox = proximosCumples(7); if (!prox.length) return "";
  return `<h2>Cumpleaños</h2><div class="list">${prox.map(([a,k])=>{ const wa = waLink(a.telefono, `¡Feliz cumpleaños, ${a.nombre.split(" ")[0]}! 🎉 Todo el equipo de ${GYM} te desea un gran día.`);
    return `<div class="row"><div class="avatar">🎂</div><div class="main"><div class="name">${esc(a.nombre)}</div><div class="muted small">${k===0?"<b>¡Hoy!</b> Ya le llega el saludo de la app":k===1?"Mañana":`En ${k} días`} · cumple ${edad(a.nacimiento)+(k===0?0:1)}</div></div>${k===0&&wa?`<a class="btn sm" href="${esc(wa)}" target="_blank" rel="noopener">Saludar</a>`:""}</div>`; }).join("")}</div>`;
}

/* ----- Acciones de administrador ----- */
async function accionesExtra(act, t){
  const id = t.dataset.id;
  if (act==="ej-nuevo") ejercicioForm();
  else if (act==="ej-editar") ejercicioForm((S.biblio||[]).find(e=>e.id===id));
  else if (act==="rm-nueva" || act==="rm-editar") editarModelo((S.modelos||[]).find(m=>m.id===id));
  else if (act==="rm-asignar") asignarModelo((S.modelos||[]).find(m=>m.id===id));
  else if (act==="rm-borrar") borrarModelo((S.modelos||[]).find(m=>m.id===id));
  else if (act==="rm-usar") usarModelo(S.alumnos.get(id));
  else if (act==="rm-desde") modeloDesdeAlumno(S.alumnos.get(id));
  else if (act==="av-del") borrarAviso((S.avisos||[]).find(v=>v.id===id));
  else if (act==="ap-ver") verComprobante((S.avisosPago||[]).find(x=>x.id===id));
  else if (act==="ap-rechazar") rechazarAvisoPago((S.avisosPago||[]).find(x=>x.id===id));
  else if (act==="ap-confirmar") { const x = (S.avisosPago||[]).find(y=>y.id===id); if (x) pagoForm(x.alumno_id, x.medio); }
  else return false;
  return true;
}

/* ----- Guardado (Supabase) ----- */
async function guardar(tabla, datos, id){ return run(() => id ? sb.from(tabla).update(datos).eq("id", id) : sb.from(tabla).insert(datos), "Guardado"); }
async function borrar(tabla, id){ return run(() => sb.from(tabla).delete().eq("id", id)); }
async function subirVideo(f){
  const limpio = f.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^A-Za-z0-9._-]+/g,"_");
  const path = `biblioteca/${Date.now()}-${limpio}`;
  const up = await sb.storage.from("archivos").upload(path, f, { contentType: f.type || undefined });
  if (up.error) { toast("No se pudo subir el video: " + errMsg(up.error)); return null; }
  return { video_path: path };
}

/* =================== Render & eventos =================== */
function render(){
  if (S.role === "alumno") return renderAlumno();
  if (S.role !== "admin") return;
  if (window.Crono) Crono.mostrar(false);
  $("#top").hidden = false; $("#tabs").hidden = false;
  const r = location.hash.slice(1) || "inicio";
  const base = r.startsWith("alumno-") ? "alumnos" : ["reportes","ejercicios","rutinas","avisos"].includes(r) ? "mas" : r;
  document.querySelectorAll("#tabs a").forEach(a => { if (a.dataset.v===base) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current"); });
  if (S.editRutina && document.activeElement && document.activeElement.dataset && (document.activeElement.dataset.r || document.activeElement.id==="rm-nombre")) return;
  const focusSearch = document.activeElement && document.activeElement.id==="buscar"; const pos = focusSearch ? document.activeElement.selectionStart : 0;
  $("#view").innerHTML = r==="alumnos" ? vAlumnos() : r.startsWith("alumno-") ? vAlumno(r.slice(7)) : r==="pagos" ? vPagos() : r==="asistencia" ? vAsistencia() : r==="reportes" ? vReportes() : r==="ejercicios" ? vEjercicios() : r==="rutinas" ? vRutinas() : r==="avisos" ? vAvisos() : vInicio();
  if (focusSearch){ const b=$("#buscar"); if(b){ b.focus(); b.setSelectionRange(pos,pos);} }
  pintarPush(); pintarFotos();
}
window.addEventListener("hashchange", () => { S.editRutina=false; S.draft=null; render(); window.scrollTo(0,0); });

document.addEventListener("input", e => {
  if (e.target.id==="buscar"){ S.q = e.target.value; const l=$("#al-list"); if(l){ const tmp=document.createElement("div"); tmp.innerHTML=vAlumnos(); l.innerHTML=tmp.querySelector("#al-list").innerHTML; } }
  if (e.target.id==="rm-nombre" && S.draft) S.draft.nombre = e.target.value;
  const r = e.target.dataset && e.target.dataset.r;
  if (r && S.draft){ const i=+e.target.dataset.i; if (r==="dia") S.draft.dias[i].nombre=e.target.value; else S.draft.dias[i].ejercicios[+e.target.dataset.j][r]=e.target.value; }
});
document.addEventListener("submit", async e => {
  if (e.target.id !== "fcfg") return;
  e.preventDefault();
  const v = id => $(id).value.trim() || null;
  await run(() => sb.from("config").update({ alias:v("#cfg-alias"), banco:v("#cfg-banco"), titular:v("#cfg-titular"), cvu:v("#cfg-cvu"), whatsapp:v("#cfg-wa"), nota:v("#cfg-nota"), ...Object.fromEntries(PLANES.map(([,k])=>[k, Number(($("#cfg-"+k).value||"").replace(/\D/g,""))||null])) }).eq("id",1), "Datos guardados");
});
document.addEventListener("input", e => { if (e.target.id==="buscar-as"){ S.qAs = e.target.value; const l=$("#as-list"); if(l){ const tmp=document.createElement("div"); tmp.innerHTML=vAsistencia(); l.innerHTML=tmp.querySelector("#as-list").innerHTML; } } });
document.addEventListener("change", e => { if (e.target.id==="as-fecha"){ S.asistFecha = e.target.value || TODAY; render(); } });
document.addEventListener("keydown", e => { if ((e.key==="Enter"||e.key===" ") && e.target.classList && e.target.classList.contains("link")) { e.preventDefault(); e.target.click(); } });
function rerenderRt(){ const r=$("#rt"); if (r) r.innerHTML = rutinaEditor(); }

document.addEventListener("click", async e => {
  if (S.role !== "admin") return;
  const t = e.target.closest("[data-act],[data-go],[data-f]");
  if (!t || t.closest("#tabs")) return;
  if (t.dataset.f && !t.dataset.go){ S.filter=t.dataset.f; render(); return; }
  if (t.dataset.go){ if (t.dataset.f) S.filter=t.dataset.f; location.hash = t.dataset.go; return; }
  const act = t.dataset.act, id = t.dataset.id;
  if (act==="salud-editar") return saludFormAdmin(S.alumnos.get(id));
  if (await accionesExtra(act, t)) return;
  if (act==="nuevo") alumnoForm();
  else if (act==="nuevo-confirmar") confirmarNuevo(S.alumnos.get(id));
  else if (act==="nuevo-rechazar") rechazarNuevo(S.alumnos.get(id));
  else if (act==="editar") alumnoForm(S.alumnos.get(id));
  else if (act==="pago") pagoForm(id);
  else if (act==="vence") corregirVence(S.alumnos.get(id));
  else if (act==="anular") anularPago(S.pagos.find(p=>p.id===id));
  else if (act==="copiar-rec") copy(recordatorio(S.alumnos.get(id)));
  else if (act==="arch-subir") subirArchivo(id);
  else if (act==="arch-del"){
    const f = (S.archivos||[]).find(x=>x.id===id); if (!f) return;
    openSheet("Borrar archivo", `<p>¿Borrar <b>${esc(f.nombre)}</b>? El alumno deja de verlo.</p><div class="actions"><button class="btn danger" id="ad-ok">Borrar archivo</button></div>`, () => {
      $("#ad-ok").onclick = async () => { await sb.storage.from("archivos").remove([f.path]); if (await run(() => sb.from("archivos").delete().eq("id", f.id), "Archivo borrado")) closeSheet(); };
    });
  }
  else if (act==="copiar-inv") copy(invitacion(S.alumnos.get(id)));
  else if (act==="rt-copy") copy(rutinaTexto(S.alumnos.get(id)));
  else if (act==="rt-edit"){ const a=S.alumnos.get(id); S.draft = JSON.parse(JSON.stringify((a.rutina&&a.rutina.dias&&a.rutina.dias.length)?a.rutina:{dias:[{nombre:"Día 1",ejercicios:[{nombre:"",series:"",reps:"",carga:"",descanso:""}]}]})); S.draft.alumnoId=id; S.editRutina=true; render(); }
  else if (act==="rt-cancel"){ S.editRutina=false; S.draft=null; render(); }
  else if (act==="rt-adddia"){ S.draft.dias.push({nombre:`Día ${S.draft.dias.length+1}`,ejercicios:[{nombre:"",series:"",reps:"",carga:"",descanso:""}]}); rerenderRt(); }
  else if (act==="rt-deldia"){ S.draft.dias.splice(+t.dataset.i,1); rerenderRt(); }
  else if (act==="rt-addex"){ S.draft.dias[+t.dataset.i].ejercicios.push({nombre:"",series:"",reps:"",carga:"",descanso:""}); rerenderRt(); const ins=document.querySelectorAll(`[data-r="nombre"][data-i="${t.dataset.i}"]`); ins[ins.length-1]?.focus(); }
  else if (act==="rt-delex"){ S.draft.dias[+t.dataset.i].ejercicios.splice(+t.dataset.j,1); rerenderRt(); }
  else if (act==="rt-save"){
    const dias = S.draft.dias.map(d=>({nombre:d.nombre.trim()||"Día", ejercicios:d.ejercicios.filter(x=>x.nombre.trim()).map(x=>({nombre:x.nombre.trim(),series:String(x.series).trim(),reps:String(x.reps).trim(),carga:String(x.carga??"").trim(),descanso:String(x.descanso??"").trim()}))})).filter(d=>d.ejercicios.length);
    if (S.draft.modelo) return guardarModelo(dias);
    const borrador = S.draft, aid = borrador.alumnoId; if (guardando) return;
    // Se cierra el editor solo si se guardó: si falla (por ejemplo, sin internet) no se pierde lo escrito.
    const ok = await run(async () => { const r = await sb.from("alumnos").update({ rutina:{dias}, rutina_actualizada:TODAY }).eq("id", aid); if (!r.error && S.draft === borrador) { S.editRutina=false; S.draft=null; } return r; }, "Rutina guardada");
    if (!ok) toast("Tu rutina sigue acá: probá guardar de nuevo");
  }
  else if (act==="as-toggle"){
    const fecha = S.asistFecha || TODAY; const cur = (S.asist.get(fecha)||{fecha,ids:[]});
    const on = cur.ids.includes(id);
    cur.ids = on ? cur.ids.filter(x=>x!==id) : [...cur.ids, id]; S.asist.set(fecha, cur); render();
    const r = on ? await sb.from("asistencias").delete().eq("fecha",fecha).eq("alumno_id",id) : await sb.from("asistencias").upsert({fecha, alumno_id:id});
    if (r.error) { toast("No se pudo guardar la asistencia"); cargarAdmin(); }
  }
});


/* =================== Notificaciones al celular =================== */
const swListo = () => Promise.race([navigator.serviceWorker.ready, new Promise((_,r)=>setTimeout(()=>r(new Error("La app todavía se está instalando, probá de nuevo en unos segundos")),3000))]);
const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalada = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
// Guarda este celular en la base. Se repite una vez por sesión porque el celular puede renovar su dirección de avisos
// o la base haberla dado de baja: antes la app decía "Avisos activados" y no llegaba nada.
let pushGuardado = null;
async function registrarPush(sub){
  const j = sub.toJSON(), k = S.email + "|" + j.endpoint;
  if (pushGuardado === k) return true;
  const { error } = await sb.from("push_subs").upsert({ endpoint:j.endpoint, email:S.email, p256dh:j.keys.p256dh, auth:j.keys.auth });
  if (error) return /fetch|network/i.test(error.message || ""); // sin internet no se puede saber: no molestar
  pushGuardado = k; return true;
}
async function pushEstado(){
  if (!CFG.VAPID_PUBLIC_KEY) return "sin-config";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return esIOS && !instalada ? "ios-instalar" : "no-soportado";
  if (Notification.permission === "denied") return "bloqueado";
  try { const reg = await swListo(); const sub = await reg.pushManager.getSubscription(); return sub && await registrarPush(sub) ? "activo" : "inactivo"; } catch { return "inactivo"; }
}
function b64ToUint8(b){ const p="=".repeat((4-b.length%4)%4); const raw=atob((b+p).replace(/-/g,"+").replace(/_/g,"/")); return Uint8Array.from([...raw].map(c=>c.charCodeAt(0))); }
async function activarPush(){
  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { toast("No diste permiso para las notificaciones"); return pintarPush(); }
    const reg = await swListo();
    const nueva = () => reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:b64ToUint8(CFG.VAPID_PUBLIC_KEY) });
    let sub = await nueva();
    if (!(await registrarPush(sub))) { await sub.unsubscribe(); sub = await nueva(); // la dirección era de otra cuenta usada en este celular
      if (!(await registrarPush(sub))) throw new Error("probá de nuevo en un rato"); }
    toast("Listo, vas a recibir los avisos en este celular");
  } catch(e){ toast("No se pudieron activar: " + errMsg(e)); }
  pintarPush();
}
async function pintarPush(){
  const box = $("#push-box"); if (!box) return;
  const st = await pushEstado();
  const items = S.role==="admin" ? [
      ["⏰","Te avisamos 2 días antes de que venza cada cuota, y te llega el resumen de las vencidas."],
      ["🙋","Te enterás cuando un alumno nuevo se registra y espera tu confirmación."],
      ["📲","No tenés que entrar a revisar: la app te avisa sola, aunque esté cerrada."]
    ] : [
      ["⏰","Te recordamos 2 días antes de que venza tu cuota, así no se te pasa."],
      ["✅","Te confirmamos cuando queda registrado tu pago."],
      ["📋","Te enterás al instante cuando tu profe te sube una rutina o dieta nueva."],
      ["🎉","Recibís las novedades de "+esc(GYM)+" y tu saludo de cumpleaños."]
    ];
  const porque = `<div class="push-why"><b>¿Por qué activar los avisos?</b>
    <ul>${items.map(([i,t])=>`<li><span aria-hidden="true">${i}</span><span>${t}</span></li>`).join("")}</ul>
    <span class="small muted">Es gratis, no ocupa lugar y los podés desactivar cuando quieras.</span></div>`;
  const iosTip = esIOS ? `<span class="small muted">En iPhone, abrí siempre la app desde el ícono de la pantalla de inicio para que lleguen los avisos.</span>` : "";
  box.innerHTML = st==="activo" ? `<span class="small muted">🔔 Avisos activados en este celular. ¡Listo, no te vas a perder nada!</span>`
    : st==="inactivo" ? `<div class="notice push-card">${porque}${iosTip}<button class="btn primary" id="push-on" style="width:100%;justify-content:center">🔔 Activar avisos</button></div>`
    : st==="ios-instalar" ? `<div class="notice push-card">${porque}<span><b>Para activarlos en iPhone:</b> tocá el botón Compartir, elegí “Agregar a inicio” y después abrí la app desde ese ícono. Ahí te va a aparecer el botón “Activar avisos”.</span></div>`
    : st==="bloqueado" ? `<div class="notice push-card">${porque}<span><b>Las notificaciones están bloqueadas.</b> Habilitalas desde la configuración del celular (Notificaciones) para esta app o navegador, y volvé a abrir la app.</span></div>`
    : "";
  const b = $("#push-on"); if (b) b.onclick = activarPush;
}

/* =================== Arranque =================== */
async function iniciar(){
  const lento = setTimeout(() => { $("#view").innerHTML = `<div class="empty">Está tardando en conectar. Revisá tu conexión a internet…</div>`; }, 8000);
  const { data:{ session }, error: errSesion } = await sb.auth.getSession();
  clearTimeout(lento);
  if (!session && errSesion && errSesion.name === "AuthRetryableFetchError") return errorCarga("#view", errSesion, iniciar); // sin internet: no mandar al login
  if (!session) { S.role=null; const av = LINK_ERROR && !S.linkAvisado; S.linkAvisado = true; return vLogin("entrar", av ? "Ese link ya venció o ya se usó. Probá ingresar con tu contraseña. Si no podés, tocá <b>Me olvidé la contraseña</b> para pedir otro." : ""); }
  if (RECOVERY && !S.recoveryDone) { S.recoveryDone = true; return vLogin("nueva"); }
  S.email = session.user.email;
  const { data: admin, error } = await sb.rpc("soy_admin");
  if (error) {
    const { data:{ session: sigue } } = await sb.auth.getSession();
    if (!sigue) { S.role=null; vLogin(); toast("Tu sesión se cerró. Volvé a entrar."); return; } // ya no se puede renovar
    return errorCarga("#view", error, iniciar);
  }
  S.role = admin ? "admin" : "alumno";
  if (S.role==="admin") { $("#view").innerHTML = `<div class="empty">Cargando tus alumnos…</div>`; $("#top").hidden=false; await cargarAdmin(); }
  else await cargarAlumno();
}
$("#salir").onclick = async () => {
  try { const reg = await swListo(); const sub = await reg.pushManager.getSubscription(); if (sub) { await sb.from("push_subs").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); } } catch {}
  await sb.auth.signOut(); S.role=null; location.hash=""; vLogin(); };
sb.auth.onAuthStateChange((ev) => { if (ev === "PASSWORD_RECOVERY") vLogin("nueva"); });
// Si la app quedó abierta (por ejemplo de un día para el otro), al volver a abrirla se actualiza la fecha y los datos.
let ultimaCarga = Date.now(), eligiendoArchivo = 0;
document.addEventListener("click", e => { if (e.target.id === "arch-file") eligiendoArchivo = Date.now(); });
document.addEventListener("input", e => { const f = e.target.closest && e.target.closest("#fcfg"); if (f) f.dataset.tocado = "1"; });
window.addEventListener("hashchange", () => { eligiendoArchivo = 0; });
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible" || !S.role) return;
  const hoy = iso(new Date()), cambioDia = hoy !== TODAY;
  if (!cambioDia && Date.now() - ultimaCarga < 5*60000) return;
  if ($("#sheet-root").innerHTML || S.editRutina) return; // no interrumpir si está cargando algo
  if ($("#view #fsq") || ($("#av-msg") && $("#av-msg").value.trim())) return; // ni si está completando el cuestionario de salud o escribiendo un aviso
  if (Date.now() - eligiendoArchivo < 10*60000 || ($("#fcfg") && $("#fcfg").dataset.tocado) || ($("#arch-file") && $("#arch-file").files.length)) return; // ni si está eligiendo un archivo o cambiando los datos de cobro
  if (cambioDia) { TODAY = hoy; S.asistFecha = null; $("#today").textContent = fdateLong(TODAY); }
  ultimaCarga = Date.now();
  await recargar();
});
iniciar();
})();
