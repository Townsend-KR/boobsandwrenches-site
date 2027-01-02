import test from "node:test";
import assert from "node:assert/strict";
import {qaProxyOptions} from "../app/shop/atlas-qa-proxy.ts";

const fake = "fixie:fake-test-token@sample.usefixie.com";
const expected = {
  proxyHost:"sample.usefixie.com", proxyPort:1080,
  proxyUsername:"fixie", proxyPassword:"fake-test-token",
};
const preview = FIXIE_SOCKS_HOST=>({VERCEL_ENV:"preview",FIXIE_SOCKS_HOST});

test("configured Preview SOCKS credentials support documented bare authority and explicit port",()=>{
  for (const input of [fake,fake+":1080","socks5://"+fake+":1080","socks5h://"+fake]) {
    assert.deepEqual(qaProxyOptions(preview(input)),expected);
  }
});

test("Preview fails closed for absent credentials or invalid provider, scheme, token and port",()=>{
  for (const input of [undefined,""," "+fake,fake+"\n","https://"+fake,
    "fixie:fake-test-token@usefixie.com.evil.example",
    "fixie:fake-test-token@evil.example","fixie@sample.usefixie.com","other:fake-test-token@sample.usefixie.com",
    fake+":80",fake+"/unexpected",fake+"?anything=1",fake+"#fragment",
    "fixie:%invalid@sample.usefixie.com","fixie:%0A@sample.usefixie.com"]) {
    assert.throws(()=>qaProxyOptions(preview(input)),{
      message:"QA Fixie SOCKS configuration missing or invalid",
    });
  }
});

test("direct Codespaces test remains unchanged and no production proxy mode is added",()=>{
  assert.deepEqual(qaProxyOptions({}),{});
  assert.deepEqual(qaProxyOptions({VERCEL_ENV:"development",FIXIE_SOCKS_HOST:fake}),{});
  assert.deepEqual(qaProxyOptions({VERCEL_ENV:"production",FIXIE_SOCKS_HOST:fake}),{});
});

test("Atlas URI cannot supply conflicting proxy options or disable TLS",async()=>{
  const {qaMongoUri}=await import("../app/shop/atlas-qa-store.ts");
  const base="mongodb+srv://test-user:test-pass@bnw-commerce.ajeowbf.mongodb.net/?authSource=admin";
  assert.equal(qaMongoUri({MONGODB_URI:base}),base);
  for(const suffix of ["&proxyHost=evil.example","&proxyPort=1080","&proxyUsername=test",
    "&proxyPassword=test","&tls=false","&tlsAllowInvalidCertificates=true"]) {
    assert.throws(()=>qaMongoUri({MONGODB_URI:base+suffix}),{message:"QA connection must use the pinned TLS Atlas cluster"});
  }
});

test("installed MongoDB driver accepts the SOCKS options and retains TLS without opening a connection",async()=>{
  const {MongoClient}=await import("mongodb");
  const uri="mongodb+srv://test-user:test-pass@bnw-commerce.ajeowbf.mongodb.net/?authSource=admin";
  const client=new MongoClient(uri,{...qaProxyOptions(preview(fake)),tls:true});
  try{
    assert.equal(client.options.tls,true);
    assert.equal(client.options.proxyHost,expected.proxyHost);
    assert.equal(client.options.proxyPort,expected.proxyPort);
    assert.equal(client.options.proxyUsername,expected.proxyUsername);
    assert.equal(client.options.proxyPassword,expected.proxyPassword);
  }finally{await client.close();}
});
