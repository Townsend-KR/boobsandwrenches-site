import {parseOffer} from "../../../shop/offers";
import {readShopJson,jsonError} from "../../../shop/request";
export async function POST(req:Request) {
  let input:unknown;
  try{input=await readShopJson(req);}catch{return jsonError("Invalid offer request.",400);}
  if(!parseOffer(input))return jsonError("Please check the selected tool, configuration, bid amount, email and shipping location.",400);
  // Intentionally fail closed: no notification or claim of acceptance before
  // durable offer storage, anti-abuse controls, authenticated review, and email are configured.
  return jsonError("Offers are not open in this preview. No offer was sent.",503);
}
