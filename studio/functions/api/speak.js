// The former cloud speech endpoint is intentionally retired. All synthesis is local.
export async function onRequest(){return Response.json({error:"Озвучення виконується локально у браузері через Supertonic 3. Онови сторінку."},{status:410})}
