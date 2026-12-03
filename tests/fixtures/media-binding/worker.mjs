// Isolated synthetic test Worker: no application, ownership data or provider imports.
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(request.method!=='POST'||!['/info','/transform'].includes(url.pathname))return new Response('Not found',{status:404});
  try{
   if(url.pathname==='/info')return Response.json(await env.IMAGES.info(request.body));
   const target=Number(url.searchParams.get('target'));
   if(![480,960,1600].includes(target))return new Response('Invalid target',{status:400});
   return (await env.IMAGES.input(request.body).transform({width:target,height:target,fit:'scale-down'}).output({format:'image/jpeg',quality:80})).response();
  }catch{return Response.json({error:'local_images_rejected'}, {status:422});}
 }
};
