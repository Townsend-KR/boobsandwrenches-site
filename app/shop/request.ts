// No real buyer data is persisted, logged, or sent in this preview.
export function jsonError(error:string,status:number) {
  return Response.json({error},{status,headers:{"Cache-Control":"no-store"}});
}
export async function readShopJson(req:Request):Promise<unknown>{
  if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))throw Error("invalid");
  const origin=req.headers.get("origin");
  const expected=new URL(req.url).origin;
  if(origin!==expected)throw Error("invalid");
  const reader=req.body?.getReader();
  if(!reader)throw Error("invalid");
  const chunks:Uint8Array[]=[];let size=0;
  while(true){
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;
    if(size>8192){await reader.cancel();throw Error("invalid");}
    chunks.push(value);
  }
  const decoder=new TextDecoder("utf-8",{fatal:true});
  const body=chunks.map(c=>decoder.decode(c,{stream:true})).join("")+decoder.decode();
  return JSON.parse(body);
}
