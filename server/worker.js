// AION 무료 서버 (Cloudflare Workers + D1)
// 바이어 문의, 셀러 입력, 인사이트를 한곳에 모은다. 개인정보 최소 수집.
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"Content-Type"};
    if (req.method === "OPTIONS") return new Response(null,{headers:cors});
    const json = (o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{...cors,"Content-Type":"application/json"}});
    try {
      if (url.pathname === "/health") return json({ok:true,service:"aion"});
      if (req.method === "POST" && ["/insight","/inquiry","/seller-input"].includes(url.pathname)) {
        const body = await req.json().catch(()=>({}));
        const kind = url.pathname.slice(1);
        const clean = JSON.stringify(body).slice(0,8000);
        await env.DB.prepare("INSERT INTO events(kind,payload,created_at) VALUES(?,?,datetime('now'))").bind(kind,clean).run();
        return json({ok:true});
      }
      if (req.method === "GET" && url.pathname === "/summary") {
        const rows = await env.DB.prepare("SELECT kind,COUNT(*) c FROM events GROUP BY kind").all();
        return json({ok:true,rows:rows.results});
      }
      return json({ok:false,error:"not found"},404);
    } catch(e){ return json({ok:false,error:String(e)},500); }
  }
};
