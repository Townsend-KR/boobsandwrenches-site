import test from "node:test";
import assert from "node:assert/strict";
import {atlasFailureCategory} from "../app/shop/atlas-qa-diagnostic.ts";

test("Atlas diagnostics classify nested errors without disclosing secrets",()=>{
  const proxyError={name:"MongoNetworkError",message:"SOCKS authentication failed. FAKE_SECRET"};
  const e={name:"MongoServerSelectionError",reason:{servers:new Map([["fake-host",{error:proxyError}]])}};
  assert.equal(atlasFailureCategory(e),"proxy-auth");
  assert.equal(atlasFailureCategory({code:8000,message:"fake-secret"}),"db-auth");
  assert.equal(atlasFailureCategory({code:13}),"db-permission");
  assert.equal(atlasFailureCategory({cause:{code:"ENOTFOUND"}}),"dns");
  assert.equal(atlasFailureCategory({cause:{code:"ERR_TLS_CERT_ALTNAME_INVALID"}}),"tls");
  assert.equal(atlasFailureCategory({name:"MongoMissingDependencyError"}),"dependency");
  assert.equal(atlasFailureCategory({name:"MongoNetworkTimeoutError"}),"network-timeout");
  assert.equal(atlasFailureCategory({name:"MongoServerSelectionError"}),"server-selection");
  const circular={message:"FAKE_SECRET"};circular.cause=circular;
  assert.equal(atlasFailureCategory(circular),"unknown");
});
