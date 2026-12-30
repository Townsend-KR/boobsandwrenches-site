import {validateCart} from "../../../shop/catalog";
import {readShopJson,jsonError} from "../../../shop/request";
export async function POST(req:Request) {
  let input:unknown;
  try{input=await readShopJson(req);}catch{return jsonError("Invalid checkout request.",400);}
  if(!input||typeof input!=="object")return jsonError("Invalid cart.",400);
  const x=input as Record<string,unknown>;
  if(!validateCart(x.items))return jsonError("One or more configurations are invalid or exceed draft inventory.",400);
  if(x.fulfillment!=="ship"&&x.fulfillment!=="pickup")return jsonError("Invalid delivery selection.",400);
  if(x.fulfillment==="ship"&&(typeof x.zip!=="string"||!/^\d{5}$/.test(x.zip)))return jsonError("Enter a valid shipping ZIP code.",400);
  // No Square API calls until authoritative stock reservations, shipping, tax,
  // webhook validation, and merchant configuration have been tested.
  return jsonError("Secure checkout is not enabled in this preview. No payment was taken.",503);
}
